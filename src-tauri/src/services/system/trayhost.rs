//! SparkDock's own tray on Windows 11 (where the taskbar draws the notification area in XAML and
//! its icons can't be read). Apps add, change and remove their tray icons by sending WM_COPYDATA
//! to the first window of class "Shell_TrayWnd". This module creates such a window, kept above
//! Explorer's, so every message reaches it first: it remembers each icon (owner window, id,
//! callback message, version, tooltip, picture) and passes the message on to Explorer's real
//! taskbar unchanged, so the Windows tray keeps working exactly as before.
//!
//! When it starts it broadcasts "TaskbarCreated" (what Explorer does after a restart), so apps
//! send their icons again and the list fills at once. Clicks are posted to the owner window the
//! way the taskbar sends them. Everything here runs on one dedicated thread with its own
//! message loop; it starts when the Tray tile first asks and stops when SparkDock exits.

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::Mutex;

use serde::Serialize;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
use windows::Win32::System::DataExchange::COPYDATASTRUCT;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Shell::NIN_SELECT;
use windows::Win32::UI::WindowsAndMessaging::{
    AllowSetForegroundWindow, ChangeWindowMessageFilterEx, CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW,
    FindWindowExW, GetCursorPos, GetMessageW, GetWindowThreadProcessId, IsWindow, PostMessageW, PostQuitMessage,
    RegisterClassW, RegisterWindowMessageW, SendMessageTimeoutW, SetTimer, SetWindowPos, TranslateMessage, HICON,
    HWND_BROADCAST, HWND_TOPMOST, MSG, MSGFLT_ALLOW, SMTO_ABORTIFHUNG, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, WM_CLOSE,
    WM_CONTEXTMENU, WM_COPYDATA, WM_DESTROY, WM_LBUTTONDBLCLK, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_RBUTTONDOWN,
    WM_RBUTTONUP, WM_TIMER, WNDCLASSW, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP,
};

use crate::error::{SvcError, SvcResult};

/// What Shell_NotifyIcon puts in COPYDATASTRUCT.lpData (dwData = 1). Handles are 32 bits wide
/// on the wire, also on 64-bit Windows.
#[repr(C)]
#[derive(Clone, Copy)]
struct NotifyIconData32 {
    cb_size: u32,
    hwnd: u32,
    uid: u32,
    flags: u32,
    callback: u32,
    hicon: u32,
    tip: [u16; 128],
    state: u32,
    state_mask: u32,
    info: [u16; 256],
    version: u32,
    info_title: [u16; 64],
    info_flags: u32,
    guid: [u8; 16],
    balloon_icon: u32,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct TrayMessage {
    signature: u32,
    message: u32,
    nid: NotifyIconData32,
}

const SIGNATURE: u32 = 0x3475_3423;
const NIM_ADD: u32 = 0;
const NIM_MODIFY: u32 = 1;
const NIM_DELETE: u32 = 2;
const NIM_SETVERSION: u32 = 4;
const NIF_MESSAGE: u32 = 0x1;
const NIF_ICON: u32 = 0x2;
const NIF_TIP: u32 = 0x4;
const NIF_STATE: u32 = 0x8;
const NIF_GUID: u32 = 0x20;
const NIS_HIDDEN: u32 = 0x1;
const TIMER_TOPMOST: usize = 1;

#[derive(Clone, Debug)]
struct Item {
    hwnd: isize,
    uid: u32,
    guid: Option<[u8; 16]>,
    callback: u32,
    version: u32,
    tip: String,
    icon: Option<String>,
    hidden: bool,
}

impl Item {
    fn same(&self, hwnd: isize, uid: u32, guid: Option<[u8; 16]>) -> bool {
        match (self.guid, guid) {
            (Some(a), Some(b)) => a == b,
            _ => self.hwnd == hwnd && self.uid == uid,
        }
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HostIcon {
    /// "<hwnd>:<uid>" (or the icon's GUID).
    pub key: String,
    pub hwnd: i64,
    pub uid: u32,
    pub callback: u32,
    pub version: u32,
    pub tooltip: String,
    /// PNG data URL.
    pub icon: Option<String>,
}

static ITEMS: Mutex<Vec<Item>> = Mutex::new(Vec::new());
static HOST: AtomicIsize = AtomicIsize::new(0);
static STARTED: AtomicBool = AtomicBool::new(false);
/// hicon -> data URL. Apps reuse the same handle while the picture stays the same.
static ICON_CACHE: Mutex<Option<HashMap<isize, Option<String>>>> = Mutex::new(None);

fn items() -> std::sync::MutexGuard<'static, Vec<Item>> {
    ITEMS.lock().unwrap_or_else(|p| p.into_inner())
}

/// 32-bit wire handle -> pointer-sized handle (handles are sign-extended).
fn widen(v: u32) -> isize {
    v as i32 as isize
}

fn icon_url(hicon: isize) -> Option<String> {
    if hicon == 0 {
        return None;
    }
    {
        let g = ICON_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(found) = g.as_ref().and_then(|m| m.get(&hicon)) {
            return found.clone();
        }
    }
    let url = super::icon::to_data_url(HICON(hicon as *mut c_void));
    let mut g = ICON_CACHE.lock().unwrap_or_else(|p| p.into_inner());
    let map = g.get_or_insert_with(HashMap::new);
    if map.len() > 300 {
        map.clear();
    }
    map.insert(hicon, url.clone());
    url
}

/// Explorer's taskbar: the first "Shell_TrayWnd" that isn't ours.
fn real_tray() -> Option<HWND> {
    let ours = HOST.load(Ordering::SeqCst);
    let mut after: Option<HWND> = None;
    for _ in 0..8 {
        let h = unsafe { FindWindowExW(None, after, w!("Shell_TrayWnd"), PCWSTR::null()) }.ok()?;
        if h.is_invalid() {
            return None;
        }
        if h.0 as isize != ours {
            return Some(h);
        }
        after = Some(h);
    }
    None
}

/// Records what a Shell_NotifyIcon call does. Returns true when it was an icon message.
fn record(data: &COPYDATASTRUCT) -> bool {
    if data.dwData != 1 || data.lpData.is_null() || (data.cbData as usize) < 8 + 24 {
        return false;
    }
    // Older apps send a shorter NOTIFYICONDATA: copy what came into a zeroed full-size struct.
    let mut msg: TrayMessage = unsafe { std::mem::zeroed() };
    let n = (data.cbData as usize).min(std::mem::size_of::<TrayMessage>());
    unsafe { std::ptr::copy_nonoverlapping(data.lpData as *const u8, &mut msg as *mut TrayMessage as *mut u8, n) };
    if msg.signature != SIGNATURE {
        return false;
    }
    let nid = msg.nid;
    let hwnd = widen(nid.hwnd);
    let guid = if nid.flags & NIF_GUID != 0 { Some(nid.guid) } else { None };
    let mut list = items();
    match msg.message {
        NIM_ADD | NIM_MODIFY => {
            let idx = match list.iter().position(|i| i.same(hwnd, nid.uid, guid)) {
                Some(i) => i,
                None => {
                    if msg.message == NIM_MODIFY && hwnd == 0 {
                        return true;
                    }
                    list.push(Item { hwnd, uid: nid.uid, guid, callback: 0, version: 0, tip: String::new(), icon: None, hidden: false });
                    list.len() - 1
                }
            };
            let item = &mut list[idx];
            if hwnd != 0 {
                item.hwnd = hwnd;
            }
            if nid.flags & NIF_MESSAGE != 0 {
                item.callback = nid.callback;
            }
            if nid.flags & NIF_TIP != 0 {
                item.tip = super::util::from_wide(&nid.tip).trim().to_string();
            }
            if nid.flags & NIF_STATE != 0 && nid.state_mask & NIS_HIDDEN != 0 {
                item.hidden = nid.state & NIS_HIDDEN != 0;
            }
            if nid.flags & NIF_ICON != 0 {
                item.icon = icon_url(widen(nid.hicon));
            }
        }
        NIM_DELETE => list.retain(|i| !i.same(hwnd, nid.uid, guid)),
        NIM_SETVERSION => {
            if let Some(item) = list.iter_mut().find(|i| i.same(hwnd, nid.uid, guid)) {
                item.version = nid.version;
            }
        }
        _ => {}
    }
    true
}

unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        WM_COPYDATA => {
            let data = lparam.0 as *const COPYDATASTRUCT;
            let is_icon = if data.is_null() { false } else { record(unsafe { &*data }) };
            // Pass everything on to Explorer (icons, app bars, icon-rect queries) and answer
            // with its reply, so callers can't tell the difference.
            let mut result: usize = 0;
            if let Some(real) = real_tray() {
                unsafe {
                    SendMessageTimeoutW(real, WM_COPYDATA, wparam, lparam, SMTO_ABORTIFHUNG, 2000, Some(&mut result as *mut usize));
                }
            }
            // An icon Explorer already knows (after our TaskbarCreated) is still added here.
            if is_icon && result == 0 {
                result = 1;
            }
            LRESULT(result as isize)
        }
        WM_TIMER => {
            if wparam.0 == TIMER_TOPMOST {
                keep_on_top(hwnd);
            }
            LRESULT(0)
        }
        WM_CLOSE => {
            unsafe {
                let _ = DestroyWindow(hwnd);
            }
            LRESULT(0)
        }
        WM_DESTROY => {
            HOST.store(0, Ordering::SeqCst);
            unsafe { PostQuitMessage(0) };
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

/// Above Explorer's taskbar in z-order, so FindWindow("Shell_TrayWnd") finds this window first.
fn keep_on_top(hwnd: HWND) {
    unsafe {
        let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
}

fn run() {
    unsafe {
        let module = GetModuleHandleW(PCWSTR::null()).map(|m| m.into()).unwrap_or_default();
        let class = WNDCLASSW { lpfnWndProc: Some(wndproc), hInstance: module, lpszClassName: w!("Shell_TrayWnd"), ..Default::default() };
        RegisterClassW(&class);
        let hwnd = match CreateWindowExW(
            WS_EX_TOOLWINDOW | WS_EX_TOPMOST,
            w!("Shell_TrayWnd"),
            w!(""),
            WS_POPUP,
            0,
            0,
            0,
            0,
            None,
            None,
            Some(module),
            None,
        ) {
            Ok(h) => h,
            Err(e) => {
                tracing::warn!("tray host: could not create its window: {e}");
                STARTED.store(false, Ordering::SeqCst);
                return;
            }
        };
        HOST.store(hwnd.0 as isize, Ordering::SeqCst);
        let created = RegisterWindowMessageW(w!("TaskbarCreated"));
        // Let apps of any integrity level reach this window.
        let _ = ChangeWindowMessageFilterEx(hwnd, WM_COPYDATA, MSGFLT_ALLOW, None);
        if created != 0 {
            let _ = ChangeWindowMessageFilterEx(hwnd, created, MSGFLT_ALLOW, None);
        }
        keep_on_top(hwnd);
        SetTimer(Some(hwnd), TIMER_TOPMOST, 2000, None);
        // Ask every app to send its icons again; they reach this window first.
        if created != 0 {
            let _ = PostMessageW(Some(HWND_BROADCAST), created, WPARAM(0), LPARAM(0));
        }
        tracing::info!("tray host started");
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        tracing::info!("tray host stopped");
    }
}

/// Starts the host once (idempotent).
pub fn ensure_started() {
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Err(e) = std::thread::Builder::new().name("sparkdock-tray".into()).spawn(run) {
        tracing::warn!("tray host: could not start its thread: {e}");
        STARTED.store(false, Ordering::SeqCst);
    }
}

/// Exit / logoff: remove the window so Explorer's taskbar is the only tray again.
pub fn stop() {
    let raw = HOST.load(Ordering::SeqCst);
    if raw != 0 {
        unsafe {
            let _ = PostMessageW(Some(HWND(raw as *mut c_void)), WM_CLOSE, WPARAM(0), LPARAM(0));
        }
    }
}

/// The icons seen so far, in the order they were added (closed apps dropped).
pub fn icons() -> Vec<HostIcon> {
    let mut list = items();
    list.retain(|i| unsafe { IsWindow(Some(HWND(i.hwnd as *mut c_void))) }.as_bool());
    list.iter()
        .filter(|i| !i.hidden)
        .map(|i| HostIcon {
            key: match i.guid {
                Some(g) => g.iter().map(|b| format!("{b:02x}")).collect(),
                None => format!("{}:{}", i.hwnd, i.uid),
            },
            hwnd: i.hwnd as i64,
            uid: i.uid,
            callback: i.callback,
            version: i.version,
            tooltip: i.tip.clone(),
            icon: i.icon.clone(),
        })
        .collect()
}

/// Sends a click to an icon's owner the way the taskbar does.
pub fn click(hwnd: i64, uid: u32, callback: u32, version: u32, button: &str) -> SvcResult<()> {
    if callback < 0x0400 {
        return Err(SvcError::bad_args("not a tray icon message"));
    }
    let owner = HWND(hwnd as isize as *mut c_void);
    let mut pt = POINT::default();
    unsafe {
        if !IsWindow(Some(owner)).as_bool() {
            return Err(SvcError::NotFound("that app has closed".into()));
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(owner, Some(&mut pid as *mut u32));
        // Lets the app bring its menu or window to the front.
        let _ = AllowSetForegroundWindow(pid);
        let _ = GetCursorPos(&mut pt);
    }
    let post = |m: u32| -> SvcResult<()> {
        let (wp, lp) = if version >= 4 {
            // Version 4: wParam = anchor point, lParam = LOWORD event, HIWORD icon id.
            let anchor = ((pt.y as u32 & 0xFFFF) << 16) | (pt.x as u32 & 0xFFFF);
            (anchor as usize, (((uid & 0xFFFF) << 16) | (m & 0xFFFF)) as isize)
        } else {
            (uid as usize, m as isize)
        };
        unsafe { PostMessageW(Some(owner), callback, WPARAM(wp), LPARAM(lp)) }.map_err(|e| SvcError::Internal(e.to_string()))
    };
    match button {
        "left" => {
            post(WM_LBUTTONDOWN)?;
            post(WM_LBUTTONUP)?;
            if version >= 4 {
                post(NIN_SELECT)?;
            }
        }
        "right" => {
            post(WM_RBUTTONDOWN)?;
            post(WM_RBUTTONUP)?;
            if version >= 4 {
                post(WM_CONTEXTMENU)?;
            }
        }
        "double" => {
            post(WM_LBUTTONDOWN)?;
            post(WM_LBUTTONUP)?;
            post(WM_LBUTTONDBLCLK)?;
            post(WM_LBUTTONUP)?;
        }
        _ => return Err(SvcError::bad_args("button must be left, right or double")),
    }
    Ok(())
}
