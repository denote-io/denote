//! Desktop wiring for whole-app sync. The engine lives in `denote-core`; see
//! `docs/sync.md` for the protocol, scope, and invariants.

pub(crate) use denote_core::sync::*;

pub(crate) mod commands;
pub(crate) mod git_backend;
