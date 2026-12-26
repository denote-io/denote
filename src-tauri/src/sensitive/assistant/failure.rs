use serde::Serialize;

use crate::error::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum FailureCode {
    NoProvider,
    NoContent,
    Unreachable,
    ModelMissing,
    SignInRequired,
    RateLimited,
    ContextTooLarge,
    ConsentRequired,
    Refused,
    Incomplete,
    Cancelled,
    Provider,
    Host,
}

/// A failure the panel can explain and act on. Messages never carry note
/// content, prompts, or credentials.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) struct Failure {
    pub code: FailureCode,
    pub message: String,
}

pub(crate) type Outcome<T> = Result<T, Failure>;

impl Failure {
    pub(crate) fn new(code: FailureCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    pub(crate) fn cancelled() -> Self {
        Self::new(FailureCode::Cancelled, "Stopped.")
    }
}

impl From<AppError> for Failure {
    fn from(error: AppError) -> Self {
        Self::new(FailureCode::Host, error.to_string())
    }
}
