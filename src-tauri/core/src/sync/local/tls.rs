//! The host's self-signed certificate and the client that accepts only it.

use std::sync::Arc;

use base64::{Engine, engine::general_purpose::STANDARD};
use rustls::{
    CertificateError, ClientConfig, DigitallySignedStruct, Error, ServerConfig, SignatureScheme,
    client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier},
    crypto::{CryptoProvider, aws_lc_rs},
    pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer, ServerName, UnixTime},
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::error::{AppError, AppResult};

pub(super) const SERVER_NAME: &str = "denote.local";

/// SHA-256 of the host's certificate. The QR code carries it.
pub type Fingerprint = [u8; 32];

#[derive(Deserialize, Serialize, Zeroize, ZeroizeOnDrop)]
struct StoredIdentity {
    certificate: String,
    key: String,
}

/// The certificate and private key paired devices recognize this host by.
pub struct HostIdentity {
    certificate: Vec<u8>,
    key: Zeroizing<Vec<u8>>,
}

fn unusable(error: impl std::fmt::Display) -> AppError {
    AppError::Crypto(format!("Unable to prepare local sync encryption: {error}"))
}

fn provider() -> Arc<CryptoProvider> {
    Arc::new(aws_lc_rs::default_provider())
}

impl HostIdentity {
    pub fn generate() -> AppResult<Self> {
        let key = rcgen::KeyPair::generate().map_err(unusable)?;
        let certificate = rcgen::CertificateParams::new(vec![SERVER_NAME.to_string()])
            .and_then(|params| params.self_signed(&key))
            .map_err(unusable)?;
        Ok(Self {
            certificate: certificate.der().to_vec(),
            key: Zeroizing::new(key.serialize_der()),
        })
    }

    /// For the operating-system credential store only.
    pub fn to_secret(&self) -> AppResult<Zeroizing<String>> {
        let stored = StoredIdentity {
            certificate: STANDARD.encode(&self.certificate),
            key: STANDARD.encode(self.key.as_slice()),
        };
        serde_json::to_string(&stored)
            .map(Zeroizing::new)
            .map_err(unusable)
    }

    pub fn from_secret(secret: &str) -> AppResult<Self> {
        let stored: StoredIdentity = serde_json::from_str(secret).map_err(unusable)?;
        Ok(Self {
            certificate: STANDARD.decode(&stored.certificate).map_err(unusable)?,
            key: Zeroizing::new(STANDARD.decode(&stored.key).map_err(unusable)?),
        })
    }

    pub fn fingerprint(&self) -> Fingerprint {
        Sha256::digest(&self.certificate).into()
    }

    pub(super) fn server_config(&self) -> AppResult<Arc<ServerConfig>> {
        let key = PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(self.key.to_vec()));
        ServerConfig::builder_with_provider(provider())
            .with_protocol_versions(&[&rustls::version::TLS13])
            .map_err(unusable)?
            .with_no_client_auth()
            .with_single_cert(vec![CertificateDer::from(self.certificate.clone())], key)
            .map(Arc::new)
            .map_err(unusable)
    }
}

/// Accepts exactly one certificate, whatever its name, issuer, or dates.
#[derive(Debug)]
struct PinnedCertificate {
    fingerprint: Fingerprint,
    provider: Arc<CryptoProvider>,
}

impl ServerCertVerifier for PinnedCertificate {
    fn verify_server_cert(
        &self,
        end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, Error> {
        let presented: Fingerprint = Sha256::digest(end_entity.as_ref()).into();
        if bool::from(presented.ct_eq(&self.fingerprint)) {
            Ok(ServerCertVerified::assertion())
        } else {
            Err(Error::InvalidCertificate(
                CertificateError::ApplicationVerificationFailure,
            ))
        }
    }

    fn verify_tls12_signature(
        &self,
        _message: &[u8],
        _certificate: &CertificateDer<'_>,
        _signature: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, Error> {
        Err(Error::General("Local sync requires TLS 1.3".into()))
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        certificate: &CertificateDer<'_>,
        signature: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, Error> {
        rustls::crypto::verify_tls13_signature(
            message,
            certificate,
            signature,
            &self.provider.signature_verification_algorithms,
        )
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.provider
            .signature_verification_algorithms
            .supported_schemes()
    }
}

pub(super) fn client_config(fingerprint: Fingerprint) -> AppResult<Arc<ClientConfig>> {
    let provider = provider();
    Ok(Arc::new(
        ClientConfig::builder_with_provider(provider.clone())
            .with_protocol_versions(&[&rustls::version::TLS13])
            .map_err(unusable)?
            .dangerous()
            .with_custom_certificate_verifier(Arc::new(PinnedCertificate {
                fingerprint,
                provider,
            }))
            .with_no_client_auth(),
    ))
}
