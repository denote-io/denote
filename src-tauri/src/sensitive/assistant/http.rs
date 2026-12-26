use std::{net::SocketAddr, time::Duration};

use reqwest::{Client, RequestBuilder, Response, StatusCode, Url, redirect::Policy};
use serde_json::Value;

use super::{
    config::{ProviderKind, is_loopback},
    failure::{Failure, FailureCode, Outcome},
};

const MAX_LINE_BYTES: usize = 8 * 1024 * 1024;
const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;

/// Redirects are never followed, so a server cannot forward notes elsewhere.
/// Loopback addresses bypass proxies and never use DNS.
pub(crate) fn client(url: &Url) -> Outcome<Client> {
    let mut builder = Client::builder()
        .user_agent("Denote")
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .read_timeout(Duration::from_secs(300));
    if is_loopback(url) {
        let port = url.port_or_known_default().unwrap_or(80);
        builder = builder.no_proxy().resolve_to_addrs(
            "localhost",
            &[
                SocketAddr::from(([127, 0, 0, 1], port)),
                SocketAddr::from(([0, 0, 0, 0, 0, 0, 0, 1], port)),
            ],
        );
    }
    builder.build().map_err(|_| {
        Failure::new(
            FailureCode::Host,
            "Unable to prepare a connection to the provider.",
        )
    })
}

pub(crate) fn endpoint(base: &str, path: &str) -> Outcome<Url> {
    Url::parse(&format!("{base}{path}"))
        .map_err(|_| Failure::new(FailureCode::Host, "The provider address is invalid."))
}

pub(crate) async fn send(request: RequestBuilder, kind: ProviderKind) -> Outcome<Response> {
    let response = request
        .send()
        .await
        .map_err(|error| connection_failure(&error, kind))?;
    if response.status().is_success() {
        return Ok(response);
    }
    let status = response.status();
    let detail = body(response).await.map(|value| error_text(&value)).ok();
    Err(status_failure(status, &detail.unwrap_or_default(), kind))
}

pub(crate) async fn body(mut response: Response) -> Outcome<Value> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| interrupted())? {
        bytes.extend_from_slice(&chunk);
        if bytes.len() > MAX_BODY_BYTES {
            return Err(unexpected());
        }
    }
    serde_json::from_slice(&bytes).map_err(|_| unexpected())
}

pub(crate) fn unexpected() -> Failure {
    Failure::new(
        FailureCode::Provider,
        "The provider sent a reply Denote does not understand. Check the server address and the provider type.",
    )
}

pub(crate) fn interrupted() -> Failure {
    Failure::new(
        FailureCode::Incomplete,
        "The connection ended before the answer was complete. Try again.",
    )
}

fn connection_failure(error: &reqwest::Error, kind: ProviderKind) -> Failure {
    let message = match kind {
        ProviderKind::Ollama => {
            "Ollama is not answering. Start Ollama, then check the address in the provider settings."
        }
        ProviderKind::OpenaiCompatible => {
            "The model server is not answering. Start it, then check the address in the provider settings."
        }
        _ if error.is_timeout() => "The provider took too long to answer. Try again.",
        _ => "The provider cannot be reached. Check the internet connection and try again.",
    };
    Failure::new(FailureCode::Unreachable, message)
}

/// Provider text is shown shortened and on one line. It can name a model or a
/// limit, but is never logged.
pub(crate) fn error_text(value: &Value) -> String {
    let error = &value["error"];
    let text = error["message"]
        .as_str()
        .or_else(|| error.as_str())
        .or_else(|| value["message"].as_str())
        .unwrap_or_default();
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .filter(|character| !character.is_control())
        .take(300)
        .collect()
}

pub(crate) fn status_failure(status: StatusCode, detail: &str, kind: ProviderKind) -> Failure {
    let lower = detail.to_ascii_lowercase();
    let too_large = status == StatusCode::PAYLOAD_TOO_LARGE
        || (status == StatusCode::BAD_REQUEST
            && [
                "context length",
                "context_length",
                "context window",
                "prompt is too long",
                "maximum context",
                "too many tokens",
                "input token count",
            ]
            .iter()
            .any(|sign| lower.contains(sign)));
    let bad_key = status == StatusCode::BAD_REQUEST && lower.contains("api key not valid");
    let (code, message) = match status {
        _ if too_large => (
            FailureCode::ContextTooLarge,
            "The request is larger than the model accepts. Ask about less text, or lower the context size in the provider settings.",
        ),
        _ if bad_key || status == StatusCode::UNAUTHORIZED => (
            FailureCode::SignInRequired,
            "The provider rejected the API key. Enter a current key in the provider settings.",
        ),
        StatusCode::FORBIDDEN => (
            FailureCode::SignInRequired,
            "The provider refused access. Check that the API key may use this model.",
        ),
        StatusCode::NOT_FOUND if kind == ProviderKind::Ollama => (
            FailureCode::ModelMissing,
            "Ollama does not have this model. Run \"ollama pull\" with its name, or choose another model.",
        ),
        StatusCode::NOT_FOUND => (
            FailureCode::ModelMissing,
            "The provider does not have this model. Choose another model.",
        ),
        StatusCode::PAYMENT_REQUIRED => (
            FailureCode::RateLimited,
            "The provider account has no credit left. Check its billing page.",
        ),
        StatusCode::TOO_MANY_REQUESTS => (
            FailureCode::RateLimited,
            "The provider's rate limit or quota is reached. Wait a moment, then try again.",
        ),
        _ if status.is_server_error() => (
            FailureCode::Unreachable,
            "The provider is busy or has a problem. Try again in a moment.",
        ),
        _ if status.is_redirection() => (
            FailureCode::Provider,
            "The server tried to redirect the request. Denote does not follow redirects. Enter the final address.",
        ),
        _ => (FailureCode::Provider, "The provider rejected the request."),
    };
    let message = if detail.is_empty() {
        message.to_string()
    } else {
        format!("{message} Provider message: {detail}")
    };
    Failure::new(code, message)
}

/// Reads a streamed body line by line.
pub(crate) struct Lines {
    response: Response,
    buffer: Vec<u8>,
    ended: bool,
}

impl Lines {
    pub(crate) fn new(response: Response) -> Self {
        Self {
            response,
            buffer: Vec::new(),
            ended: false,
        }
    }

    pub(crate) async fn next(&mut self) -> Outcome<Option<String>> {
        let mut searched = 0;
        loop {
            if let Some(end) = self.buffer[searched..]
                .iter()
                .position(|byte| *byte == b'\n')
            {
                let line: Vec<u8> = self.buffer.drain(..=searched + end).collect();
                return Ok(Some(text(&line)));
            }
            searched = self.buffer.len();
            if self.ended {
                let line = std::mem::take(&mut self.buffer);
                return Ok((!line.is_empty()).then(|| text(&line)));
            }
            match self.response.chunk().await {
                Ok(Some(chunk)) => self.buffer.extend_from_slice(&chunk),
                Ok(None) => self.ended = true,
                Err(_) => return Err(interrupted()),
            }
            if self.buffer.len() > MAX_LINE_BYTES {
                return Err(unexpected());
            }
        }
    }

    /// The data of the next server-sent event.
    pub(crate) async fn next_event(&mut self) -> Outcome<Option<String>> {
        let mut data: Option<String> = None;
        while let Some(line) = self.next().await? {
            if line.is_empty() {
                if data.is_some() {
                    return Ok(data);
                }
            } else if let Some(value) = line.strip_prefix("data:") {
                let value = value.strip_prefix(' ').unwrap_or(value);
                match &mut data {
                    Some(data) => {
                        data.push('\n');
                        data.push_str(value);
                    }
                    None => data = Some(value.to_string()),
                }
            }
        }
        Ok(data)
    }
}

fn text(line: &[u8]) -> String {
    String::from_utf8_lossy(line)
        .trim_end_matches(['\r', '\n'])
        .to_string()
}
