use std::{
    net::{Ipv4Addr, SocketAddr},
    sync::{Arc, atomic::AtomicBool},
};

use zeroize::Zeroizing;

use super::{
    client,
    pairing::{PairingCode, qr_image},
    server::{LocalHost, LocalServer, PairRequest},
    *,
};
use crate::{
    error::{AppError, AppResult},
    sync::backend::{Backend, PutMode},
};

fn code(addresses: Vec<IpAddr>) -> PairingCode {
    PairingCode {
        addresses,
        port: 47653,
        fingerprint: [7; 32],
        secret: Zeroizing::new("synthetic-secret".into()),
    }
}

#[test]
fn pairing_codes_round_trip_and_ignore_newer_fields() {
    let original = code(vec![
        "192.168.1.20".parse().unwrap(),
        "10.0.0.4".parse().unwrap(),
    ]);
    let text = original.encode();
    assert_eq!(PairingCode::parse(&text).unwrap(), original);
    assert_eq!(
        PairingCode::parse(&format!(" {}&z=later\n", text.as_str())).unwrap(),
        original
    );
}

#[test]
fn pairing_codes_reject_other_text_and_internet_addresses() {
    let good = code(vec!["192.168.1.20".parse().unwrap()]).encode();
    for bad in [
        String::new(),
        "https://example.invalid/".into(),
        good.replace("denote-pair:1?", "denote-pair:9?"),
        good.replace("p=47653", "p=0"),
        good.replace("p=47653&", ""),
        good.replace("f=", "f=x"),
        good.replace("s=synthetic-secret", "s="),
        good.replace("192.168.1.20", "198.51.100.7"),
        good.replace("192.168.1.20", "host.example.invalid"),
        format!("{}{}", good.as_str(), "x".repeat(600)),
    ] {
        assert!(PairingCode::parse(&bad).is_err(), "{bad}");
    }
}

#[test]
fn qr_images_draw_the_finder_patterns() {
    let image = qr_image(&code(vec!["192.168.1.20".parse().unwrap()]).encode()).unwrap();
    assert!(image.size >= 21);
    // The top row starts with the seven dark modules of a finder pattern.
    assert!(image.path.starts_with("M0 0h7v1h-7z"), "{}", image.path);
}

#[test]
fn only_nearby_addresses_are_local() {
    for address in [
        "10.1.2.3",
        "172.16.0.1",
        "192.168.0.9",
        "100.100.1.1",
        "127.0.0.1",
        "fd00::1",
    ] {
        assert!(is_local_address(address.parse().unwrap()), "{address}");
    }
    for address in ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2001:db8::1"] {
        assert!(!is_local_address(address.parse().unwrap()), "{address}");
    }
}

struct RefusingHost;

impl LocalHost for RefusingHost {
    fn serving(&self) -> AppResult<()> {
        Ok(())
    }
    fn pair(&self, _request: &PairRequest) -> AppResult<Zeroizing<Vec<u8>>> {
        Err(AppError::State("Synthetic refusal".into()))
    }
    fn authenticate(&self, _token: &str) -> AppResult<()> {
        Err(AppError::State("Synthetic refusal".into()))
    }
    fn storage(&self) -> AppResult<Box<dyn Backend>> {
        unreachable!("no device authenticates")
    }
    fn refresh(&self) {}
    fn authorize_put(&self, _token: &str, _key: &str, _mode: PutMode) -> AppResult<()> {
        unreachable!("no device authenticates")
    }
    fn stored(&self, _key: &str) {}
}

#[test]
fn a_device_talks_only_to_the_certificate_in_its_code() {
    let identity = HostIdentity::generate().unwrap();
    let restored = HostIdentity::from_secret(&identity.to_secret().unwrap()).unwrap();
    assert_eq!(identity.fingerprint(), restored.fingerprint());
    let server = LocalServer::start(&restored, Some(0), Arc::new(RefusingHost)).unwrap();
    let cancel = Arc::new(AtomicBool::new(false));
    let mut code = PairingCode {
        addresses: vec![Ipv4Addr::LOCALHOST.into()],
        port: server.port(),
        fingerprint: identity.fingerprint(),
        secret: Zeroizing::new("synthetic-secret".into()),
    };
    let writer = "a".repeat(32);
    // The right certificate reaches the host, whose refusal is shown as is.
    let error = client::pair(&code, &writer, "Phone", &cancel)
        .err()
        .unwrap();
    assert!(error.to_string().contains("Synthetic refusal"), "{error}");
    // Any other certificate is a stranger, so the secret is never sent.
    code.fingerprint = HostIdentity::generate().unwrap().fingerprint();
    let error = client::pair(&code, &writer, "Phone", &cancel)
        .err()
        .unwrap();
    assert!(error.to_string().contains("not reachable"), "{error}");
}

#[test]
fn discovery_answers_only_for_the_known_certificate() {
    // Another process may hold the shared discovery port on this machine.
    let Ok(responder) = discovery::Responder::bind(&[3; 32], 50123) else {
        eprintln!("skipped: the discovery port is taken");
        return;
    };
    let socket = UdpSocket::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    socket
        .set_read_timeout(Some(std::time::Duration::from_millis(300)))
        .unwrap();
    let target = SocketAddr::from((Ipv4Addr::LOCALHOST, DEFAULT_PORT));
    let ask = |fingerprint: &str| {
        socket
            .send_to(
                format!("denote-sync-find/1 {fingerprint}").as_bytes(),
                target,
            )
            .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(50));
        responder.poll();
        let mut packet = [0; 128];
        socket
            .recv(&mut packet)
            .ok()
            .map(|length| String::from_utf8(packet[..length].to_vec()).unwrap())
    };
    assert_eq!(ask("0404040404040404"), None);
    assert_eq!(
        ask("0303030303030303").as_deref(),
        Some("denote-sync-here/1 0303030303030303 50123")
    );
}
