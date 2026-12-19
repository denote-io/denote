//! The paired device's side: pairing, and the host's store as a [`Backend`].

use std::{
    fs,
    io::{self, ErrorKind},
    net::{IpAddr, SocketAddr, TcpStream},
    path::PathBuf,
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::Duration,
};

use rustls::{ClientConfig, ClientConnection, StreamOwned, pki_types::ServerName};
use zeroize::Zeroizing;

use super::{
    discovery,
    pairing::{Grant, PairingCode, parse_fingerprint, validate_addresses},
    tls::{self, Fingerprint},
    wire::{self, Limits, MAX_LISTING_BYTES, MAX_VALUE_BYTES, PairRequest, Reply, Request},
};
use crate::{
    error::{AppError, AppResult},
    sync::{
        backend::{Backend, PutMode, PutOutcome, validate_key, validate_prefix},
        config::BackendContext,
        scan,
    },
};

type Stream = StreamOwned<ClientConnection, TcpStream>;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(4);
const REPLY_LIMIT: Duration = Duration::from_secs(45);
const MAX_GRANT_BYTES: u64 = 64 * 1024;
/// Remembers where the host last answered, so a new address is found once.
const ADDRESS_FILE: &str = "address";

fn unreachable(host: &str, permission: bool) -> AppError {
    AppError::State(if permission {
        "Denote may not use your local network. Allow it in this device's settings, then try again."
            .into()
    } else {
        format!(
            "{host} is not reachable. Sync continues when Denote is open there and both devices are on the same network."
        )
    })
}

/// Connects and checks the certificate, so a stranger at the same address is
/// told nothing.
fn connect_one(
    address: SocketAddr,
    config: Arc<ClientConfig>,
    stopped: &dyn Fn() -> bool,
) -> io::Result<Stream> {
    let mut tcp = TcpStream::connect_timeout(&address, CONNECT_TIMEOUT)?;
    tcp.set_nodelay(true)?;
    tcp.set_read_timeout(Some(CONNECT_TIMEOUT))?;
    tcp.set_write_timeout(Some(CONNECT_TIMEOUT))?;
    let name = ServerName::try_from(tls::SERVER_NAME).map_err(io::Error::other)?;
    let mut connection = ClientConnection::new(config, name).map_err(io::Error::other)?;
    while connection.is_handshaking() {
        if stopped() {
            return Err(ErrorKind::ConnectionAborted.into());
        }
        connection.complete_io(&mut tcp)?;
    }
    tcp.set_read_timeout(Some(wire::POLL))?;
    tcp.set_write_timeout(Some(wire::POLL))?;
    Ok(StreamOwned::new(connection, tcp))
}

/// Tries every address at once and keeps the first real host.
fn race(
    addresses: &[SocketAddr],
    config: &Arc<ClientConfig>,
    cancel: &Arc<AtomicBool>,
    denied: &mut bool,
) -> Option<(SocketAddr, Stream)> {
    let (sender, receiver) = mpsc::channel();
    for address in addresses.iter().copied() {
        let (sender, config, cancel) = (sender.clone(), config.clone(), cancel.clone());
        thread::spawn(move || {
            let stream = connect_one(address, config, &|| cancel.load(Ordering::SeqCst));
            let _ = sender.send((address, stream));
        });
    }
    drop(sender);
    for (address, result) in receiver {
        match result {
            Ok(stream) => return Some((address, stream)),
            Err(error) => *denied |= error.kind() == ErrorKind::PermissionDenied,
        }
    }
    None
}

fn connect(
    host: &str,
    addresses: &[SocketAddr],
    fingerprint: Fingerprint,
    cancel: &Arc<AtomicBool>,
) -> AppResult<(SocketAddr, Stream)> {
    let config = tls::client_config(fingerprint)?;
    let mut denied = false;
    if let Some(found) = race(addresses, &config, cancel, &mut denied) {
        return Ok(found);
    }
    if cancel.load(Ordering::SeqCst) {
        return Err(scan::cancelled());
    }
    let moved = discovery::find(&fingerprint).unwrap_or_default();
    race(&moved, &config, cancel, &mut denied).ok_or_else(|| unreachable(host, denied))
}

fn sockets(addresses: &[IpAddr], port: u16) -> Vec<SocketAddr> {
    addresses
        .iter()
        .map(|address| SocketAddr::new(*address, port))
        .collect()
}

/// Redeems a QR code. `writer_id` is the identity this device will sync under,
/// so the host can list and remove it from the start.
pub fn pair(
    code: &PairingCode,
    writer_id: &str,
    device_name: &str,
    cancel: &Arc<AtomicBool>,
) -> AppResult<Grant> {
    let host = "Your computer";
    let (_, mut stream) = connect(
        host,
        &sockets(&code.addresses, code.port),
        code.fingerprint,
        cancel,
    )?;
    let stopped = || cancel.load(Ordering::SeqCst);
    let limits = Limits {
        idle: REPLY_LIMIT,
        stopped: &stopped,
    };
    let request = Request::Pair(PairRequest {
        secret: code.secret.to_string(),
        writer_id: writer_id.to_string(),
        device_name: device_name.to_string(),
    });
    let mut exchange = || -> io::Result<(Reply, Zeroizing<Vec<u8>>)> {
        wire::send(&mut stream, &request, &[], &limits)?;
        let reply = wire::receive(&mut stream, &limits)?;
        let body = match reply {
            Reply::Done { size } => {
                wire::receive_body(&mut stream, size, MAX_GRANT_BYTES, &limits)?
            }
            _ => Vec::new(),
        };
        Ok((reply, Zeroizing::new(body)))
    };
    match exchange().map_err(|_| unreachable(host, false))? {
        (Reply::Done { .. }, body) => serde_json::from_slice(&body).map_err(|_| {
            AppError::InvalidData(
                "Your computer uses a newer pairing format. Update Denote on this device.".into(),
            )
        }),
        (Reply::Failed { message }, _) => Err(AppError::State(message)),
        _ => Err(AppError::InvalidData(
            "Your computer sent an unexpected answer. Update Denote on both devices.".into(),
        )),
    }
}

/// The store a paired computer serves.
pub struct PairedDeviceBackend {
    host: String,
    addresses: Vec<SocketAddr>,
    fingerprint: Fingerprint,
    token: Zeroizing<String>,
    address_file: PathBuf,
    cancel: Arc<AtomicBool>,
    stream: Mutex<Option<Stream>>,
}

impl PairedDeviceBackend {
    pub fn new(
        host: &str,
        addresses: &[IpAddr],
        port: u16,
        fingerprint: &str,
        token: &str,
        context: &BackendContext,
    ) -> AppResult<Self> {
        validate_addresses(addresses)?;
        let address_file = context
            .sync_dir
            .join("backends/paired-device")
            .join(ADDRESS_FILE);
        let mut addresses = sockets(addresses, port);
        if let Some(last) = fs::read_to_string(&address_file)
            .ok()
            .and_then(|address| address.trim().parse::<SocketAddr>().ok())
            && !addresses.contains(&last)
        {
            addresses.insert(0, last);
        }
        Ok(Self {
            host: host.to_string(),
            addresses,
            fingerprint: parse_fingerprint(fingerprint)?,
            token: Zeroizing::new(token.to_string()),
            address_file,
            cancel: context.cancel.clone(),
            stream: Mutex::new(None),
        })
    }

    fn remember(&self, address: SocketAddr) {
        if self.addresses.contains(&address) {
            return;
        }
        let saved = self
            .address_file
            .parent()
            .map_or(Ok(()), fs::create_dir_all)
            .and_then(|()| fs::write(&self.address_file, address.to_string()));
        if let Err(error) = saved {
            eprintln!("Unable to remember the computer's new address: {error}");
        }
    }

    fn open(&self) -> AppResult<Stream> {
        let (address, mut stream) =
            connect(&self.host, &self.addresses, self.fingerprint, &self.cancel)?;
        let request = Request::Open {
            token: self.token.to_string(),
        };
        match self.transfer(&mut stream, &request, &[], 0) {
            Ok((Reply::Done { .. }, _)) => {
                self.remember(address);
                Ok(stream)
            }
            Ok((Reply::Failed { message }, _)) => Err(AppError::State(message)),
            _ => Err(unreachable(&self.host, false)),
        }
    }

    fn transfer(
        &self,
        stream: &mut Stream,
        request: &Request,
        body: &[u8],
        maximum: u64,
    ) -> io::Result<(Reply, Vec<u8>)> {
        let stopped = || self.cancel.load(Ordering::SeqCst);
        let limits = Limits {
            idle: REPLY_LIMIT,
            stopped: &stopped,
        };
        wire::send(stream, request, body, &limits)?;
        let reply = wire::receive(stream, &limits)?;
        let body = match reply {
            Reply::Done { size } => wire::receive_body(stream, size, maximum, &limits)?,
            _ => Vec::new(),
        };
        Ok((reply, body))
    }

    /// Sends one request. A connection the host closed while this device was
    /// busy is reopened once; every request is safe to repeat.
    fn request(&self, request: &Request, body: &[u8], maximum: u64) -> AppResult<(Reply, Vec<u8>)> {
        let mut slot = self.stream.lock().unwrap_or_else(PoisonError::into_inner);
        let mut reused = slot.is_some();
        loop {
            if self.cancel.load(Ordering::SeqCst) {
                return Err(scan::cancelled());
            }
            let mut stream = match slot.take() {
                Some(stream) => stream,
                None => self.open()?,
            };
            match self.transfer(&mut stream, request, body, maximum) {
                Ok((Reply::Failed { message }, _)) => {
                    *slot = Some(stream);
                    return Err(AppError::State(message));
                }
                Ok(answer) => {
                    *slot = Some(stream);
                    return Ok(answer);
                }
                Err(_) if self.cancel.load(Ordering::SeqCst) => return Err(scan::cancelled()),
                Err(_) if reused => reused = false,
                Err(_) => return Err(unreachable(&self.host, false)),
            }
        }
    }
}

fn unexpected() -> AppError {
    AppError::InvalidData("The paired computer sent an unexpected answer.".into())
}

impl Backend for PairedDeviceBackend {
    fn get(&self, key: &str) -> AppResult<Option<Vec<u8>>> {
        validate_key(key)?;
        let request = Request::Get { key: key.into() };
        match self.request(&request, &[], MAX_VALUE_BYTES)? {
            (Reply::Done { .. }, body) => Ok(Some(body)),
            (Reply::Missing, _) => Ok(None),
            _ => Err(unexpected()),
        }
    }

    fn put(&self, key: &str, bytes: &[u8], mode: PutMode) -> AppResult<PutOutcome> {
        validate_key(key)?;
        let request = Request::Put {
            key: key.into(),
            create_only: mode == PutMode::CreateOnly,
            size: bytes.len() as u64,
        };
        match self.request(&request, bytes, 0)? {
            (Reply::Done { .. }, _) => Ok(PutOutcome::Written),
            (Reply::AlreadyExists, _) => Ok(PutOutcome::AlreadyExists),
            _ => Err(unexpected()),
        }
    }

    fn list(&self, prefix: &str) -> AppResult<Vec<String>> {
        validate_prefix(prefix)?;
        let request = Request::List {
            prefix: prefix.into(),
        };
        let (Reply::Done { .. }, body) = self.request(&request, &[], MAX_LISTING_BYTES)? else {
            return Err(unexpected());
        };
        let text = String::from_utf8(body).map_err(|_| unexpected())?;
        text.lines()
            .map(|key| {
                validate_key(key)?;
                Ok(key.to_string())
            })
            .collect()
    }

    fn delete(&self, _key: &str) -> AppResult<()> {
        Err(AppError::State(
            "A paired device cannot delete sync data on its computer.".into(),
        ))
    }

    fn refresh(&self) -> AppResult<()> {
        self.request(&Request::Refresh, &[], 0).map(|_| ())
    }
}
