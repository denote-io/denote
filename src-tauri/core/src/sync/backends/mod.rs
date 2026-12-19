//! Storage transports implementing [`super::backend::Backend`].

mod factory;
pub mod folder;
pub mod gdrive;
pub mod http;
#[cfg(test)]
pub mod memory;
pub mod s3;
#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
pub mod webdav;

pub use factory::{THIS_DEVICE_STORE, connect_google, open};
