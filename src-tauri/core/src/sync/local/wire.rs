//! Messages between a paired device and its host. Each one is a 32-bit
//! big-endian length, a JSON header of that length, and the body the header
//! announces.

use std::{
    io::{self, ErrorKind, Read, Write},
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize, de::DeserializeOwned};
use zeroize::Zeroize;

pub const MAX_VALUE_BYTES: u64 = 300 * 1024 * 1024;
pub const MAX_LISTING_BYTES: u64 = 64 * 1024 * 1024;
const MAX_HEADER_BYTES: usize = 8 * 1024;
const CHUNK_BYTES: usize = 64 * 1024;
/// How often a blocked read or write checks whether it should stop.
pub const POLL: Duration = Duration::from_secs(1);

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PairRequest {
    pub secret: String,
    pub writer_id: String,
    pub device_name: String,
}

impl Drop for PairRequest {
    fn drop(&mut self) {
        self.secret.zeroize();
    }
}

#[derive(Deserialize, Serialize)]
#[serde(tag = "op", rename_all = "kebab-case")]
pub enum Request {
    /// Redeems the one-time secret of a QR code for a [`super::pairing::Grant`].
    Pair(PairRequest),
    /// Authenticates the connection. Every other request needs it first.
    Open {
        token: String,
    },
    /// Lets the host publish its own latest changes first.
    Refresh,
    Get {
        key: String,
    },
    List {
        prefix: String,
    },
    #[serde(rename_all = "camelCase")]
    Put {
        key: String,
        create_only: bool,
        size: u64,
    },
}

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(tag = "result", rename_all = "kebab-case")]
pub enum Reply {
    Done {
        size: u64,
    },
    Missing,
    AlreadyExists,
    /// `message` is written for the user of the paired device.
    Failed {
        message: String,
    },
}

/// When a transfer gives up.
pub struct Limits<'a> {
    pub idle: Duration,
    pub stopped: &'a dyn Fn() -> bool,
}

impl Limits<'_> {
    fn retry(&self, error: io::Error, since: Instant) -> io::Result<()> {
        match error.kind() {
            ErrorKind::Interrupted => Ok(()),
            ErrorKind::WouldBlock | ErrorKind::TimedOut => {
                if (self.stopped)() {
                    Err(io::Error::new(ErrorKind::ConnectionAborted, "stopped"))
                } else if since.elapsed() >= self.idle {
                    Err(ErrorKind::TimedOut.into())
                } else {
                    Ok(())
                }
            }
            _ => Err(error),
        }
    }
}

fn read_full(stream: &mut impl Read, buffer: &mut [u8], limits: &Limits) -> io::Result<()> {
    let mut filled = 0;
    let mut since = Instant::now();
    while filled < buffer.len() {
        match stream.read(&mut buffer[filled..]) {
            Ok(0) => return Err(ErrorKind::UnexpectedEof.into()),
            Ok(read) => {
                filled += read;
                since = Instant::now();
            }
            Err(error) => limits.retry(error, since)?,
        }
    }
    Ok(())
}

fn write_full(stream: &mut impl Write, mut bytes: &[u8], limits: &Limits) -> io::Result<()> {
    let mut since = Instant::now();
    while !bytes.is_empty() {
        match stream.write(&bytes[..bytes.len().min(CHUNK_BYTES)]) {
            Ok(0) => return Err(ErrorKind::WriteZero.into()),
            Ok(written) => {
                bytes = &bytes[written..];
                since = Instant::now();
            }
            Err(error) => limits.retry(error, since)?,
        }
    }
    loop {
        match stream.flush() {
            Ok(()) => return Ok(()),
            Err(error) => limits.retry(error, since)?,
        }
    }
}

pub fn send(
    stream: &mut impl Write,
    header: &impl Serialize,
    body: &[u8],
    limits: &Limits,
) -> io::Result<()> {
    let mut encoded = serde_json::to_vec(header)?;
    let length = u32::try_from(encoded.len())
        .ok()
        .filter(|length| *length as usize <= MAX_HEADER_BYTES)
        .ok_or_else(|| io::Error::new(ErrorKind::InvalidInput, "header too large"))?;
    let mut message = length.to_be_bytes().to_vec();
    message.extend_from_slice(&encoded);
    encoded.zeroize();
    let sent = write_full(stream, &message, limits);
    message.zeroize();
    sent?;
    if body.is_empty() {
        return Ok(());
    }
    write_full(stream, body, limits)
}

pub fn receive<T: DeserializeOwned>(stream: &mut impl Read, limits: &Limits) -> io::Result<T> {
    let mut length = [0; 4];
    read_full(stream, &mut length, limits)?;
    let length = u32::from_be_bytes(length) as usize;
    if length == 0 || length > MAX_HEADER_BYTES {
        return Err(io::Error::new(ErrorKind::InvalidData, "invalid header"));
    }
    let mut header = vec![0; length];
    read_full(stream, &mut header, limits)?;
    let parsed = serde_json::from_slice(&header);
    header.zeroize();
    Ok(parsed?)
}

pub fn receive_body(
    stream: &mut impl Read,
    size: u64,
    maximum: u64,
    limits: &Limits,
) -> io::Result<Vec<u8>> {
    if size > maximum {
        return Err(io::Error::new(ErrorKind::InvalidData, "body too large"));
    }
    let size = usize::try_from(size).map_err(|_| io::Error::from(ErrorKind::InvalidData))?;
    // Grows with what actually arrives, not with what the peer announces.
    let mut body = Vec::with_capacity(size.min(CHUNK_BYTES));
    while body.len() < size {
        let start = body.len();
        body.resize(size.min(start + CHUNK_BYTES), 0);
        read_full(stream, &mut body[start..], limits)?;
    }
    Ok(body)
}
