//! Finds a paired host whose address changed. A device broadcasts part of the
//! certificate fingerprint it knows; the host with that certificate answers
//! with its port. Answers are only hints: TLS decides whether the host is real.

use std::{
    collections::BTreeSet,
    io,
    net::{IpAddr, Ipv4Addr, SocketAddr, UdpSocket},
    time::{Duration, Instant},
};

use super::{DEFAULT_PORT, is_local_address, tls::Fingerprint};

const QUERY: &str = "denote-sync-find/1 ";
const ANSWER: &str = "denote-sync-here/1 ";
const WAIT: Duration = Duration::from_millis(1500);
const MAX_PACKET: usize = 128;

fn short(fingerprint: &Fingerprint) -> String {
    hex::encode(&fingerprint[..8])
}

/// Answers discovery for one host. Dropping it frees the port.
pub struct Responder {
    socket: UdpSocket,
    query: String,
    answer: String,
}

impl Responder {
    pub fn bind(fingerprint: &Fingerprint, port: u16) -> io::Result<Self> {
        let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, DEFAULT_PORT))?;
        socket.set_nonblocking(true)?;
        let name = short(fingerprint);
        Ok(Self {
            socket,
            query: format!("{QUERY}{name}"),
            answer: format!("{ANSWER}{name} {port}"),
        })
    }

    /// Answers every waiting query without blocking.
    pub fn poll(&self) {
        let mut packet = [0; MAX_PACKET];
        while let Ok((length, from)) = self.socket.recv_from(&mut packet) {
            if is_local_address(from.ip()) && &packet[..length] == self.query.as_bytes() {
                // A lost answer only means the device asks again.
                let _ = self.socket.send_to(self.answer.as_bytes(), from);
            }
        }
    }
}

fn broadcast_targets() -> BTreeSet<Ipv4Addr> {
    let mut targets = BTreeSet::from([Ipv4Addr::BROADCAST]);
    for interface in if_addrs::get_if_addrs().unwrap_or_default() {
        if let if_addrs::IfAddr::V4(address) = interface.addr
            && let Some(broadcast) = address.broadcast
        {
            targets.insert(broadcast);
        }
    }
    targets
}

/// Asks the local network where the host with `fingerprint` is now.
pub fn find(fingerprint: &Fingerprint) -> io::Result<Vec<SocketAddr>> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0))?;
    socket.set_broadcast(true)?;
    let name = short(fingerprint);
    let query = format!("{QUERY}{name}");
    let expected = format!("{ANSWER}{name} ");
    for target in broadcast_targets() {
        // Interfaces without broadcast refuse; the others may still answer.
        let _ = socket.send_to(query.as_bytes(), (target, DEFAULT_PORT));
    }
    let started = Instant::now();
    let mut found = BTreeSet::new();
    let mut packet = [0; MAX_PACKET];
    while let Some(left) = WAIT
        .checked_sub(started.elapsed())
        .filter(|left| !left.is_zero())
    {
        socket.set_read_timeout(Some(left))?;
        let Ok((length, from)) = socket.recv_from(&mut packet) else {
            break;
        };
        let port = std::str::from_utf8(&packet[..length])
            .ok()
            .and_then(|answer| answer.strip_prefix(&expected))
            .and_then(|port| port.parse::<u16>().ok());
        if let Some(port) = port
            && is_local_address(IpAddr::from(from.ip()))
        {
            found.insert(SocketAddr::new(from.ip(), port));
            break;
        }
    }
    Ok(found.into_iter().collect())
}
