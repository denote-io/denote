//! What a pairing QR code holds, and what redeeming it grants.

use std::net::IpAddr;

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use qrcodegen::{QrCode, QrCodeEcc};
use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use super::{is_local_address, tls::Fingerprint};
use crate::{
    error::{AppError, AppResult},
    sync::config::{BackendConfig, BackendSecrets},
};

const SCHEME: &str = "denote-pair:1?";
const MAX_CODE_BYTES: usize = 512;
const MAX_ADDRESSES: usize = 8;

/// The text of a pairing QR code, which is also what "Copy code" copies.
#[derive(Debug, PartialEq, Eq)]
pub struct PairingCode {
    pub addresses: Vec<IpAddr>,
    pub port: u16,
    pub fingerprint: Fingerprint,
    /// Single use and short-lived. Whoever holds it can join.
    pub secret: Zeroizing<String>,
}

fn invalid() -> AppError {
    AppError::InvalidData(
        "This is not a Denote pairing code. In Denote on your computer, open Sync and choose Show QR code."
            .into(),
    )
}

/// Parses a 32-byte fingerprint in URL-safe base64.
pub fn parse_fingerprint(value: &str) -> AppResult<Fingerprint> {
    URL_SAFE_NO_PAD
        .decode(value)
        .ok()
        .and_then(|bytes| bytes.try_into().ok())
        .ok_or_else(invalid)
}

pub fn format_fingerprint(fingerprint: &Fingerprint) -> String {
    URL_SAFE_NO_PAD.encode(fingerprint)
}

/// A random URL-safe secret of `N` bytes.
pub fn random_secret<const N: usize>() -> AppResult<Zeroizing<String>> {
    let mut bytes = Zeroizing::new([0u8; N]);
    getrandom::fill(bytes.as_mut_slice())
        .map_err(|error| AppError::Crypto(format!("Unable to create a pairing secret: {error}")))?;
    Ok(Zeroizing::new(URL_SAFE_NO_PAD.encode(bytes.as_slice())))
}

impl PairingCode {
    pub fn encode(&self) -> Zeroizing<String> {
        let addresses: Vec<String> = self.addresses.iter().map(ToString::to_string).collect();
        Zeroizing::new(format!(
            "{SCHEME}h={}&p={}&f={}&s={}",
            addresses.join(","),
            self.port,
            format_fingerprint(&self.fingerprint),
            self.secret.as_str(),
        ))
    }

    pub fn parse(text: &str) -> AppResult<Self> {
        let text = text.trim();
        if text.len() > MAX_CODE_BYTES {
            return Err(invalid());
        }
        let (mut addresses, mut port, mut fingerprint, mut secret) = (None, None, None, None);
        for field in text.strip_prefix(SCHEME).ok_or_else(invalid)?.split('&') {
            let (name, value) = field.split_once('=').ok_or_else(invalid)?;
            match name {
                "h" => {
                    let parsed: Result<Vec<IpAddr>, _> = value.split(',').map(str::parse).collect();
                    addresses = Some(parsed.map_err(|_| invalid())?);
                }
                "p" => port = Some(value.parse().map_err(|_| invalid())?),
                "f" => fingerprint = Some(parse_fingerprint(value)?),
                "s" => secret = Some(Zeroizing::new(value.to_string())),
                // Added by a newer version; the fields above still suffice.
                _ => {}
            }
        }
        let code = Self {
            addresses: addresses.ok_or_else(invalid)?,
            port: port.ok_or_else(invalid)?,
            fingerprint: fingerprint.ok_or_else(invalid)?,
            secret: secret.ok_or_else(invalid)?,
        };
        if code.port == 0 || code.secret.is_empty() || code.addresses.len() > MAX_ADDRESSES {
            return Err(invalid());
        }
        validate_addresses(&code.addresses)?;
        Ok(code)
    }
}

/// A code must never send a device to a server on the internet.
pub fn validate_addresses(addresses: &[IpAddr]) -> AppResult<()> {
    if addresses.iter().all(|address| is_local_address(*address)) {
        Ok(())
    } else {
        Err(invalid())
    }
}

/// A QR code as one SVG path of unit squares in a `size` by `size` box.
#[derive(Debug, PartialEq, Eq)]
pub struct QrImage {
    pub size: i32,
    pub path: String,
}

pub fn qr_image(text: &str) -> AppResult<QrImage> {
    let code = QrCode::encode_text(text, QrCodeEcc::Medium)
        .map_err(|error| AppError::State(format!("Unable to draw the QR code: {error}")))?;
    let size = code.size();
    let mut path = String::new();
    for y in 0..size {
        let mut x = 0;
        while x < size {
            let start = x;
            while x < size && code.get_module(x, y) {
                x += 1;
            }
            if x > start {
                let width = x - start;
                path.push_str(&format!("M{start} {y}h{width}v1h-{width}z"));
            }
            x += 1;
        }
    }
    Ok(QrImage { size, path })
}

/// How the paired device reaches the encrypted store.
#[derive(Deserialize, Serialize, Zeroize, ZeroizeOnDrop)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Access {
    /// Through the host, with a token only this device holds.
    Host { token: String },
    /// Directly, with the storage the host itself uses.
    Storage {
        #[zeroize(skip)]
        config: BackendConfig,
        secrets: BackendSecrets,
    },
}

/// Everything a device needs to join without typing anything. Sent once, only
/// over the connection pinned by the QR code.
#[derive(Deserialize, Serialize, Zeroize, ZeroizeOnDrop)]
#[serde(rename_all = "camelCase")]
pub struct Grant {
    pub repository_id: String,
    pub master_key: String,
    pub host_name: String,
    pub access: Access,
}
