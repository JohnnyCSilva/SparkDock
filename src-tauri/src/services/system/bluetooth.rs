//! Paired Bluetooth devices, whether each is connected, and its battery where Windows knows it
//! (the level Settings shows, DEVPKEY_Bluetooth_Battery). Call from the COM worker; slow-ish
//! (a few hundred ms with several devices), so the UI asks only while the card is open.

use serde::Serialize;
use std::sync::mpsc;
use std::time::{Duration, Instant};
use windows::core::{Interface, GUID, HSTRING};
use windows::Devices::Bluetooth::{BluetoothDevice, BluetoothLEDevice};
use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationCollection, DeviceInformationKind};
use windows::Foundation::IReference;
use windows_collections::IIterable;

use crate::error::{SvcError, SvcResult};

pub mod connections;

const IS_CONNECTED: &str = "System.Devices.Aep.IsConnected";
const CONTAINER: &str = "System.Devices.Aep.ContainerId";
const MAJOR_CLASS: &str = "System.Devices.Aep.Bluetooth.Cod.Major";
const BATTERY: &str = "{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2";

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BtDevice {
    pub id: String,
    pub name: String,
    pub connected: bool,
    /// 0-100 when the device reports it.
    pub battery: Option<u8>,
    /// "audio", "input", "phone", "computer" or "other".
    pub kind: String,
}

fn props(names: &[&str]) -> IIterable<HSTRING> {
    let list: Vec<HSTRING> = names.iter().map(|n| HSTRING::from(*n)).collect();
    IIterable::<HSTRING>::from(list)
}

fn prop_bool(info: &DeviceInformation, name: &str) -> Option<bool> {
    let value = info.Properties().ok()?.Lookup(&HSTRING::from(name)).ok()?;
    value.cast::<IReference<bool>>().ok()?.Value().ok()
}

fn prop_u32(info: &DeviceInformation, name: &str) -> Option<u32> {
    let value = info.Properties().ok()?.Lookup(&HSTRING::from(name)).ok()?;
    value.cast::<IReference<u32>>().ok()?.Value().ok()
}

fn prop_u8(info: &DeviceInformation, name: &str) -> Option<u8> {
    let value = info.Properties().ok()?.Lookup(&HSTRING::from(name)).ok()?;
    value.cast::<IReference<u8>>().ok()?.Value().ok()
}

fn prop_guid(info: &DeviceInformation, name: &str) -> Option<GUID> {
    let value = info.Properties().ok()?.Lookup(&HSTRING::from(name)).ok()?;
    value.cast::<IReference<GUID>>().ok()?.Value().ok()
}

// A COM worker timeout only releases the caller. Bound the WinRT operation itself
// so a stalled lookup cannot hold up subsequent radio and audio requests.
fn find(aqs: &HSTRING, names: &[&str], kind: DeviceInformationKind, deadline: Instant) -> SvcResult<DeviceInformationCollection> {
    let timeout = || SvcError::Timeout("Bluetooth device lookup timed out".into());
    if Instant::now() >= deadline {
        return Err(timeout());
    }
    let op = DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(aqs, &props(names), kind)?;
    let (tx, rx) = mpsc::channel();
    op.when(move |result| {
        let _ = tx.send(result);
    })?;
    let result = rx.recv_timeout(deadline.saturating_duration_since(Instant::now())).map_err(|_| {
        let _ = op.Cancel();
        timeout()
    })?;
    Ok(result?)
}

fn battery_of(container: &GUID, deadline: Instant) -> Option<u8> {
    let aqs = HSTRING::from(format!("System.Devices.ContainerId:=\"{{{container:?}}}\""));
    let nodes = find(&aqs, &[BATTERY], DeviceInformationKind::Device, deadline).ok()?;
    let count = nodes.Size().ok()?;
    for i in 0..count {
        if let Ok(node) = nodes.GetAt(i) {
            if let Some(level) = prop_u8(&node, BATTERY) {
                return Some(level.min(100));
            }
        }
    }
    None
}

fn kind_of(major: Option<u32>) -> &'static str {
    match major {
        Some(1) => "computer",
        Some(2) => "phone",
        Some(4) => "audio",
        Some(5) => "input",
        _ => "other",
    }
}

fn merge_endpoints(merged: &mut Vec<(Option<GUID>, BtDevice)>, found: DeviceInformationCollection) -> SvcResult<()> {
    // A dual-mode device can appear in both results. Merge by container.
    for i in 0..found.Size()? {
        let info = match found.GetAt(i) {
            Ok(d) => d,
            Err(_) => continue,
        };
        let name = info.Name().map(|n| n.to_string()).unwrap_or_default();
        if name.trim().is_empty() {
            continue;
        }
        let connected = prop_bool(&info, IS_CONNECTED).unwrap_or(false);
        let container = prop_guid(&info, CONTAINER);
        let kind = kind_of(prop_u32(&info, MAJOR_CLASS));
        let existing = merged.iter_mut().find(|(c, d)| (container.is_some() && *c == container) || (container.is_none() && d.name == name));
        match existing {
            Some((_, d)) => {
                d.connected = d.connected || connected;
                if d.kind == "other" {
                    d.kind = kind.to_string();
                }
            }
            None => merged.push((
                container,
                BtDevice {
                    id: info.Id().map(|s| s.to_string()).unwrap_or_default(),
                    name,
                    connected,
                    battery: None,
                    kind: kind.to_string(),
                },
            )),
        }
    }
    Ok(())
}

pub fn devices() -> SvcResult<Vec<BtDevice>> {
    // A combined protocol OR filter can stall past the COM worker timeout.
    let deadline = Instant::now() + Duration::from_secs(6);
    let mut merged = Vec::new();
    let classic = BluetoothDevice::GetDeviceSelectorFromPairingState(true)?;
    let le = BluetoothLEDevice::GetDeviceSelectorFromPairingState(true)?;
    for selector in [classic, le] {
        let found = find(&selector, &[IS_CONNECTED, CONTAINER, MAJOR_CLASS], DeviceInformationKind::AssociationEndpoint, deadline)?;
        merge_endpoints(&mut merged, found)?;
    }

    // All optional battery lookups share one budget, regardless of device count.
    let battery_deadline = Instant::now() + Duration::from_secs(1);
    let mut out = Vec::new();
    for (container, mut d) in merged {
        if d.connected {
            if let Some(c) = container.as_ref() {
                d.battery = battery_of(c, battery_deadline);
            }
        }
        out.push(d);
    }
    out.sort_by(|a, b| b.connected.cmp(&a.connected).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}
