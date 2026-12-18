//! Platform-neutral Denote core: the application metadata database, vault
//! cryptography, vault path safety, and the whole-app sync engine. The desktop
//! application and the mobile bridge both build on this crate.

pub mod crypto;
pub mod db;
pub mod error;
pub mod models;
pub mod sync;
pub mod vault_fs;
