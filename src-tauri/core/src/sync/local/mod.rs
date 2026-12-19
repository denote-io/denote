//! Sync between devices on the same network, without external storage.
//!
//! One computer keeps the encrypted store and serves it over TLS to the
//! devices paired with it. A QR code carries the certificate fingerprint and a
//! one-time secret, so neither side trusts the network. See `docs/sync.md`
//! ("Local sync and pairing").

pub mod client;
mod discovery;
pub mod pairing;
pub mod server;
mod tls;
mod wire;

use std::net::{IpAddr, Ipv4Addr, UdpSocket};

pub use tls::HostIdentity;

/// Preferred TCP port, and the UDP port that answers discovery. Fixed so a
/// firewall rule can name it.
pub const DEFAULT_PORT: u16 = 47653;
const MAX_ADDRESSES: usize = 6;

/// Addresses only a nearby device can own: private, loopback, link-local, and
/// the shared range overlay networks such as Tailscale use.
pub fn is_local_address(address: IpAddr) -> bool {
    match address {
        IpAddr::V4(address) => {
            let [first, second, ..] = address.octets();
            address.is_private()
                || address.is_loopback()
                || address.is_link_local()
                || (first == 100 && (64..128).contains(&second))
        }
        IpAddr::V6(address) => {
            address.is_loopback() || address.is_unique_local() || address.is_unicast_link_local()
        }
    }
}

/// The address the system would route other traffic through, found without
/// sending a packet.
fn primary_address() -> Option<IpAddr> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    socket.connect((Ipv4Addr::new(192, 0, 2, 1), 9)).ok()?;
    Some(socket.local_addr().ok()?.ip())
}

/// This computer's IPv4 addresses on local networks, most useful first.
pub fn local_addresses() -> std::io::Result<Vec<IpAddr>> {
    let mut addresses: Vec<IpAddr> = if_addrs::get_if_addrs()?
        .into_iter()
        .map(|interface| interface.ip())
        .filter(|address| match address {
            IpAddr::V4(v4) => {
                !v4.is_loopback() && !v4.is_link_local() && is_local_address(*address)
            }
            IpAddr::V6(_) => false,
        })
        .collect();
    let primary = primary_address();
    addresses.sort_by_key(|address| Some(*address) != primary);
    addresses.dedup();
    addresses.truncate(MAX_ADDRESSES);
    Ok(addresses)
}

#[cfg(test)]
mod tests;
