//! The host side: one listener thread, and one thread per connected device.

use std::{
    io::{self, ErrorKind},
    net::{Ipv4Addr, TcpListener, TcpStream},
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

use rustls::{ServerConfig, ServerConnection, StreamOwned};

pub use super::wire::PairRequest;
use super::{
    DEFAULT_PORT, HostIdentity,
    discovery::Responder,
    is_local_address,
    wire::{self, Limits, MAX_VALUE_BYTES, Reply, Request},
};
use crate::{
    error::{AppError, AppResult},
    sync::backend::{Backend, PutMode, PutOutcome},
};

const ACCEPT_INTERVAL: Duration = Duration::from_millis(200);
const SERVING_CHECK: Duration = Duration::from_secs(2);
const MAX_CONNECTIONS: usize = 8;
/// A device that has not authenticated yet gets little patience.
const GREETING_LIMIT: Duration = Duration::from_secs(10);
/// A paired device may scan its own vaults between two requests.
const IDLE_LIMIT: Duration = Duration::from_secs(120);

/// What the server asks of the sync service. Errors reach the paired device.
pub trait LocalHost: Send + Sync + 'static {
    /// Whether devices may connect at all right now.
    fn serving(&self) -> AppResult<()>;
    /// Redeems a QR code and returns the encoded grant.
    fn pair(&self, request: &PairRequest) -> AppResult<zeroize::Zeroizing<Vec<u8>>>;
    /// Checked for every request, so removing a device cuts it off at once.
    fn authenticate(&self, token: &str) -> AppResult<()>;
    fn storage(&self) -> AppResult<Box<dyn Backend>>;
    /// Publishes the host's own changes, waiting a bounded time.
    fn refresh(&self);
    fn authorize_put(&self, token: &str, key: &str, mode: PutMode) -> AppResult<()>;
    fn stored(&self, key: &str);
}

pub struct LocalServer {
    port: u16,
    running: Arc<AtomicBool>,
}

/// Binds the first free port: the one paired devices know, then the default.
fn bind(preferred: Option<u16>) -> io::Result<TcpListener> {
    let mut last = None;
    for port in preferred.into_iter().chain([DEFAULT_PORT, 0]) {
        match TcpListener::bind((Ipv4Addr::UNSPECIFIED, port)) {
            Ok(listener) => return Ok(listener),
            Err(error) => last = Some(error),
        }
    }
    Err(last.unwrap_or_else(|| ErrorKind::AddrNotAvailable.into()))
}

impl LocalServer {
    /// Serves until `host` says it no longer does.
    pub fn start(
        identity: &HostIdentity,
        preferred_port: Option<u16>,
        host: Arc<dyn LocalHost>,
    ) -> AppResult<Self> {
        let config = identity.server_config()?;
        let failed = |error: io::Error| {
            AppError::State(format!("Unable to listen for paired devices: {error}"))
        };
        let listener = bind(preferred_port).map_err(failed)?;
        listener.set_nonblocking(true).map_err(failed)?;
        let port = listener.local_addr().map_err(failed)?.port();
        let responder = Responder::bind(&identity.fingerprint(), port)
            .inspect_err(|error| {
                eprintln!("Paired devices cannot search for this computer: {error}");
            })
            .ok();
        let running = Arc::new(AtomicBool::new(true));
        let flag = running.clone();
        thread::Builder::new()
            .name("denote-sync-local".into())
            .spawn(move || {
                accept(&listener, responder.as_ref(), &config, &host);
                drop((listener, responder));
                flag.store(false, Ordering::SeqCst);
            })
            .map_err(failed)?;
        Ok(Self { port, running })
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::SeqCst)
    }
}

struct Slot(Arc<AtomicUsize>);

impl Drop for Slot {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

fn accept(
    listener: &TcpListener,
    responder: Option<&Responder>,
    config: &Arc<ServerConfig>,
    host: &Arc<dyn LocalHost>,
) {
    let connections = Arc::new(AtomicUsize::new(0));
    let mut checked = Instant::now();
    loop {
        if checked.elapsed() >= SERVING_CHECK {
            if host.serving().is_err() {
                return;
            }
            checked = Instant::now();
        }
        if let Some(responder) = responder {
            responder.poll();
        }
        let (stream, from) = match listener.accept() {
            Ok(accepted) => accepted,
            Err(error) => {
                if error.kind() != ErrorKind::WouldBlock {
                    eprintln!("Unable to accept a paired device: {error}");
                }
                thread::sleep(ACCEPT_INTERVAL);
                continue;
            }
        };
        if !is_local_address(from.ip()) || connections.load(Ordering::SeqCst) >= MAX_CONNECTIONS {
            continue;
        }
        connections.fetch_add(1, Ordering::SeqCst);
        let slot = Slot(connections.clone());
        let (config, host) = (config.clone(), host.clone());
        let spawned = thread::Builder::new()
            .name("denote-sync-peer".into())
            .spawn(move || {
                let _slot = slot;
                if let Err(error) = serve(stream, config, host.as_ref())
                    && !matches!(
                        error.kind(),
                        ErrorKind::UnexpectedEof
                            | ErrorKind::ConnectionReset
                            | ErrorKind::ConnectionAborted
                            | ErrorKind::TimedOut
                    )
                {
                    eprintln!("A paired device was disconnected: {error}");
                }
            });
        if let Err(error) = spawned {
            eprintln!("Unable to serve a paired device: {error}");
        }
    }
}

/// The message a paired device shows. Details that could describe this
/// computer's files stay in the local log.
fn failure(error: &AppError) -> Reply {
    let message = match error {
        AppError::AppLocked => {
            "Denote is locked on your computer. Unlock it there to sync.".to_string()
        }
        AppError::State(message)
        | AppError::NotFound(message)
        | AppError::InvalidData(message)
        | AppError::Authentication(message) => message.clone(),
        error => {
            eprintln!("Unable to answer a paired device: {error}");
            "Your computer could not complete the request. Check Sync there.".to_string()
        }
    };
    Reply::Failed { message }
}

fn serve(tcp: TcpStream, config: Arc<ServerConfig>, host: &dyn LocalHost) -> io::Result<()> {
    tcp.set_nonblocking(false)?;
    tcp.set_nodelay(true)?;
    tcp.set_read_timeout(Some(wire::POLL))?;
    tcp.set_write_timeout(Some(wire::POLL))?;
    let connection = ServerConnection::new(config).map_err(io::Error::other)?;
    let mut stream = StreamOwned::new(connection, tcp);
    let stopped = || host.serving().is_err();
    let greeting = Limits {
        idle: GREETING_LIMIT,
        stopped: &stopped,
    };
    let token = match wire::receive(&mut stream, &greeting)? {
        Request::Pair(request) => {
            let outcome = host.serving().and_then(|()| host.pair(&request));
            return match outcome {
                Ok(grant) => {
                    let size = grant.len() as u64;
                    wire::send(&mut stream, &Reply::Done { size }, &grant, &greeting)
                }
                Err(error) => wire::send(&mut stream, &failure(&error), &[], &greeting),
            };
        }
        Request::Open { token } => zeroize::Zeroizing::new(token),
        _ => return Err(ErrorKind::InvalidData.into()),
    };
    if let Err(error) = host.serving().and_then(|()| host.authenticate(&token)) {
        return wire::send(&mut stream, &failure(&error), &[], &greeting);
    }
    let storage = match host.storage() {
        Ok(storage) => storage,
        Err(error) => return wire::send(&mut stream, &failure(&error), &[], &greeting),
    };
    wire::send(&mut stream, &Reply::Done { size: 0 }, &[], &greeting)?;
    let limits = Limits {
        idle: IDLE_LIMIT,
        stopped: &stopped,
    };
    loop {
        let request: Request = wire::receive(&mut stream, &limits)?;
        let body = match &request {
            Request::Put { size, .. } => {
                wire::receive_body(&mut stream, *size, MAX_VALUE_BYTES, &limits)?
            }
            _ => Vec::new(),
        };
        let allowed = host.serving().and_then(|()| host.authenticate(&token));
        let outcome = allowed.and_then(|()| answer(request, &body, &token, storage.as_ref(), host));
        let (reply, body) = outcome.unwrap_or_else(|error| (failure(&error), Vec::new()));
        wire::send(&mut stream, &reply, &body, &limits)?;
    }
}

fn done(body: Vec<u8>) -> (Reply, Vec<u8>) {
    let size = body.len() as u64;
    (Reply::Done { size }, body)
}

fn answer(
    request: Request,
    body: &[u8],
    token: &str,
    storage: &dyn Backend,
    host: &dyn LocalHost,
) -> AppResult<(Reply, Vec<u8>)> {
    match request {
        Request::Refresh => {
            host.refresh();
            Ok(done(Vec::new()))
        }
        Request::Get { key } => Ok(storage
            .get(&key)?
            .map_or((Reply::Missing, Vec::new()), done)),
        Request::List { prefix } => Ok(done(storage.list(&prefix)?.join("\n").into_bytes())),
        Request::Put {
            key, create_only, ..
        } => {
            let mode = if create_only {
                PutMode::CreateOnly
            } else {
                PutMode::Overwrite
            };
            host.authorize_put(token, &key, mode)?;
            match storage.put(&key, body, mode)? {
                PutOutcome::AlreadyExists => Ok((Reply::AlreadyExists, Vec::new())),
                PutOutcome::Written => {
                    host.stored(&key);
                    Ok(done(Vec::new()))
                }
            }
        }
        Request::Pair(_) | Request::Open { .. } => Err(AppError::InvalidData(
            "This device is already connected.".into(),
        )),
    }
}
