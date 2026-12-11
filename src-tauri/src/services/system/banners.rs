//! "Hide Windows pop-ups" for apps only: turns off the banner of each app's notifications
//! (HKCU\...\Notifications\Settings\<AUMID>, value ShowBanner = 0), so the notification still
//! lands in the notification centre (and in SparkDock) but Windows shows no pop-up for it.
//! System senders (Windows Security, Settings, ...) keep their pop-ups.
//!
//! Every value we change is saved first to %APPDATA%\SparkDock\banners-hidden.json
//! (AUMID -> the old ShowBanner, or null when there was none). Turning the option off, exiting
//! (cleanup) and the next start after a crash put every value back and delete the file.

use std::collections::BTreeMap;
use std::ffi::c_void;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::Deserialize;
use windows::core::HSTRING;
use windows::Win32::Foundation::ERROR_SUCCESS;
use windows::Win32::System::Registry::{
    RegCloseKey, RegDeleteKeyValueW, RegEnumKeyW, RegOpenKeyExW, RegSetKeyValueW, HKEY, HKEY_CURRENT_USER, KEY_READ, REG_DWORD,
};

use crate::error::{SvcError, SvcResult};
use crate::paths;
use crate::win::reg_dword;

const SETTINGS: &str = r"Software\Microsoft\Windows\CurrentVersion\Notifications\Settings";

struct State {
    on: bool,
    /// AUMID -> previous ShowBanner (None = the value did not exist).
    saved: BTreeMap<String, Option<u32>>,
}

static STATE: Mutex<State> = Mutex::new(State { on: false, saved: BTreeMap::new() });

#[derive(Deserialize)]
pub struct SetArgs {
    pub hide: bool,
}

/// Senders that belong to Windows itself (Windows Security, Settings, Explorer, Store...): their
/// pop-ups are left alone, and SparkDock's notification centre, badges and toasts skip them.
pub fn is_system_sender(aumid: &str) -> bool {
    let a = aumid.to_ascii_lowercase();
    a.starts_with("windows.")
        || a.starts_with("microsoft.windows.")
        || a.starts_with("microsoft.aad.")
        || a.starts_with("microsoft.sechealthui")
        || a.starts_with("microsoft.windowsstore")
        || a.starts_with("microsoft.windowsfeedbackhub")
}

fn file() -> PathBuf {
    paths::data_dir().join("banners-hidden.json")
}

fn save_file(saved: &BTreeMap<String, Option<u32>>) {
    if saved.is_empty() {
        let _ = std::fs::remove_file(file());
        return;
    }
    match serde_json::to_vec(saved) {
        Ok(bytes) => {
            if let Err(e) = std::fs::write(file(), bytes) {
                tracing::warn!("could not save the hidden pop-ups list: {e}");
            }
        }
        Err(e) => tracing::warn!("could not encode the hidden pop-ups list: {e}"),
    }
}

fn key_of(aumid: &str) -> String {
    format!(r"{SETTINGS}\{aumid}")
}

fn write_show_banner(aumid: &str, value: Option<u32>) -> bool {
    let key = HSTRING::from(key_of(aumid));
    let name = HSTRING::from("ShowBanner");
    let result = unsafe {
        match value {
            Some(v) => RegSetKeyValueW(
                HKEY_CURRENT_USER,
                &key,
                &name,
                REG_DWORD.0,
                Some(&v as *const u32 as *const c_void),
                std::mem::size_of::<u32>() as u32,
            ),
            None => RegDeleteKeyValueW(HKEY_CURRENT_USER, &key, &name),
        }
    };
    result == ERROR_SUCCESS
}

/// App AUMIDs Windows has notification settings for (every app that ever sent one).
fn known_apps() -> Vec<String> {
    let mut out = Vec::new();
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, &HSTRING::from(SETTINGS), None, KEY_READ, &mut hkey as *mut HKEY) != ERROR_SUCCESS {
            return out;
        }
        let mut buf = [0u16; 512];
        let mut i = 0u32;
        while RegEnumKeyW(hkey, i, Some(&mut buf)) == ERROR_SUCCESS {
            let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
            out.push(String::from_utf16_lossy(&buf[..len]));
            i += 1;
        }
        let _ = RegCloseKey(hkey);
    }
    out
}

/// Hides the banner of one app (once), remembering its old value.
fn hide_one(state: &mut State, aumid: &str) -> bool {
    if aumid.is_empty() || is_system_sender(aumid) || state.saved.contains_key(aumid) {
        return false;
    }
    let key = key_of(aumid);
    // Apps whose notifications are off show no pop-up anyway.
    if reg_dword(HKEY_CURRENT_USER, &key, "Enabled") == Some(0) {
        return false;
    }
    let previous = reg_dword(HKEY_CURRENT_USER, &key, "ShowBanner");
    state.saved.insert(aumid.to_string(), previous);
    // Saved before the change, so a crash right after still gets it back.
    save_file(&state.saved);
    if !write_show_banner(aumid, Some(0)) {
        tracing::warn!("could not hide the Windows pop-ups of one app");
        state.saved.remove(aumid);
        save_file(&state.saved);
        return false;
    }
    true
}

fn restore_all(state: &mut State) {
    let saved = std::mem::take(&mut state.saved);
    let mut failed = BTreeMap::new();
    for (aumid, previous) in saved {
        if !write_show_banner(&aumid, previous) && previous.is_some() {
            failed.insert(aumid, previous);
        }
    }
    if !failed.is_empty() {
        tracing::warn!("could not restore the Windows pop-ups of {} app(s)", failed.len());
    }
    state.saved = failed;
    save_file(&state.saved);
}

pub fn set(a: SetArgs) -> SvcResult<bool> {
    let mut state = STATE.lock().map_err(|_| SvcError::Internal("pop-up state is poisoned".into()))?;
    state.on = a.hide;
    if a.hide {
        let mut hidden = 0;
        for aumid in known_apps() {
            if hide_one(&mut state, &aumid) {
                hidden += 1;
            }
        }
        tracing::info!("windows pop-ups hidden for {hidden} app(s)");
    } else {
        restore_all(&mut state);
    }
    Ok(state.on)
}

/// Called with each notification list: an app that is new since the option was turned on
/// gets its banner hidden too (its first pop-up may still show).
pub fn note<'a>(aumids: impl Iterator<Item = &'a str>) {
    let Ok(mut state) = STATE.lock() else { return };
    if !state.on {
        return;
    }
    for aumid in aumids {
        hide_one(&mut state, aumid);
    }
}

/// Start-up: a crash left values changed; put them back.
pub fn recover() {
    let Ok(bytes) = std::fs::read(file()) else { return };
    let Ok(saved) = serde_json::from_slice::<BTreeMap<String, Option<u32>>>(&bytes) else {
        let _ = std::fs::remove_file(file());
        return;
    };
    if let Ok(mut state) = STATE.lock() {
        state.saved = saved;
        restore_all(&mut state);
        tracing::info!("restored the Windows pop-ups left hidden by an earlier run");
    }
}

/// Exit, logoff, fatal panic: quick and idempotent.
pub fn cleanup() {
    if let Ok(mut state) = STATE.lock() {
        state.on = false;
        if !state.saved.is_empty() {
            restore_all(&mut state);
        }
    }
}
