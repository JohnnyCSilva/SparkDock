//! SparkDock's own notification centre: every toast the Windows notification centre holds, read
//! through UserNotificationListener (the same permission the WhatsApp tile uses), plus removing
//! one toast, one app's toasts or all of them. Toast buttons can't be pressed from here (Windows
//! offers no way); opening one goes through the app's toast activator (toastxml.rs), which also
//! gives the toast's picture.

use std::collections::HashMap;
use std::sync::Mutex;

use base64::Engine;
use serde::{Deserialize, Serialize};
use windows::Foundation::Size;
use windows::Storage::Streams::DataReader;
use windows::UI::Notifications::Management::{UserNotificationListener, UserNotificationListenerAccessStatus};
use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds, UserNotification};

use crate::error::{SvcError, SvcResult};

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NotificationItem {
    pub id: u32,
    /// "WhatsApp", "Outlook".
    pub app_name: String,
    /// The sender's AppUserModelID (matches windows and pins), "" when Windows doesn't say.
    pub aumid: String,
    pub title: String,
    /// The remaining text lines joined with newlines.
    pub body: String,
    /// Unix ms.
    pub at: i64,
    /// The toast's own picture (e.g. the WhatsApp contact's photo), as a data URL.
    pub image: Option<String>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NotificationList {
    /// "allowed", "denied", "unspecified" (never asked) or "unavailable".
    pub access: String,
    pub message: Option<String>,
    /// Newest first.
    pub items: Vec<NotificationItem>,
    /// aumid (or app name when there is none) -> PNG data URL of the app's logo.
    pub icons: HashMap<String, String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveArgs {
    pub id: u32,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct ClearArgs {
    /// Only this app's toasts (matched on aumid, or app name when aumid is empty). None = all.
    pub aumid: Option<String>,
    pub app_name: Option<String>,
}

const UNAVAILABLE: &str = "Windows on this PC won't share notifications with SparkDock.";
const DENIED: &str = "SparkDock isn't allowed to read notifications. Allow it in Settings > Privacy & security > Notifications.";
const ASK: &str = "Allow access so SparkDock can show your notifications here.";
const MAX_ITEMS: u32 = 200;
const ICON_PX: f32 = 32.0;
const MAX_ICON_BYTES: u64 = 256 * 1024;

/// App key -> (logo data URL, when it was looked up). Logos don't change while we run; a miss is
/// tried again after ICON_RETRY (the app's window may open later and give its icon).
static ICONS: Mutex<Option<HashMap<String, (Option<String>, std::time::Instant)>>> = Mutex::new(None);
const ICON_RETRY: std::time::Duration = std::time::Duration::from_secs(60);

fn with_access(access: &str, message: &str) -> NotificationList {
    NotificationList { access: access.to_string(), message: Some(message.to_string()), ..Default::default() }
}

fn access_name(s: UserNotificationListenerAccessStatus) -> &'static str {
    if s == UserNotificationListenerAccessStatus::Allowed {
        "allowed"
    } else if s == UserNotificationListenerAccessStatus::Denied {
        "denied"
    } else {
        "unspecified"
    }
}

/// 100-ns ticks since 1601 -> unix ms.
fn to_unix_ms(ticks: i64) -> i64 {
    (ticks - 116_444_736_000_000_000) / 10_000
}

fn listener() -> Result<UserNotificationListener, NotificationList> {
    let l = UserNotificationListener::Current().map_err(|_| with_access("unavailable", UNAVAILABLE))?;
    let access = l.GetAccessStatus().map_err(|_| with_access("unavailable", UNAVAILABLE))?;
    if access != UserNotificationListenerAccessStatus::Allowed {
        let name = access_name(access);
        return Err(with_access(name, if name == "denied" { DENIED } else { ASK }));
    }
    Ok(l)
}

fn texts(n: &UserNotification) -> Vec<String> {
    let mut out = Vec::new();
    let Ok(notification) = n.Notification() else { return out };
    let Ok(visual) = notification.Visual() else { return out };
    let Ok(template) = KnownNotificationBindings::ToastGeneric() else { return out };
    let Ok(binding) = visual.GetBinding(&template) else { return out };
    let Ok(elements) = binding.GetTextElements() else { return out };
    let size = elements.Size().unwrap_or(0);
    for i in 0..size.min(8) {
        if let Ok(el) = elements.GetAt(i) {
            if let Ok(t) = el.Text() {
                let s = t.to_string().trim().to_string();
                if !s.is_empty() {
                    out.push(s);
                }
            }
        }
    }
    out
}

/// Windows' own notifications (Windows Security, Settings, system alerts): SparkDock shows only
/// apps' ones. Matched on the AUMID, or on the name when Windows gives no AUMID.
fn is_system(item: &NotificationItem) -> bool {
    if !item.aumid.is_empty() {
        return super::banners::is_system_sender(&item.aumid);
    }
    const NAMES: [&str; 8] = ["windows", "windows security", "segurança do windows", "settings", "definições", "system", "sistema", "explorador de ficheiros"];
    let name = item.app_name.to_lowercase();
    NAMES.contains(&name.as_str())
}

fn app_key(aumid: &str, name: &str) -> String {
    if aumid.is_empty() {
        name.to_lowercase()
    } else {
        aumid.to_lowercase()
    }
}

fn logo(n: &UserNotification) -> Option<String> {
    let display = n.AppInfo().ok()?.DisplayInfo().ok()?;
    let stream = display.GetLogo(Size { Width: ICON_PX, Height: ICON_PX }).ok()?.OpenReadAsync().ok()?.join().ok()?;
    let size = stream.Size().ok()?;
    if size == 0 || size > MAX_ICON_BYTES {
        return None;
    }
    let reader = DataReader::CreateDataReader(&stream).ok()?;
    let loaded = reader.LoadAsync(size as u32).ok()?.join().ok()?;
    let mut buf = vec![0u8; loaded as usize];
    reader.ReadBytes(&mut buf).ok()?;
    let mime = if buf.starts_with(&[0x89, b'P', b'N', b'G']) {
        "image/png"
    } else if buf.starts_with(&[0xFF, 0xD8]) {
        "image/jpeg"
    } else {
        return None;
    };
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(&buf)))
}

/// The sender's logo: the one Windows keeps for the notification (packaged apps), else the app's
/// own icon (unpackaged apps such as Claude, Codex or Grok give Windows no logo).
fn icon_for(key: &str, n: &UserNotification, item: &NotificationItem) -> Option<String> {
    {
        let g = ICONS.lock().unwrap_or_else(|p| p.into_inner());
        if let Some((found, at)) = g.as_ref().and_then(|m| m.get(key)) {
            if found.is_some() || at.elapsed() < ICON_RETRY {
                return found.clone();
            }
        }
    }
    let url = logo(n).or_else(|| crate::services::apps::app_icon(&item.aumid, &item.app_name, ICON_PX as u32));
    let mut g = ICONS.lock().unwrap_or_else(|p| p.into_inner());
    let map = g.get_or_insert_with(HashMap::new);
    if map.len() > 300 {
        map.clear();
    }
    map.insert(key.to_string(), (url.clone(), std::time::Instant::now()));
    url
}

fn read_all(l: &UserNotificationListener) -> SvcResult<Vec<UserNotification>> {
    let list = l
        .GetNotificationsAsync(NotificationKinds::Toast)
        .and_then(|op| op.join())
        .map_err(|_| SvcError::Unsupported(UNAVAILABLE.to_string()))?;
    let size = list.Size().unwrap_or(0).min(MAX_ITEMS);
    let mut out = Vec::new();
    for i in 0..size {
        if let Ok(n) = list.GetAt(i) {
            out.push(n);
        }
    }
    Ok(out)
}

fn describe(n: &UserNotification) -> NotificationItem {
    let info = n.AppInfo().ok();
    let app_name = info
        .as_ref()
        .and_then(|a| a.DisplayInfo().ok())
        .and_then(|d| d.DisplayName().ok())
        .map(|h| h.to_string())
        .unwrap_or_default();
    let aumid = info.as_ref().and_then(|a| a.AppUserModelId().ok()).map(|h| h.to_string()).unwrap_or_default();
    let mut lines = texts(n);
    let title = if lines.is_empty() { String::new() } else { lines.remove(0) };
    NotificationItem {
        id: n.Id().unwrap_or(0),
        app_name: if app_name.is_empty() { "App".to_string() } else { app_name },
        aumid,
        title,
        body: lines.join("\n"),
        at: n.CreationTime().map(|t| to_unix_ms(t.UniversalTime)).unwrap_or(0),
        image: None,
    }
}

pub fn list() -> SvcResult<NotificationList> {
    let l = match listener() {
        Ok(l) => l,
        Err(state) => return Ok(state),
    };
    // Unpackaged apps may be refused here even when the status said "allowed": degrade quietly.
    let all = match read_all(&l) {
        Ok(v) => v,
        Err(_) => return Ok(with_access("unavailable", UNAVAILABLE)),
    };
    let mut items = Vec::new();
    let mut icons = HashMap::new();
    for n in &all {
        let item = describe(n);
        if is_system(&item) {
            continue;
        }
        let key = app_key(&item.aumid, &item.app_name);
        if !icons.contains_key(&key) {
            if let Some(url) = icon_for(&key, n, &item) {
                icons.insert(key, url);
            }
        }
        items.push(item);
    }
    items.sort_by(|a, b| b.at.cmp(&a.at));
    let wanted: Vec<(u32, String)> = items.iter().map(|i| (i.id, i.aumid.clone())).collect();
    let mut extras = super::toastxml::extras(&wanted);
    // All list callers run on the blocking pool.
    if extras.values().any(|e| e.needs_photo()) {
        tauri::async_runtime::block_on(super::toastxml::load_photos(&wanted, &mut extras));
    }
    for item in &mut items {
        item.image = extras.remove(&item.id).and_then(|e| e.image);
    }
    super::banners::note(items.iter().map(|i| i.aumid.as_str()));
    Ok(NotificationList { access: "allowed".to_string(), message: None, items, icons })
}

/// Opens what the toast points at (that chat, that mail) like clicking it in Windows, then
/// removes it. `unsupported` when the app has no toast activator: the UI opens the app instead.
pub fn open(a: RemoveArgs) -> SvcResult<NotificationList> {
    let l = listener().map_err(|s| SvcError::Denied(s.message.unwrap_or_default()))?;
    let n = l.GetNotification(a.id).map_err(|_| SvcError::NotFound("that notification is gone".into()))?;
    let info = n.AppInfo().map_err(|_| SvcError::Unsupported("unknown app".into()))?;
    let aumid = info.AppUserModelId().map(|h| h.to_string()).unwrap_or_default();
    let extra = super::toastxml::extra_of(a.id, &aumid);
    if extra.protocol && !extra.launch.is_empty() {
        // e.g. Snipping Tool: "ms-screensketch:edit?filePath=..." opens that capture.
        crate::services::core::launch::open_target(&extra.launch)?;
    } else {
        let installed = info
            .Package()
            .and_then(|p| p.InstalledPath())
            .map(|h| h.to_string())
            .map_err(|_| SvcError::Unsupported("not a packaged app".into()))?;
        let launch = extra.launch;
        super::com::COM.run(std::time::Duration::from_secs(10), move || super::toastxml::activate(&aumid, &installed, &launch))?;
    }
    let _ = l.RemoveNotification(a.id);
    list()
}

pub fn remove(a: RemoveArgs) -> SvcResult<NotificationList> {
    let l = listener().map_err(|s| SvcError::Denied(s.message.unwrap_or_default()))?;
    l.RemoveNotification(a.id).map_err(|e| SvcError::Internal(format!("could not remove the notification: {e}")))?;
    list()
}

/// Removes every toast `pick` selects. Fails only when none of them could be removed.
fn remove_where(l: &UserNotificationListener, pick: impl Fn(&NotificationItem) -> bool) -> SvcResult<()> {
    let mut tried = 0;
    let mut removed = 0;
    for n in read_all(l)? {
        let item = describe(&n);
        if pick(&item) {
            tried += 1;
            if l.RemoveNotification(item.id).is_ok() {
                removed += 1;
            }
        }
    }
    if tried > 0 && removed == 0 {
        return Err(SvcError::Denied("Windows didn't let SparkDock remove these notifications.".into()));
    }
    Ok(())
}

pub fn clear(a: ClearArgs) -> SvcResult<NotificationList> {
    let l = listener().map_err(|s| SvcError::Denied(s.message.unwrap_or_default()))?;
    let aumid = a.aumid.unwrap_or_default().to_lowercase();
    let name = a.app_name.unwrap_or_default().to_lowercase();
    if aumid.is_empty() && name.is_empty() {
        // ClearNotifications() answers "element not found" for apps like SparkDock: remove
        // them one by one instead.
        // Only what SparkDock shows: Windows' own notifications stay in its centre.
        remove_where(&l, |item| !is_system(item))?;
        return list();
    }
    let key = if aumid.is_empty() { name } else { aumid };
    remove_where(&l, |item| app_key(&item.aumid, &item.app_name) == key)?;
    list()
}

/// How long the consent prompt may stay unanswered (it may never appear for an unpackaged app).
const ASK_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(45);

pub fn request_access() -> SvcResult<NotificationList> {
    let l = match UserNotificationListener::Current() {
        Ok(l) => l,
        Err(_) => return Ok(with_access("unavailable", UNAVAILABLE)),
    };
    let op = match l.RequestAccessAsync() {
        Ok(op) => op,
        Err(_) => return Ok(with_access("unavailable", UNAVAILABLE)),
    };
    // Poll instead of join(): join() waits forever if the prompt is never answered.
    let deadline = std::time::Instant::now() + ASK_TIMEOUT;
    loop {
        let started = op.Status().map(|s| s.0 == 0).unwrap_or(false);
        if !started {
            break;
        }
        if std::time::Instant::now() >= deadline {
            let _ = op.Cancel();
            return list();
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    match op.GetResults() {
        Ok(s) if s == UserNotificationListenerAccessStatus::Allowed => list(),
        Ok(s) => {
            let name = access_name(s);
            Ok(with_access(name, if name == "denied" { DENIED } else { ASK }))
        }
        Err(_) => Ok(with_access("unavailable", UNAVAILABLE)),
    }
}
