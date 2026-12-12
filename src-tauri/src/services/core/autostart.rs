//! Launch at sign-in: one value under HKCU\...\Run, named after the app, that starts the
//! installed sparkdock.exe.
//!
//! - Always the current user's key, never HKLM (no admin needed, and an elevated session cannot
//!   leave a machine-wide entry behind).
//! - Always the installed exe: a dev build (`npm run tauri dev`) registers the installed app if
//!   there is one, never `target\debug\sparkdock.exe`, which needs the Vite server to show anything.
//! - "On" means the entry starts this exe and Task Manager has not disabled it.
//! - At start-up an installed build moves an existing entry to its own path (the app moved, or an
//!   older entry points elsewhere) and removes an HKLM entry it can (one left by an elevated run).

use auto_launch::{AutoLaunch, AutoLaunchBuilder, WindowsEnableMode};
use tauri::AppHandle;

use crate::error::{SvcError, SvcResult};

#[cfg(windows)]
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

fn entry_name(app: &AppHandle) -> String {
    app.package_info().name.clone()
}

/// The exe Windows should start: this one in an installed build; the installed copy in a dev build.
fn startup_exe() -> SvcResult<String> {
    let current = std::env::current_exe().map_err(|e| SvcError::Internal(format!("current exe: {e}")))?;
    if !cfg!(debug_assertions) {
        return Ok(current.display().to_string());
    }
    let file = current.file_name().map(|f| f.to_os_string()).unwrap_or_default();
    let installed = std::env::var_os("LOCALAPPDATA").map(|d| std::path::PathBuf::from(d).join("SparkDock").join(file));
    match installed {
        Some(p) if p.is_file() => Ok(p.display().to_string()),
        _ => Err(SvcError::Unsupported("Install SparkDock to start it with Windows (a dev build cannot).".into())),
    }
}

fn launcher(app: &AppHandle, exe: &str, mode: WindowsEnableMode) -> SvcResult<AutoLaunch> {
    AutoLaunchBuilder::new()
        .set_app_name(&entry_name(app))
        // Quoted: the path has spaces whenever the user name does.
        .set_app_path(&format!("\"{exe}\""))
        .set_windows_enable_mode(mode)
        .build()
        .map_err(|e| SvcError::Internal(format!("autostart: {e}")))
}

fn err(e: auto_launch::Error) -> SvcError {
    SvcError::Internal(format!("autostart: {e}"))
}

/// The exe the HKCU entry starts (quotes and arguments dropped), if there is an entry.
#[cfg(windows)]
fn registered_exe(app: &AppHandle) -> Option<String> {
    use windows::Win32::System::Registry::HKEY_CURRENT_USER;
    let cmd = crate::win::reg_string(HKEY_CURRENT_USER, RUN_KEY, &entry_name(app))?;
    let cmd = cmd.trim();
    let exe = match cmd.strip_prefix('"') {
        Some(rest) => rest.split('"').next().unwrap_or(""),
        // Unquoted: everything up to ".exe".
        None => match cmd.to_ascii_lowercase().find(".exe") {
            Some(i) => &cmd[..i + 4],
            None => cmd,
        },
    };
    Some(exe.to_string())
}

#[cfg(not(windows))]
fn registered_exe(_app: &AppHandle) -> Option<String> {
    None
}

#[cfg(windows)]
fn machine_entry(app: &AppHandle) -> Option<String> {
    use windows::Win32::System::Registry::HKEY_LOCAL_MACHINE;
    crate::win::reg_string(HKEY_LOCAL_MACHINE, RUN_KEY, &entry_name(app))
}

#[cfg(not(windows))]
fn machine_entry(_app: &AppHandle) -> Option<String> {
    None
}

fn same_path(a: &str, b: &str) -> bool {
    a.trim().eq_ignore_ascii_case(b.trim())
}

pub fn enabled(app: &AppHandle) -> SvcResult<bool> {
    let exe = match startup_exe() {
        Ok(exe) => exe,
        // Dev build with nothing installed: nothing can be on.
        Err(_) => return Ok(false),
    };
    let points_here = registered_exe(app).is_some_and(|r| same_path(&r, &exe));
    if !points_here {
        return Ok(false);
    }
    // Also false when Task Manager > Startup apps disabled it.
    launcher(app, &exe, WindowsEnableMode::CurrentUser)?.is_enabled().map_err(err)
}

pub fn set(app: &AppHandle, on: bool) -> SvcResult<bool> {
    let exe = startup_exe()?;
    // Dynamic: removes the HKLM entry too when allowed (only an elevated process may).
    launcher(app, &exe, WindowsEnableMode::Dynamic)?.disable().map_err(err)?;
    if on {
        launcher(app, &exe, WindowsEnableMode::CurrentUser)?.enable().map_err(err)?;
        tracing::info!(exe = %exe, "launch at sign-in on");
    } else {
        tracing::info!("launch at sign-in off");
    }
    if let Some(stale) = machine_entry(app) {
        tracing::warn!(entry = %stale, "a machine-wide startup entry is left (HKLM Run); removing it needs admin");
    }
    enabled(app)
}

/// Installed builds, once at start-up: keep an existing entry pointing at this exe.
pub fn repair(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let exe = match startup_exe() {
        Ok(exe) => exe,
        Err(_) => return,
    };
    let registered = registered_exe(app);
    let machine = machine_entry(app);
    let moved = registered.as_deref().is_some_and(|r| !same_path(r, &exe));
    // Only an HKLM entry: Windows would start whatever it names (once a dev build). Move it here.
    let only_machine = registered.is_none() && machine.is_some();
    if !moved && !only_machine {
        return;
    }
    tracing::info!(from = ?registered.or(machine), to = %exe, "launch at sign-in: entry moved to this exe");
    if let Err(e) = set(app, true) {
        tracing::warn!("launch at sign-in repair failed: {e}");
    }
}
