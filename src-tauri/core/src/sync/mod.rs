//! Whole-app sync. See `docs/sync.md` for the protocol, scope, and invariants.

pub mod apply;
pub mod backend;
#[cfg(any(test, feature = "test-support"))]
pub mod backend_tests;
pub mod backends;
pub mod config;
pub mod crypto;
pub mod engine;
pub mod local;
pub mod merge;
pub mod metadata;
pub mod model;
pub mod plugin_data;
pub mod scan;
pub mod service;
pub mod status;
pub mod store;
