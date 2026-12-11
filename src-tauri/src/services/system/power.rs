//! Power menu: lock, sleep, hibernate, sign out, restart and shut down, plus whether Windows
//! has updates waiting for a restart (then restart / shut down can install them first, like the
//! Start menu's "Update and restart").

use serde::{Deserialize, Serialize};
use windows::core::HSTRING;
use windows::Win32::Foundation::{CloseHandle, ERROR_SUCCESS, HANDLE, LUID};
use windows::Win32::Security::{
    AdjustTokenPrivileges, LookupPrivilegeValueW, LUID_AND_ATTRIBUTES, SE_PRIVILEGE_ENABLED, SE_SHUTDOWN_NAME, TOKEN_ADJUST_PRIVILEGES,
    TOKEN_PRIVILEGES, TOKEN_QUERY,
};
use windows::Win32::System::Power::{IsPwrHibernateAllowed, IsPwrSuspendAllowed, SetSuspendState};
use windows::Win32::System::Registry::{RegCloseKey, RegOpenKeyExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY};
use windows::Win32::System::Shutdown::{
    ExitWindowsEx, InitiateShutdownW, LockWorkStation, EWX_LOGOFF, SHTDN_REASON_FLAG_PLANNED, SHTDN_REASON_MAJOR_OTHER, SHUTDOWN_FLAGS,
    SHUTDOWN_HYBRID, SHUTDOWN_INSTALL_UPDATES, SHUTDOWN_POWEROFF, SHUTDOWN_RESTART,
};
use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

use crate::error::{SvcError, SvcResult};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerStatus {
    /// Updates are installed and wait for a restart.
    pub updates_pending: bool,
    pub can_sleep: bool,
    pub can_hibernate: bool,
}

/// Keys Windows Update and servicing leave while a restart is needed to finish updates.
const PENDING_KEYS: [&str; 2] = [
    r"SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired",
    r"SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending",
];

fn key_exists(path: &str) -> bool {
    let mut key = HKEY::default();
    let ok = unsafe { RegOpenKeyExW(HKEY_LOCAL_MACHINE, &HSTRING::from(path), None, KEY_READ | KEY_WOW64_64KEY, &mut key) } == ERROR_SUCCESS;
    if ok {
        unsafe {
            let _ = RegCloseKey(key);
        }
    }
    ok
}

pub fn status() -> SvcResult<PowerStatus> {
    Ok(PowerStatus {
        updates_pending: PENDING_KEYS.iter().any(|k| key_exists(k)),
        can_sleep: unsafe { IsPwrSuspendAllowed() },
        can_hibernate: unsafe { IsPwrHibernateAllowed() },
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionArgs {
    /// lock | sleep | hibernate | signout | restart | shutdown
    pub action: String,
    /// Restart / shut down: install the waiting updates first.
    #[serde(default)]
    pub update: bool,
}

/// Restart and shut down need SeShutdownPrivilege switched on in our own token.
fn enable_shutdown_privilege() -> SvcResult<()> {
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token)?;
        let mut luid = LUID::default();
        let looked = LookupPrivilegeValueW(None, SE_SHUTDOWN_NAME, &mut luid);
        let result = looked.and_then(|_| {
            let tp = TOKEN_PRIVILEGES { PrivilegeCount: 1, Privileges: [LUID_AND_ATTRIBUTES { Luid: luid, Attributes: SE_PRIVILEGE_ENABLED }] };
            AdjustTokenPrivileges(token, false, Some(&tp as *const TOKEN_PRIVILEGES), 0, None, None)
        });
        let _ = CloseHandle(token);
        result.map_err(SvcError::from)
    }
}

fn shutdown(flags: SHUTDOWN_FLAGS) -> SvcResult<()> {
    enable_shutdown_privilege()?;
    let code = unsafe { InitiateShutdownW(None, None, 0, flags, SHTDN_REASON_MAJOR_OTHER | SHTDN_REASON_FLAG_PLANNED) };
    if code == 0 {
        Ok(())
    } else {
        Err(SvcError::internal(format!("InitiateShutdown failed ({code})")))
    }
}

pub fn act(a: ActionArgs) -> SvcResult<()> {
    let updates = if a.update { SHUTDOWN_INSTALL_UPDATES } else { SHUTDOWN_FLAGS(0) };
    match a.action.as_str() {
        "lock" => unsafe { LockWorkStation() }.map_err(SvcError::from),
        "sleep" | "hibernate" => {
            // Returns false when Windows refused (no sleep state, policy).
            if unsafe { SetSuspendState(a.action == "hibernate", false, false) } {
                Ok(())
            } else {
                Err(SvcError::unsupported("Windows did not allow that power state"))
            }
        }
        "signout" => unsafe { ExitWindowsEx(EWX_LOGOFF, SHTDN_REASON_MAJOR_OTHER | SHTDN_REASON_FLAG_PLANNED) }.map_err(SvcError::from),
        "restart" => shutdown(SHUTDOWN_RESTART | updates),
        // Hybrid = Fast Startup, like the Start menu's Shut down.
        "shutdown" => shutdown(SHUTDOWN_POWEROFF | SHUTDOWN_HYBRID | updates),
        other => Err(SvcError::bad_args(format!("unknown power action {other}"))),
    }
}
