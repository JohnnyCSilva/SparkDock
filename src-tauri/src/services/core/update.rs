//! `app.update_*`: automatic updates from GitHub Releases.
//!
//! - Checks `latest.json` of the newest release 2 minutes after start and every 6 hours, while
//!   "Automatic updates" is on (store key `app.autoUpdate`, default on). "Check for updates" in
//!   Settings > About checks at once, whatever the setting.
//! - A newer version is downloaded in the background and its signature checked against
//!   `updater.pub` (the minisign public key, built in). It then stays pending: the page shows one
//!   alert and Settings > About a Restart and update button. Nothing installs without a click.
//! - Installing runs the usual cleanup first (taskbar back, app bar removed), then the NSIS
//!   installer in passive mode, which restarts SparkDock.
//! - Without a public key (a build made before the keys existed) everything reports "unavailable".
//!
//! Every change is pushed as `svc://app/update` with the whole status.

use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::error::{SvcError, SvcResult};
use crate::events;
use crate::registry::{NoArgs, Registrar};
use crate::services::core::store;

/// Minisign public key of the release signing key (empty until the keys exist).
const PUBKEY: &str = include_str!("../../../updater.pub");
const AUTO_KEY: &str = "app.autoUpdate";
const FIRST_CHECK: Duration = Duration::from_secs(120);
const EVERY: Duration = Duration::from_secs(6 * 3600);

#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct Status {
    current: String,
    /// idle, checking, downloading, ready, installing, error, off, unavailable
    state: &'static str,
    version: Option<String>,
    notes: Option<String>,
    progress: Option<f64>,
    error: Option<String>,
    checked_at: Option<i64>,
}

struct Pending {
    update: Update,
    bytes: Vec<u8>,
}

static STATUS: Mutex<Option<Status>> = Mutex::new(None);
static PENDING: Mutex<Option<Pending>> = Mutex::new(None);
static BUSY: Mutex<bool> = Mutex::new(false);

fn configured() -> bool {
    !PUBKEY.trim().is_empty()
}

fn auto_on() -> bool {
    store::get_as::<bool>(AUTO_KEY).unwrap_or(true)
}

fn status(app: &AppHandle) -> Status {
    let mut guard = STATUS.lock().unwrap_or_else(|e| e.into_inner());
    let s = guard.get_or_insert_with(|| Status {
        current: app.package_info().version.to_string(),
        state: if configured() { "idle" } else { "unavailable" },
        ..Status::default()
    });
    s.clone()
}

/// Changes the status and tells the page.
fn set(app: &AppHandle, f: impl FnOnce(&mut Status)) {
    let snapshot = {
        let mut guard = STATUS.lock().unwrap_or_else(|e| e.into_inner());
        let s = guard.get_or_insert_with(|| Status { current: app.package_info().version.to_string(), ..Status::default() });
        f(s);
        s.clone()
    };
    events::emit(app, "app", "update", &snapshot);
}

/// The endpoint (latest.json of the newest release) and passive install mode come from
/// tauri.conf.json; the key from updater.pub.
fn updater(app: &AppHandle) -> SvcResult<tauri_plugin_updater::Updater> {
    app.updater_builder()
        .pubkey(PUBKEY.trim())
        .timeout(Duration::from_secs(30))
        // The installer exits the app with process::exit: put the taskbar back and save first.
        .on_before_exit(|| crate::lifecycle::run_cleanup("update"))
        .build()
        .map_err(|e| SvcError::Internal(format!("updater: {e}")))
}

/// Check, and download what it finds. One at a time; a pending update is not fetched again.
async fn check(app: AppHandle) {
    if !configured() {
        return;
    }
    {
        let mut busy = BUSY.lock().unwrap_or_else(|e| e.into_inner());
        if *busy {
            return;
        }
        *busy = true;
    }
    let result = check_inner(&app).await;
    *BUSY.lock().unwrap_or_else(|e| e.into_inner()) = false;
    if let Err(e) = result {
        tracing::warn!("update check failed: {e}");
        set(&app, |s| {
            s.state = "error";
            s.error = Some(e.to_string());
            s.progress = None;
        });
    }
}

async fn check_inner(app: &AppHandle) -> SvcResult<()> {
    let pending_version = PENDING.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|p| p.update.version.clone());
    set(app, |s| {
        s.state = "checking";
        s.error = None;
    });
    let found = updater(app)?.check().await.map_err(|e| SvcError::Http(format!("update check: {e}")))?;
    let now = chrono::Utc::now().timestamp_millis();
    let update = match found {
        Some(u) => u,
        None => {
            set(app, |s| {
                s.state = "idle";
                s.version = None;
                s.notes = None;
                s.checked_at = Some(now);
            });
            return Ok(());
        }
    };
    if pending_version.as_deref() == Some(update.version.as_str()) {
        set(app, |s| {
            s.state = "ready";
            s.checked_at = Some(now);
        });
        return Ok(());
    }
    tracing::info!(version = %update.version, "update found: downloading");
    let version = update.version.clone();
    let notes = update.body.clone();
    set(app, |s| {
        s.state = "downloading";
        s.version = Some(version.clone());
        s.notes = notes.clone();
        s.progress = Some(0.0);
        s.checked_at = Some(now);
    });
    let progress_app = app.clone();
    let mut received: u64 = 0;
    let mut last_sent = 0.0_f64;
    let bytes = update
        .download(
            move |chunk, total| {
                received += chunk as u64;
                if let Some(total) = total.filter(|t| *t > 0) {
                    let p = (received as f64 / total as f64).min(1.0);
                    // At most every 10 %: no event storm.
                    if p - last_sent >= 0.1 {
                        last_sent = p;
                        set(&progress_app, |s| s.progress = Some(p));
                    }
                }
            },
            || {},
        )
        .await
        .map_err(|e| SvcError::Http(format!("update download: {e}")))?;
    tracing::info!(version = %version, size = bytes.len(), "update downloaded and verified: pending");
    *PENDING.lock().unwrap_or_else(|e| e.into_inner()) = Some(Pending { update, bytes });
    set(app, |s| {
        s.state = "ready";
        s.progress = None;
    });
    Ok(())
}

fn install(app: &AppHandle) -> SvcResult<()> {
    let pending = PENDING.lock().unwrap_or_else(|e| e.into_inner()).take();
    let pending = match pending {
        Some(p) => p,
        None => return Err(SvcError::NotFound("no update is ready".into())),
    };
    tracing::info!(version = %pending.update.version, "installing update");
    set(app, |s| s.state = "installing");
    // On success this never returns: the installer starts, cleanup runs, the process exits.
    if let Err(e) = pending.update.install(&pending.bytes) {
        tracing::error!("update install failed: {e}");
        *PENDING.lock().unwrap_or_else(|e| e.into_inner()) = Some(pending);
        set(app, |s| {
            s.state = "error";
            s.error = Some(format!("{e}"));
        });
        return Err(SvcError::Internal(format!("update install: {e}")));
    }
    Ok(())
}

#[derive(Deserialize)]
struct AutoArgs {
    enabled: bool,
}

pub fn register(reg: &mut Registrar) {
    reg.add("app", "update_status", |app: AppHandle, _: NoArgs| async move {
        let mut s = status(&app);
        if configured() && s.state == "idle" && !auto_on() {
            s.state = "off";
        }
        Ok::<_, SvcError>(s)
    });
    reg.add("app", "update_check", |app: AppHandle, _: NoArgs| async move {
        crate::services::core::smoke::guard("app.update_check")?;
        if !configured() {
            return Err(SvcError::Unsupported("This build has no update key.".into()));
        }
        tauri::async_runtime::spawn(check(app.clone()));
        Ok(status(&app))
    });
    reg.add_blocking("app", "update_install", |app: AppHandle, _: NoArgs| {
        crate::services::core::smoke::guard("app.update_install")?;
        install(&app)
    });
    reg.add("app", "update_auto_set", |app: AppHandle, a: AutoArgs| async move {
        store::set_value(&app, AUTO_KEY, serde_json::Value::Bool(a.enabled));
        if a.enabled {
            tauri::async_runtime::spawn(check(app.clone()));
        }
        Ok::<_, SvcError>(a.enabled)
    });
    reg.on_setup(|app: &AppHandle| {
        if !configured() || cfg!(debug_assertions) {
            return;
        }
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(FIRST_CHECK).await;
            loop {
                if auto_on() {
                    check(app.clone()).await;
                }
                tokio::time::sleep(EVERY).await;
            }
        });
    });
}
