//! What UserNotificationListener leaves out of a toast: its picture (e.g. the WhatsApp contact's
//! photo, `<image placement="appLogoOverride">`) and its `launch` arguments (what the app opens
//! when the toast is clicked, e.g. that chat). Both come from the toast's XML, which Windows
//! keeps in %LOCALAPPDATA%\Microsoft\Windows\Notifications\wpndatabase.db (read-only here).
//!
//! Opening a toast like Windows does: the app's toast activator (packaged apps declare
//! `ToastActivatorCLSID` in their manifest) gets `INotificationActivationCallback::Activate`
//! with the toast's launch arguments.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use base64::Engine;
use rusqlite::types::ValueRef;
use rusqlite::{Connection, OpenFlags};
use windows::core::{GUID, HSTRING};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_LOCAL_SERVER};
use windows::Win32::UI::Notifications::INotificationActivationCallback;
use windows::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY};

use crate::error::{SvcError, SvcResult};

/// What we keep from one toast's XML.
#[derive(Clone, Default)]
pub struct ToastExtra {
    /// PNG/JPEG/WebP data URL of the toast's picture.
    pub image: Option<String>,
    // Signed CDN URL, kept out of the webview and logs.
    remote: Option<reqwest::Url>,
    retried: bool,
    /// The toast's `launch` arguments ("" when it has none).
    pub launch: String,
    /// `activationType="protocol"`: `launch` is a URI to open (Snipping Tool's `ms-screensketch:`).
    pub protocol: bool,
}

impl ToastExtra {
    pub fn needs_photo(&self) -> bool {
        self.remote.is_some()
    }
}

/// "%C3%A3" -> "ã" (UTF-8 percent-encoding, as in `file:///C%3A%5CUsers%5C...`).
fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = |b: u8| (b as char).to_digit(16);
            if let (Some(hi), Some(lo)) = (hex(bytes[i + 1]), hex(bytes[i + 2])) {
                out.push((hi * 16 + lo) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

const MAX_IMAGE_BYTES: u64 = 512 * 1024;
const MAX_CACHE: usize = 300;

/// Toast id -> its extras. A missing row may still be awaiting commit.
static CACHE: Mutex<Option<HashMap<u32, ToastExtra>>> = Mutex::new(None);

fn db_path() -> Option<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA")?;
    Some(PathBuf::from(base).join(r"Microsoft\Windows\Notifications\wpndatabase.db"))
}

fn open_db() -> Option<Connection> {
    let path = db_path()?;
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let conn = Connection::open_with_flags(path, flags).ok()?;
    let _ = conn.busy_timeout(Duration::from_millis(300));
    Some(conn)
}

fn payload(conn: &Connection, id: u32) -> Option<String> {
    conn.query_row("SELECT Payload FROM Notification WHERE Id = ?1", [id as i64], |row| {
        Ok(match row.get_ref(0)? {
            ValueRef::Blob(b) | ValueRef::Text(b) => Some(String::from_utf8_lossy(b).into_owned()),
            _ => None,
        })
    })
    .ok()
    .flatten()
}

fn unescape(s: &str) -> String {
    s.replace("&quot;", "\"").replace("&apos;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
}

/// The value of `name="..."` inside one tag's text (`<toast launch="..." ...>`).
fn attr(tag: &str, name: &str) -> Option<String> {
    let mut rest = tag;
    loop {
        let at = rest.find(name)?;
        let before = rest[..at].chars().last();
        let after = &rest[at + name.len()..];
        let after_trim = after.trim_start();
        if matches!(before, Some(c) if c.is_whitespace()) && after_trim.starts_with('=') {
            let value = after_trim[1..].trim_start();
            let quote = value.chars().next()?;
            if quote != '"' && quote != '\'' {
                return None;
            }
            let end = value[1..].find(quote)?;
            return Some(unescape(&value[1..1 + end]));
        }
        rest = &after[..];
    }
}

/// Every opening tag `<name ...>` in the XML.
fn tags<'a>(xml: &'a str, name: &str) -> Vec<&'a str> {
    let open = format!("<{name}");
    let mut out = Vec::new();
    let mut rest = xml;
    while let Some(at) = rest.find(&open) {
        let tail = &rest[at..];
        let next = tail[open.len()..].chars().next();
        let Some(end) = tail.find('>') else { break };
        if matches!(next, Some(c) if c.is_whitespace() || c == '/' || c == '>') {
            out.push(&tail[..end]);
        }
        rest = &tail[end..];
    }
    out
}

/// "ms-appdata:///local/x.png", "file:///C:/x.png" or "C:\x.png" -> a file path.
fn image_path(src: &str, aumid: &str) -> Option<PathBuf> {
    let lower = src.to_ascii_lowercase();
    let family = aumid.split('!').next().unwrap_or("");
    let package_dir = |folder: &str, rest: &str| -> Option<PathBuf> {
        let relative = PathBuf::from(percent_decode(rest).replace('/', "\\"));
        if family.is_empty() || relative.components().any(|c| !matches!(c, std::path::Component::Normal(_))) {
            return None;
        }
        let base = std::env::var_os("LOCALAPPDATA")?;
        Some(PathBuf::from(base).join("Packages").join(family).join(folder).join(relative))
    };
    if let Some(rest) = lower.strip_prefix("ms-appdata:///local/") {
        return package_dir("LocalState", &src[src.len() - rest.len()..]);
    }
    if let Some(rest) = lower.strip_prefix("ms-appdata:///roaming/") {
        return package_dir("RoamingState", &src[src.len() - rest.len()..]);
    }
    if let Some(rest) = lower.strip_prefix("ms-appdata:///temp/") {
        return package_dir("TempState", &src[src.len() - rest.len()..]);
    }
    if lower.starts_with("file:///") {
        let path = percent_decode(&src[8..]);
        return Some(PathBuf::from(path.replace('/', "\\")));
    }
    if src.len() > 2 && src.as_bytes()[1] == b':' {
        return Some(PathBuf::from(src));
    }
    None
}

fn data_url(path: &PathBuf) -> Option<String> {
    let meta = std::fs::metadata(path).ok()?;
    if meta.len() == 0 || meta.len() > MAX_IMAGE_BYTES {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    image_url(&bytes)
}

fn image_url(bytes: &[u8]) -> Option<String> {
    let mime = if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        "image/png"
    } else if bytes.starts_with(&[0xFF, 0xD8]) {
        "image/jpeg"
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        "image/webp"
    } else {
        return None;
    };
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

fn parse(xml: &str, aumid: &str) -> ToastExtra {
    let toast = tags(xml, "toast").first().copied().unwrap_or("");
    let launch = attr(toast, "launch").unwrap_or_default();
    let protocol = attr(toast, "activationType").is_some_and(|t| t.eq_ignore_ascii_case("protocol"));
    // Only the sender's picture (appLogoOverride); hero pictures are big screenshots.
    let images = tags(xml, "image");
    let sources = images.iter()
        .filter(|t| attr(t, "placement").is_some_and(|p| p.eq_ignore_ascii_case("appLogoOverride")))
        .filter_map(|t| attr(t, "src"));
    let image = sources.clone().find_map(|src| data_url(&image_path(&src, aumid)?));
    let remote = if image.is_none() {
        sources.into_iter().find_map(|src| whatsapp_photo(&src, aumid))
    } else {
        None
    };
    ToastExtra { image, remote, launch, protocol, retried: false }
}

// Only the packaged WhatsApp app may request a photo from its own CDN.
fn whatsapp_photo(src: &str, aumid: &str) -> Option<reqwest::Url> {
    let (family, _) = aumid.split_once('!')?;
    if !family.eq_ignore_ascii_case("5319275A.WhatsAppDesktop_cv1g1gvanyjgm") {
        return None;
    }
    let url = reqwest::Url::parse(src).ok()?;
    if url.scheme() != "https" || url.port().is_some() || !url.username().is_empty()
        || url.password().is_some() || !url.domain()?.ends_with(".whatsapp.net")
    {
        return None;
    }
    Some(url)
}

async fn download_photo(url: reqwest::Url) -> Option<String> {
    static CLIENT: std::sync::OnceLock<Option<reqwest::Client>> = std::sync::OnceLock::new();
    let client = CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_millis(1500))
            .build()
            .ok()
    }).as_ref()?;
    let mut response = client.get(url).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if bytes.len() + chunk.len() > MAX_IMAGE_BYTES as usize {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    image_url(&bytes)
}

// Fetch a bounded batch, newest first. Never hold the database or cache lock across I/O.
pub async fn load_photos(items: &[(u32, String)], extras: &mut HashMap<u32, ToastExtra>) {
    let mut tasks = tokio::task::JoinSet::new();
    for (id, _) in items {
        let Some(extra) = extras.get_mut(id) else { continue };
        let Some(url) = extra.remote.clone() else { continue };
        let id = *id;
        tasks.spawn(async move { (id, download_photo(url).await) });
        if tasks.len() == 4 {
            break;
        }
    }
    while let Some(result) = tasks.join_next().await {
        let Ok((id, image)) = result else { continue };
        if let Some(extra) = extras.get_mut(&id) {
            // Allow one more poll for transient failures, then keep the icon.
            if image.is_some() || extra.retried {
                extra.remote = None;
            }
            extra.retried = true;
            extra.image = image;
            let mut cache = CACHE.lock().unwrap_or_else(|p| p.into_inner());
            if let Some(saved) = cache.as_mut().and_then(|map| map.get_mut(&id)) {
                if saved.image.is_none() {
                    *saved = extra.clone();
                }
            }
        }
    }
}

/// Extras for these toasts (`(id, aumid)`), read from the database once per toast.
pub fn extras(items: &[(u32, String)]) -> HashMap<u32, ToastExtra> {
    let mut out = HashMap::new();
    let mut missing = Vec::new();
    {
        let g = CACHE.lock().unwrap_or_else(|p| p.into_inner());
        for (id, aumid) in items {
            match g.as_ref().and_then(|m| m.get(id)) {
                Some(e) => {
                    out.insert(*id, e.clone());
                }
                None => missing.push((*id, aumid.clone())),
            }
        }
    }
    if missing.is_empty() {
        return out;
    }
    let Some(conn) = open_db() else { return out };
    let mut g = CACHE.lock().unwrap_or_else(|p| p.into_inner());
    let map = g.get_or_insert_with(HashMap::new);
    if map.len() > MAX_CACHE {
        map.clear();
    }
    for (id, aumid) in missing {
        let found = payload(&conn, id).map(|xml| parse(&xml, &aumid));
        if let Some(e) = found {
            out.insert(id, e.clone());
            map.insert(id, e);
        }
    }
    out
}

/// The toast activator CLSID a packaged app declares in its manifest.
fn activator_of(installed: &str) -> Option<GUID> {
    let manifest = std::fs::read_to_string(PathBuf::from(installed).join("AppxManifest.xml")).ok()?;
    let at = manifest.find("ToastActivatorCLSID")?;
    let tag_start = manifest[..at].rfind('<')?;
    let tag_end = at + manifest[at..].find('>')?;
    let value = attr(&manifest[tag_start..tag_end], "ToastActivatorCLSID")?;
    let value = value.trim_matches(|c| c == '{' || c == '}');
    GUID::try_from(value).ok()
}

/// Opens what the toast points at (e.g. that WhatsApp chat) through the app's own activator.
/// Fails with `unsupported` when the app has none; the UI then just opens the app.
pub fn activate(aumid: &str, installed: &str, launch: &str) -> SvcResult<()> {
    let clsid = activator_of(installed).ok_or_else(|| SvcError::Unsupported("this app can't be opened at the notification".into()))?;
    unsafe {
        // The dock just got the click, so it may hand the foreground on to the app.
        let _ = AllowSetForegroundWindow(ASFW_ANY);
        let callback: INotificationActivationCallback =
            CoCreateInstance(&clsid, None, CLSCTX_LOCAL_SERVER).map_err(|e| SvcError::Internal(format!("could not reach the app: {e}")))?;
        callback
            .Activate(&HSTRING::from(aumid), &HSTRING::from(launch), &[])
            .map_err(|e| SvcError::Internal(format!("the app did not open the notification: {e}")))?;
    }
    Ok(())
}

/// What one toast's XML holds (empty when it isn't in the database).
pub fn extra_of(id: u32, aumid: &str) -> ToastExtra {
    extras(&[(id, aumid.to_string())]).remove(&id).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_launch_and_picture() {
        let xml = r#"<toast launch="chat?id=1&amp;x=2"><visual><binding template="ToastGeneric"><image placement="appLogoOverride" hint-crop="circle" src="ms-appdata:///local/ContactPictures/a.png"/><text>Ana</text></binding></visual></toast>"#;
        let t = tags(xml, "toast");
        assert_eq!(attr(t[0], "launch").as_deref(), Some("chat?id=1&x=2"));
        let img = tags(xml, "image");
        assert_eq!(attr(img[0], "src").as_deref(), Some("ms-appdata:///local/ContactPictures/a.png"));
        let p = image_path("ms-appdata:///local/ContactPictures/a.png", "Pkg_abc!App").unwrap();
        assert!(p.ends_with(r"Packages\Pkg_abc\LocalState\ContactPictures\a.png"));
    }

    #[test]
    fn decodes_packaged_contact_photos() {
        let p = image_path("ms-appdata:///local/Contact%20Pictures/Jo%C3%A3o.webp", "Pkg_abc!App").unwrap();
        assert!(p.ends_with(r"Packages\Pkg_abc\LocalState\Contact Pictures\João.webp"));
        assert!(image_path("ms-appdata:///local/%2E%2E/avatar.jpg", "Pkg_abc!App").is_none());
    }

    #[test]
    fn decodes_file_urls() {
        let p = image_path("file:///C%3A%5CUsers%5CJo%C3%A3o%20Silva%5Ca.png", "").unwrap();
        assert_eq!(p, PathBuf::from(r"C:\Users\João Silva\a.png"));
    }

    #[test]
    fn only_accepts_whatsapp_sender_photos() {
        let app = "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App";
        let xml = r#"<toast><image placement="appLogoOverride" hint-crop="circle" src="https://media-test.cdn.whatsapp.net/a?x=1&amp;y=2"/></toast>"#;
        assert_eq!(parse(xml, app).remote.unwrap().as_str(), "https://media-test.cdn.whatsapp.net/a?x=1&y=2");
        assert!(parse(xml, "Other!App").remote.is_none());
        assert!(parse(&xml.replace("appLogoOverride", "hero"), app).remote.is_none());
        for bad in ["http://media.whatsapp.net", "https://notwhatsapp.net", "https://cdn.whatsapp.net.example.org",
                    "https://cdn.whatsapp.net:8443", "https://cdn.whatsapp.net@localhost"] {
            assert!(whatsapp_photo(bad, app).is_none());
        }
        assert!(image_url(b"<html>").is_none());
    }

    #[test]
    fn attr_needs_whole_name() {
        let tag = r#"<image xsrc="no" src="yes""#;
        assert_eq!(attr(tag, "src").as_deref(), Some("yes"));
    }
}
