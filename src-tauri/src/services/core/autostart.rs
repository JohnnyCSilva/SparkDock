//! Launch at sign-in: a Task Scheduler task named after the app, with a logon trigger for the
//! current user, that starts the installed sparkdock.exe.
//!
//! - A task, not an HKCU\...\Run value: Windows starts Run entries a minute or more after sign-in
//!   (the Windows taskbar shows all that time), while a logon task runs right away.
//! - Always the current user's task, at normal (not elevated) rights: no admin needed.
//! - Always the installed exe: a dev build (`npm run tauri dev`) registers the installed app if
//!   there is one, never `target\debug\sparkdock.exe`, which needs the Vite server to show anything.
//! - "On" means the task exists, is enabled and starts this exe. A Run entry left by an earlier
//!   version also counts until it is moved to a task.
//! - At start-up an installed build moves an earlier Run entry (HKCU, or HKLM when it may) to the
//!   task, keeping it off if Task Manager had disabled it, and moves the task to this exe when the
//!   app moved.
//! - If Windows refuses the task (a policy), the Run entry is used instead.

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

fn same_path(a: &str, b: &str) -> bool {
    a.trim().trim_matches('"').eq_ignore_ascii_case(b.trim().trim_matches('"'))
}

// ---- the logon task (pure parts, tested anywhere) -----------------------------------------------

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

fn xml_unescape(s: &str) -> String {
    s.replace("&quot;", "\"").replace("&apos;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
}

/// The task definition: start `exe` when `user` signs in, at normal priority, never stopped.
pub fn task_xml(exe: &str, user: &str) -> String {
    let exe = xml_escape(exe);
    let user = xml_escape(user);
    format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Starts SparkDock when you sign in. Turn it off in SparkDock: Settings, General.</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>{user}</UserId>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>{user}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>false</AllowHardTerminate>
    <StartWhenAvailable>false</StartWhenAvailable>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>4</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>"{exe}"</Command>
    </Exec>
  </Actions>
</Task>
"#
    )
}

/// What `schtasks /Query /XML` says about the task: the exe it starts and whether it is enabled.
#[derive(Debug, PartialEq)]
pub struct TaskInfo {
    pub exe: String,
    pub enabled: bool,
}

pub fn parse_task(xml: &str) -> Option<TaskInfo> {
    let start = xml.find("<Command>")? + "<Command>".len();
    let end = start + xml[start..].find("</Command>")?;
    let exe = xml_unescape(xml[start..end].trim()).trim_matches('"').to_string();
    // Disabled tasks carry <Enabled>false</Enabled> in their settings (the trigger stays true).
    let enabled = !xml.contains("<Enabled>false</Enabled>");
    Some(TaskInfo { exe, enabled })
}

// ---- schtasks -----------------------------------------------------------------------------------

/// Text a console program wrote, in the console's (OEM) code page.
#[cfg(windows)]
fn oem_text(bytes: &[u8]) -> String {
    use windows::Win32::Globalization::{MultiByteToWideChar, CP_OEMCP, MULTI_BYTE_TO_WIDE_CHAR_FLAGS};
    if bytes.is_empty() {
        return String::new();
    }
    // SAFETY: plain buffer conversion; the second call writes at most `len` u16s.
    let len = unsafe { MultiByteToWideChar(CP_OEMCP, MULTI_BYTE_TO_WIDE_CHAR_FLAGS(0), bytes, None) };
    if len <= 0 {
        return String::from_utf8_lossy(bytes).into_owned();
    }
    let mut wide = vec![0u16; len as usize];
    let n = unsafe { MultiByteToWideChar(CP_OEMCP, MULTI_BYTE_TO_WIDE_CHAR_FLAGS(0), bytes, Some(&mut wide)) };
    String::from_utf16_lossy(&wide[..n.max(0) as usize])
}

/// Runs schtasks.exe without a console window: (succeeded, stdout, stderr).
#[cfg(windows)]
fn schtasks(args: &[&str]) -> SvcResult<(bool, String, String)> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new("schtasks.exe")
        .args(args)
        .creation_flags(windows::Win32::System::Threading::CREATE_NO_WINDOW.0)
        .output()
        .map_err(|e| SvcError::Internal(format!("schtasks: {e}")))?;
    Ok((out.status.success(), oem_text(&out.stdout), oem_text(&out.stderr)))
}

#[cfg(windows)]
fn task_info(app: &AppHandle) -> Option<TaskInfo> {
    let name = entry_name(app);
    match schtasks(&["/Query", "/TN", &name, "/XML", "ONE"]) {
        Ok((true, xml, _)) => parse_task(&xml),
        _ => None,
    }
}

#[cfg(not(windows))]
fn task_info(_app: &AppHandle) -> Option<TaskInfo> {
    None
}

/// "DOMAIN\user" for the signed-in user (the task runs only for them).
#[cfg(windows)]
fn current_user() -> SvcResult<String> {
    let user = std::env::var("USERNAME").map_err(|_| SvcError::Internal("autostart: no USERNAME".into()))?;
    Ok(match std::env::var("USERDOMAIN") {
        Ok(d) if !d.is_empty() => format!("{d}\\{user}"),
        _ => user,
    })
}

#[cfg(windows)]
fn create_task(app: &AppHandle, exe: &str) -> SvcResult<()> {
    let xml = task_xml(exe, &current_user()?);
    // schtasks reads the file as UTF-16 (the XML says so): little-endian with a BOM.
    let mut bytes: Vec<u8> = vec![0xFF, 0xFE];
    for u in xml.encode_utf16() {
        bytes.extend_from_slice(&u.to_le_bytes());
    }
    let file = std::env::temp_dir().join(format!("sparkdock-logon-task-{}.xml", std::process::id()));
    std::fs::write(&file, &bytes).map_err(|e| SvcError::Io(format!("autostart task file: {e}")))?;
    let path = file.display().to_string();
    let result = schtasks(&["/Create", "/TN", &entry_name(app), "/XML", &path, "/F"]);
    let _ = std::fs::remove_file(&file);
    match result? {
        (true, _, _) => Ok(()),
        (false, out, err) => Err(SvcError::Internal(format!("autostart task: {}", if err.trim().is_empty() { out.trim() } else { err.trim() }))),
    }
}

#[cfg(not(windows))]
fn create_task(_app: &AppHandle, _exe: &str) -> SvcResult<()> {
    Err(SvcError::Unsupported("Starting with the system needs Windows.".into()))
}

#[cfg(windows)]
fn delete_task(app: &AppHandle) {
    if task_info(app).is_some() {
        if let Ok((false, out, err)) = schtasks(&["/Delete", "/TN", &entry_name(app), "/F"]) {
            tracing::warn!(out = %out.trim(), err = %err.trim(), "launch at sign-in: the task could not be removed");
        }
    }
}

#[cfg(not(windows))]
fn delete_task(_app: &AppHandle) {}

// ---- the earlier Run entry ----------------------------------------------------------------------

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

/// The exe the HKCU Run entry starts (quotes and arguments dropped), if there is an entry.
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

/// The Run entry starts `exe` and Task Manager has not disabled it.
fn run_entry_on(app: &AppHandle, exe: &str) -> SvcResult<bool> {
    if !registered_exe(app).is_some_and(|r| same_path(&r, exe)) {
        return Ok(false);
    }
    launcher(app, exe, WindowsEnableMode::CurrentUser)?.is_enabled().map_err(err)
}

/// Removes the Run entry (HKLM too when this process may).
fn remove_run_entry(app: &AppHandle, exe: &str) -> SvcResult<()> {
    launcher(app, exe, WindowsEnableMode::Dynamic)?.disable().map_err(err)
}

// ---- service ------------------------------------------------------------------------------------

pub fn enabled(app: &AppHandle) -> SvcResult<bool> {
    let exe = match startup_exe() {
        Ok(exe) => exe,
        // Dev build with nothing installed: nothing can be on.
        Err(_) => return Ok(false),
    };
    if task_info(app).is_some_and(|t| t.enabled && same_path(&t.exe, &exe)) {
        return Ok(true);
    }
    run_entry_on(app, &exe)
}

pub fn set(app: &AppHandle, on: bool) -> SvcResult<bool> {
    let exe = startup_exe()?;
    remove_run_entry(app, &exe)?;
    if on {
        match create_task(app, &exe) {
            Ok(()) => tracing::info!(exe = %exe, "launch at sign-in on (logon task)"),
            Err(e) => {
                // A policy may forbid tasks: the Run entry still works, only later after sign-in.
                tracing::warn!("launch at sign-in: no logon task ({e}); using the Run entry");
                launcher(app, &exe, WindowsEnableMode::CurrentUser)?.enable().map_err(err)?;
            }
        }
    } else {
        delete_task(app);
        tracing::info!("launch at sign-in off");
    }
    if let Some(stale) = machine_entry(app) {
        tracing::warn!(entry = %stale, "a machine-wide startup entry is left (HKLM Run); removing it needs admin");
    }
    enabled(app)
}

/// Installed builds, once at start-up: move an earlier Run entry to the logon task, and keep the
/// task pointing at this exe.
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
    let task = task_info(app);
    let wanted: Option<bool> = if registered.is_some() || (machine.is_some() && task.is_none()) {
        // An earlier version's Run entry: keep its on/off (Task Manager may have disabled it).
        let on = match &registered {
            Some(r) => launcher(app, r, WindowsEnableMode::CurrentUser).and_then(|l| l.is_enabled().map_err(err)).unwrap_or(true),
            None => true,
        };
        tracing::info!(from = ?registered.or(machine), on, "launch at sign-in: moving the Run entry to a logon task");
        Some(on)
    } else {
        match &task {
            // The app moved: the task follows it (only if it was on).
            Some(t) if !same_path(&t.exe, &exe) => {
                tracing::info!(from = %t.exe, to = %exe, "launch at sign-in: task moved to this exe");
                Some(t.enabled)
            }
            _ => None,
        }
    };
    if let Some(on) = wanted {
        if let Err(e) = set(app, on) {
            tracing::warn!("launch at sign-in repair failed: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_round_trips() {
        let exe = r"C:\Users\João & Ana\AppData\Local\SparkDock\sparkdock.exe";
        let xml = task_xml(exe, r"PC\João");
        assert!(xml.contains("<LogonTrigger>"));
        assert!(xml.contains(r"<UserId>PC\João</UserId>"));
        assert_eq!(parse_task(&xml), Some(TaskInfo { exe: exe.to_string(), enabled: true }));
        let off = xml.replace("<Enabled>true</Enabled>\n    <Hidden>", "<Enabled>false</Enabled>\n    <Hidden>");
        assert_eq!(parse_task(&off).map(|t| t.enabled), Some(false));
        assert_eq!(parse_task("<Task></Task>"), None);
    }

    #[test]
    fn paths_compare_without_quotes_or_case() {
        assert!(same_path(r#""C:\A\b.exe""#, r"c:\a\B.EXE"));
        assert!(!same_path(r"c:\a\b.exe", r"c:\a\c.exe"));
    }
}
