//! Wi-Fi networks for the Controls panel (Native Wifi API): the networks in range, connecting to
//! one Windows already knows (saved profile), and disconnecting. A new secured network needs its
//! password typed into Windows' own list, which the UI opens instead.
//! Since Windows 11 24H2 apps need location access to read network names: without it the list
//! comes back denied (error 5) or nameless, and the UI says so.

use serde::{Deserialize, Serialize};
use windows::core::{GUID, PCWSTR};
use windows::Win32::Foundation::HANDLE;
use windows::Win32::NetworkManagement::WiFi::{
    dot11_BSS_type_infrastructure, wlan_connection_mode_profile, WlanCloseHandle, WlanConnect, WlanDisconnect, WlanEnumInterfaces,
    WlanFreeMemory, WlanGetAvailableNetworkList, WlanOpenHandle, WlanScan, DOT11_SSID, WLAN_AVAILABLE_NETWORK, WLAN_AVAILABLE_NETWORK_CONNECTED,
    WLAN_AVAILABLE_NETWORK_HAS_PROFILE, WLAN_AVAILABLE_NETWORK_LIST, WLAN_CONNECTION_PARAMETERS, WLAN_INTERFACE_INFO_LIST,
};

use crate::error::{SvcError, SvcResult};

const ERROR_ACCESS_DENIED: u32 = 5;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub ssid: String,
    /// 0-100.
    pub signal: u32,
    pub secured: bool,
    pub connected: bool,
    /// Windows has a saved profile: one click connects.
    pub known: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiList {
    /// This PC has a Wi-Fi adapter.
    pub adapter: bool,
    /// Windows hid the network names (location access is off for apps).
    pub denied: bool,
    pub networks: Vec<WifiNetwork>,
}

/// An open WLAN client handle and the first Wi-Fi interface; closed on drop.
struct Client {
    handle: HANDLE,
    iface: Option<GUID>,
}

impl Client {
    fn open() -> SvcResult<Client> {
        let mut version = 0u32;
        let mut handle = HANDLE::default();
        let code = unsafe { WlanOpenHandle(2, None, &mut version, &mut handle) };
        if code != 0 {
            return Err(SvcError::unsupported(format!("Wi-Fi service unavailable ({code})")));
        }
        let mut client = Client { handle, iface: None };
        unsafe {
            let mut list: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
            if WlanEnumInterfaces(handle, None, &mut list) == 0 && !list.is_null() {
                let count = (*list).dwNumberOfItems as usize;
                if count > 0 {
                    let first = (*list).InterfaceInfo.as_ptr();
                    client.iface = Some((*first).InterfaceGuid);
                }
                WlanFreeMemory(list as *const core::ffi::c_void);
            }
        }
        Ok(client)
    }
}

impl Drop for Client {
    fn drop(&mut self) {
        unsafe {
            WlanCloseHandle(self.handle, None);
        }
    }
}

fn ssid_text(s: &DOT11_SSID) -> String {
    let len = (s.uSSIDLength as usize).min(32);
    String::from_utf8_lossy(&s.ucSSID[..len]).trim().to_string()
}

fn wide_text(w: &[u16]) -> String {
    let len = w.iter().position(|c| *c == 0).unwrap_or(w.len());
    String::from_utf16_lossy(&w[..len])
}

/// Every entry Windows reports (one per profile and one per network), unmerged.
fn raw_networks(c: &Client, iface: &GUID) -> Result<Vec<WLAN_AVAILABLE_NETWORK>, u32> {
    unsafe {
        let mut list: *mut WLAN_AVAILABLE_NETWORK_LIST = std::ptr::null_mut();
        let code = WlanGetAvailableNetworkList(c.handle, iface, 0, None, &mut list);
        if code != 0 || list.is_null() {
            return Err(code);
        }
        let count = (*list).dwNumberOfItems as usize;
        let items = std::slice::from_raw_parts((*list).Network.as_ptr(), count).to_vec();
        WlanFreeMemory(list as *const core::ffi::c_void);
        Ok(items)
    }
}

pub fn networks() -> SvcResult<WifiList> {
    let c = Client::open()?;
    let iface = match c.iface {
        Some(g) => g,
        None => return Ok(WifiList { adapter: false, denied: false, networks: Vec::new() }),
    };
    // Ask for a fresh scan; its results show on the next call (the panel refreshes).
    unsafe {
        let _ = WlanScan(c.handle, &iface, None, None, None);
    }
    let raw = match raw_networks(&c, &iface) {
        Ok(r) => r,
        Err(ERROR_ACCESS_DENIED) => return Ok(WifiList { adapter: true, denied: true, networks: Vec::new() }),
        Err(code) => return Err(SvcError::internal(format!("WlanGetAvailableNetworkList failed ({code})"))),
    };
    let mut out: Vec<WifiNetwork> = Vec::new();
    let mut nameless = 0;
    for n in &raw {
        let ssid = ssid_text(&n.dot11Ssid);
        if ssid.is_empty() {
            nameless += 1;
            continue;
        }
        let item = WifiNetwork {
            ssid: ssid.clone(),
            signal: n.wlanSignalQuality.min(100),
            secured: n.bSecurityEnabled.as_bool(),
            connected: n.dwFlags & WLAN_AVAILABLE_NETWORK_CONNECTED != 0,
            known: n.dwFlags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE != 0,
        };
        // One row per network name: merge the profile and plain entries.
        match out.iter_mut().find(|x| x.ssid == ssid) {
            Some(x) => {
                x.signal = x.signal.max(item.signal);
                x.connected |= item.connected;
                x.known |= item.known;
                x.secured |= item.secured;
            }
            None => out.push(item),
        }
    }
    let denied = out.is_empty() && nameless > 0;
    out.sort_by(|a, b| b.connected.cmp(&a.connected).then(b.known.cmp(&a.known)).then(b.signal.cmp(&a.signal)));
    Ok(WifiList { adapter: true, denied, networks: out })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectArgs {
    pub ssid: String,
}

/// Connects with the saved profile for `ssid`. Not saved: `not_found` (the UI opens Windows' list).
pub fn connect(a: ConnectArgs) -> SvcResult<()> {
    let c = Client::open()?;
    let iface = c.iface.ok_or_else(|| SvcError::unsupported("No Wi-Fi adapter"))?;
    let raw = raw_networks(&c, &iface).map_err(|code| SvcError::internal(format!("network list failed ({code})")))?;
    let entry = raw
        .iter()
        .find(|n| n.dwFlags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE != 0 && ssid_text(&n.dot11Ssid) == a.ssid)
        .ok_or_else(|| SvcError::NotFound(format!("no saved profile for {}", a.ssid)))?;
    let profile: Vec<u16> = {
        let mut p: Vec<u16> = wide_text(&entry.strProfileName).encode_utf16().collect();
        p.push(0);
        p
    };
    let mut ssid = entry.dot11Ssid;
    let params = WLAN_CONNECTION_PARAMETERS {
        wlanConnectionMode: wlan_connection_mode_profile,
        strProfile: PCWSTR(profile.as_ptr()),
        pDot11Ssid: &mut ssid,
        pDesiredBssidList: std::ptr::null_mut(),
        dot11BssType: dot11_BSS_type_infrastructure,
        dwFlags: 0,
    };
    let code = unsafe { WlanConnect(c.handle, &iface, &params, None) };
    if code == 0 {
        Ok(())
    } else {
        Err(SvcError::internal(format!("WlanConnect failed ({code})")))
    }
}

pub fn disconnect() -> SvcResult<()> {
    let c = Client::open()?;
    let iface = c.iface.ok_or_else(|| SvcError::unsupported("No Wi-Fi adapter"))?;
    let code = unsafe { WlanDisconnect(c.handle, &iface, None) };
    if code == 0 {
        Ok(())
    } else {
        Err(SvcError::internal(format!("WlanDisconnect failed ({code})")))
    }
}
