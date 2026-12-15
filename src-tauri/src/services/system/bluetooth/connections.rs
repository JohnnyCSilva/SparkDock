//! Watch paired endpoints without polling or requesting battery data.
use std::collections::{BTreeMap, HashMap};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::time::Duration;

use tauri::AppHandle;
use windows::core::HSTRING;
use windows::Devices::Bluetooth::{BluetoothDevice, BluetoothLEDevice};
use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationKind, DeviceInformationUpdate, DeviceWatcher};
use windows::Foundation::TypedEventHandler;
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

use super::{prop_bool, prop_guid, props, CONTAINER, IS_CONNECTED};
use crate::{events, subscriptions};

enum Change {
    Added(DeviceInformation),
    Updated(DeviceInformationUpdate),
    Removed(HSTRING),
    Ready,
}

struct Watch(DeviceWatcher);

impl Drop for Watch {
    fn drop(&mut self) {
        let _ = self.0.Stop();
    }
}

fn watch(selector: HSTRING, tx: &Sender<Change>) -> windows::core::Result<Watch> {
    let watcher = DeviceInformation::CreateWatcherWithKindAqsFilterAndAdditionalProperties(
        &selector,
        &props(&[IS_CONNECTED, CONTAINER]),
        DeviceInformationKind::AssociationEndpoint,
    )?;
    let added = tx.clone();
    watcher.Added(&TypedEventHandler::<DeviceWatcher, DeviceInformation>::new(move |_, info| {
        let _ = added.send(Change::Added(info.ok()?.clone()));
        Ok(())
    }))?;
    let updated = tx.clone();
    watcher.Updated(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(move |_, update| {
        let _ = updated.send(Change::Updated(update.ok()?.clone()));
        Ok(())
    }))?;
    let removed = tx.clone();
    watcher.Removed(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(move |_, update| {
        let _ = removed.send(Change::Removed(update.ok()?.Id()?));
        Ok(())
    }))?;
    let ready = tx.clone();
    watcher.EnumerationCompleted(&TypedEventHandler::new(move |_, _| {
        let _ = ready.send(Change::Ready);
        Ok(())
    }))?;
    watcher.Start()?;
    Ok(Watch(watcher))
}

#[derive(Default)]
struct Connections {
    endpoints: HashMap<HSTRING, DeviceInformation>,
    ready: usize,
    previous: Option<BTreeMap<String, String>>,
}

impl Connections {
    fn apply(&mut self, change: Change) -> windows::core::Result<Option<&BTreeMap<String, String>>> {
        match change {
            Change::Added(info) => {
                self.endpoints.insert(info.Id()?, info);
            }
            Change::Updated(update) => {
                if let Some(info) = self.endpoints.get(&update.Id()?) {
                    info.Update(&update)?;
                }
            }
            Change::Removed(id) => {
                self.endpoints.remove(&id);
            }
            Change::Ready => self.ready += 1,
        }
        // Wait for both protocols before publishing the initial snapshot.
        if self.ready < 2 {
            return Ok(None);
        }
        let mut connected = BTreeMap::new();
        for (id, info) in &self.endpoints {
            if prop_bool(info, IS_CONNECTED) != Some(true) {
                continue;
            }
            let key = prop_guid(info, CONTAINER).map(|c| format!("{c:?}")).unwrap_or_else(|| id.to_string());
            connected.insert(key, info.Name()?.to_string());
        }
        if self.previous.as_ref() == Some(&connected) {
            return Ok(None);
        }
        self.previous = Some(connected);
        Ok(self.previous.as_ref())
    }
}

fn run(app: AppHandle, generation: u64) -> windows::core::Result<()> {
    let (tx, rx) = mpsc::channel();
    let _classic = watch(BluetoothDevice::GetDeviceSelectorFromPairingState(true)?, &tx)?;
    let _le = watch(BluetoothLEDevice::GetDeviceSelectorFromPairingState(true)?, &tx)?;
    let mut state = Connections::default();
    loop {
        let change = rx.recv_timeout(Duration::from_secs(2));
        if !subscriptions::is_current("system/bluetooth_connections", generation) {
            return Ok(());
        }
        match change {
            Ok(change) => {
                if let Ok(Some(devices)) = state.apply(change) {
                    events::emit(&app, "system", "bluetooth_connections", &serde_json::json!({ "generation": generation, "devices": devices }));
                }
            }
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => return Ok(()),
        }
    }
}

pub fn start(app: AppHandle, generation: u64) {
    let worker = std::thread::Builder::new().name("bluetooth-connections".into()).spawn(move || {
        if unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok() {
            if run(app, generation).is_err() {
                tracing::warn!("Bluetooth connection watcher unavailable");
            }
            unsafe { CoUninitialize() };
        }
    });
    if worker.is_err() {
        tracing::warn!("Could not start Bluetooth connection watcher");
    }
}

#[test]
#[ignore = "requires Windows Bluetooth services"]
fn initial_snapshot() {
    let (tx, rx) = mpsc::channel();
    let _classic = watch(BluetoothDevice::GetDeviceSelectorFromPairingState(true).unwrap(), &tx).unwrap();
    let _le = watch(BluetoothLEDevice::GetDeviceSelectorFromPairingState(true).unwrap(), &tx).unwrap();
    let mut state = Connections::default();
    loop {
        let event = rx.recv_timeout(Duration::from_secs(10)).unwrap();
        if let Some(devices) = state.apply(event).unwrap() {
            eprintln!("Initial connected count {}", devices.len());
            assert_eq!(state.ready, 2);
            break;
        }
    }
}
