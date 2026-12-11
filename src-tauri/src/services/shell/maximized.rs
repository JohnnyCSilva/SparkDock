//! When the dock gives its strip back (auto-hide on) or takes it (auto-hide off), the work area
//! changes but windows that are already maximised keep their old size. This re-fits them to the
//! new work area of the dock's screen, keeping them maximised (only their rectangle changes,
//! with the same frame overhang Windows gives a maximised window). Main thread.

use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{MonitorFromWindow, MONITOR_DEFAULTTONEAREST};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowRect, GetWindowThreadProcessId, IsWindowVisible, IsZoomed, SetWindowPos, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE,
    SWP_NOOWNERZORDER, SWP_NOZORDER,
};

use super::model::Edge;
use super::{monitors, watch};

unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let list = unsafe { &mut *(lparam.0 as *mut Vec<HWND>) };
    list.push(hwnd);
    BOOL(1)
}

/// Re-fits every maximised window on the screen named `monitor_id` (device name).
pub(super) fn refit(monitor_id: &str, edge: Edge) {
    let mut all: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut all as *mut Vec<HWND> as isize));
    }
    let own = std::process::id();
    let mut moved = 0;
    for h in all {
        unsafe {
            if !IsWindowVisible(h).as_bool() || !IsZoomed(h).as_bool() || watch::is_cloaked(h) {
                continue;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(h, Some(&mut pid as *mut u32));
            if pid == own {
                continue;
            }
            let mon = match monitors::info_for(MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST)) {
                Some(m) if m.id == monitor_id => m,
                _ => continue,
            };
            let mut r = RECT::default();
            if GetWindowRect(h, &mut r).is_err() {
                continue;
            }
            let work = mon.work;
            // The frame a maximised window hangs past the work area (0 on borderless apps).
            let dx = (work.left - r.left).max(0);
            let (top, bottom) = match edge {
                Edge::Bottom => (r.top, work.bottom + dx),
                Edge::Top => (work.top - dx, r.bottom),
            };
            let target = RECT { left: work.left - dx, top, right: work.right + dx, bottom };
            if target == r {
                continue;
            }
            let ok = SetWindowPos(
                h,
                None,
                target.left,
                target.top,
                target.right - target.left,
                target.bottom - target.top,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS,
            )
            .is_ok();
            if ok {
                moved += 1;
            }
        }
    }
    if moved > 0 {
        tracing::info!(monitor = %monitor_id, moved, "maximised windows re-fitted to the new work area");
    }
}
