//! WebView2 memory: a dock is idle almost all the time, so each dock's WebView runs at the "low"
//! memory target (WebView2 trims its caches and drops what it can rebuild) and goes back to
//! "normal" only while a card, menu or panel is open in it.
//!
//! `BROWSER_ARGS` are the Chromium switches every dock window starts with. They must be the same
//! for every window (they share one WebView2 environment) and match `additionalBrowserArgs` in
//! tauri.conf.json, which the main window uses (a test checks this).

use tauri::WebviewWindow;

/// Tauri's own defaults (the first --disable-features list) plus memory savers:
/// - one renderer process for every dock window (they are the same small page);
/// - no spare renderer kept warm, no back/forward cache (the page never navigates);
/// - no GPU: the dock draws in software. The GPU process alone took 135-220 MB for a mostly
///   static strip; software drawing costs about 0.3 % more CPU when idle (measured 0.6 % vs 0.3 %).
///   Live glass needs WebGL and falls back to the plain glass look (renderer.ts handles no context).
pub const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,SpareRendererForSitePerProcess,BackForwardCache --renderer-process-limit=1 --disable-gpu";

/// Low memory target while nothing is open in this dock; normal while something is.
#[cfg(windows)]
pub fn set_low(window: &WebviewWindow, low: bool) {
    let label = window.label().to_string();
    let result = window.with_webview(move |wv| {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows::core::Interface;
        let level = if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
        // SAFETY: COM calls on the WebView's own thread (with_webview runs there).
        let done = unsafe {
            wv.controller()
                .CoreWebView2()
                .and_then(|core| core.cast::<ICoreWebView2_19>())
                .and_then(|v19| v19.SetMemoryUsageTargetLevel(level))
        };
        if let Err(e) = done {
            // Older WebView2 runtimes lack the call: nothing to do.
            tracing::debug!(%label, "memory target not set: {e}");
        }
    });
    if let Err(e) = result {
        tracing::debug!("memory target: {e}");
    }
}

#[cfg(not(windows))]
pub fn set_low(_window: &WebviewWindow, _low: bool) {}

#[cfg(test)]
mod tests {
    #[test]
    fn main_window_uses_the_same_browser_args() {
        let conf = include_str!("../../../tauri.conf.json");
        assert!(
            conf.contains(&format!("\"additionalBrowserArgs\": \"{}\"", super::BROWSER_ARGS)),
            "tauri.conf.json additionalBrowserArgs must equal shell::memory::BROWSER_ARGS"
        );
    }
}
