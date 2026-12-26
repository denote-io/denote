use std::{collections::BTreeMap, net::IpAddr};

use reqwest::Url;
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

const MIN_CONTEXT_TOKENS: u32 = 2_048;
const MAX_CONTEXT_TOKENS: u32 = 2_000_000;
const MAX_PATHS: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum ProviderKind {
    Ollama,
    OpenaiCompatible,
    Openai,
    Anthropic,
    Google,
    ClaudeCode,
    Codex,
}

impl ProviderKind {
    fn fixed_endpoint(self) -> Option<&'static str> {
        match self {
            Self::Ollama | Self::OpenaiCompatible => None,
            Self::Openai | Self::Codex => Some("https://api.openai.com"),
            Self::Anthropic | Self::ClaudeCode => Some("https://api.anthropic.com"),
            Self::Google => Some("https://generativelanguage.googleapis.com"),
        }
    }

    pub(crate) fn is_cli(self) -> bool {
        matches!(self, Self::ClaudeCode | Self::Codex)
    }

    pub(crate) fn needs_key(self) -> bool {
        matches!(self, Self::Openai | Self::Anthropic | Self::Google)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Provider {
    pub id: String,
    pub kind: ProviderKind,
    pub name: String,
    #[serde(default)]
    pub base_url: String,
    pub context_tokens: u32,
    /// Prices per million tokens in US dollars, entered by the user.
    #[serde(default)]
    pub input_price: Option<f64>,
    #[serde(default)]
    pub output_price: Option<f64>,
    #[serde(default)]
    pub has_key: bool,
}

/// Where a request really goes. `endpoint` is what consent is bound to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Destination {
    pub remote: bool,
    pub provider_name: String,
    pub endpoint: String,
}

impl Provider {
    pub(crate) fn normalized(mut self) -> AppResult<Self> {
        self.name = self.name.trim().to_string();
        if self.name.is_empty()
            || self.name.chars().count() > 80
            || self.name.chars().any(char::is_control)
        {
            return invalid("Give the provider a name of up to 80 characters.");
        }
        if self.id.is_empty()
            || self.id.len() > 64
            || !self
                .id
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        {
            return invalid("The provider identifier is invalid.");
        }
        if !(MIN_CONTEXT_TOKENS..=MAX_CONTEXT_TOKENS).contains(&self.context_tokens) {
            return invalid("Context size must be between 2,048 and 2,000,000 tokens.");
        }
        for price in [self.input_price, self.output_price].into_iter().flatten() {
            if !price.is_finite() || !(0.0..=100_000.0).contains(&price) {
                return invalid("Prices must be zero or more.");
            }
        }
        self.base_url = match self.kind.fixed_endpoint() {
            Some(endpoint) => endpoint.to_string(),
            None => normalized_base_url(&self.base_url)?,
        };
        Ok(self)
    }

    pub(crate) fn is_loopback(&self) -> bool {
        self.kind.fixed_endpoint().is_none()
            && Url::parse(&self.base_url).is_ok_and(|url| is_loopback(&url))
    }

    pub(crate) fn destination(&self) -> Destination {
        let endpoint = match self.kind {
            ProviderKind::ClaudeCode => "Anthropic, through your Claude Code sign-in".to_string(),
            ProviderKind::Codex => "OpenAI, through your Codex sign-in".to_string(),
            _ => self.base_url.clone(),
        };
        Destination {
            remote: !self.is_loopback(),
            provider_name: self.name.clone(),
            endpoint,
        }
    }

    pub(crate) fn cost(&self, input: Option<u64>, output: Option<u64>) -> Option<f64> {
        let (input_price, output_price) = (self.input_price?, self.output_price?);
        Some((input? as f64 * input_price + output? as f64 * output_price) / 1_000_000.0)
    }
}

fn normalized_base_url(value: &str) -> AppResult<String> {
    let url = Url::parse(value.trim())
        .map_err(|_| AppError::InvalidData("Enter a full server address.".into()))?;
    if url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return invalid("The server address cannot contain credentials, a query, or a fragment.");
    }
    match url.scheme() {
        "https" => {}
        "http" if is_loopback(&url) => {}
        "http" => {
            return invalid(
                "Plain HTTP is allowed only for a server on this computer. Use HTTPS for any other address.",
            );
        }
        _ => return invalid("The server address must start with http:// or https://."),
    }
    Ok(url.as_str().trim_end_matches('/').to_string())
}

pub(crate) fn is_loopback(url: &Url) -> bool {
    url.host_str().is_some_and(|host| {
        host.eq_ignore_ascii_case("localhost")
            || host
                .trim_matches(['[', ']'])
                .parse::<IpAddr>()
                .is_ok_and(|address| address.is_loopback())
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct EmbeddingChoice {
    pub provider_id: String,
    pub model: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Consent {
    pub endpoint: String,
    /// Consent given for a plain vault never covers an encrypted one.
    pub encrypted: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct VaultSettings {
    pub provider_id: Option<String>,
    pub model: String,
    /// Folders the vault scope may read. Empty means the whole vault.
    pub folders: Vec<String>,
    pub excluded: Vec<String>,
    pub embedding: Option<EmbeddingChoice>,
    pub consents: BTreeMap<String, Consent>,
}

impl VaultSettings {
    pub(crate) fn normalized(mut self) -> AppResult<Self> {
        self.model = self.model.trim().to_string();
        validate_model(&self.model, true)?;
        if let Some(embedding) = &mut self.embedding {
            embedding.model = embedding.model.trim().to_string();
            validate_model(&embedding.model, false)?;
        }
        self.folders = normalized_paths(self.folders)?;
        self.excluded = normalized_paths(self.excluded)?;
        Ok(self)
    }

    pub(crate) fn is_excluded(&self, path: &str) -> bool {
        self.excluded.iter().any(|entry| covers(entry, path))
    }

    pub(crate) fn in_vault_scope(&self, path: &str) -> bool {
        !self.is_excluded(path)
            && (self.folders.is_empty() || self.folders.iter().any(|entry| covers(entry, path)))
    }

    pub(crate) fn has_consent(
        &self,
        provider: &Provider,
        destination: &Destination,
        encrypted: bool,
    ) -> bool {
        !destination.remote
            || self.consents.get(&provider.id).is_some_and(|consent| {
                consent.endpoint == destination.endpoint && (consent.encrypted || !encrypted)
            })
    }
}

pub(crate) fn covers(entry: &str, path: &str) -> bool {
    path == entry
        || path
            .strip_prefix(entry)
            .is_some_and(|rest| rest.starts_with('/'))
}

fn validate_model(model: &str, allow_empty: bool) -> AppResult<()> {
    if (model.is_empty() && !allow_empty)
        || model.len() > 200
        || model.starts_with('-')
        || model.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return invalid("Choose a valid model name.");
    }
    Ok(())
}

fn normalized_paths(paths: Vec<String>) -> AppResult<Vec<String>> {
    let mut result = paths
        .iter()
        .map(|path| path.trim().trim_matches('/'))
        .filter(|path| !path.is_empty())
        .map(|path| {
            denote_core::vault_fs::normalized_relative(path, false)
                .map(|path| denote_core::vault_fs::path_to_forward_slashes(&path))
        })
        .collect::<AppResult<Vec<_>>>()?;
    result.sort();
    result.dedup();
    if result.len() > MAX_PATHS {
        return invalid("Choose at most 200 folders or notes.");
    }
    Ok(result)
}

fn invalid<T>(message: &str) -> AppResult<T> {
    Err(AppError::InvalidData(message.to_string()))
}

#[cfg(test)]
pub(crate) fn test_provider(kind: ProviderKind, base_url: &str) -> Provider {
    Provider {
        id: "synthetic".into(),
        kind,
        name: "Synthetic".into(),
        base_url: base_url.into(),
        context_tokens: 8_192,
        input_price: None,
        output_price: None,
        has_key: false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_loopback_servers_count_as_local_and_may_use_plain_http() {
        for local in [
            "http://127.0.0.1:11434/",
            "http://localhost:8000",
            "http://[::1]:8000/v1",
        ] {
            let provider = test_provider(ProviderKind::Ollama, local)
                .normalized()
                .unwrap();
            assert!(provider.is_loopback(), "{local}");
            assert!(!provider.base_url.ends_with('/'));
        }
        for refused in [
            "http://192.168.1.10:11434",
            "http://localhost.example.invalid",
            "http://0.0.0.0:11434",
            "ftp://127.0.0.1",
            "http://user:secret@127.0.0.1",
            "https://example.invalid/?key=1",
        ] {
            assert!(
                test_provider(ProviderKind::OpenaiCompatible, refused)
                    .normalized()
                    .is_err(),
                "{refused}"
            );
        }
        let remote = test_provider(ProviderKind::OpenaiCompatible, "https://example.invalid")
            .normalized()
            .unwrap();
        assert!(remote.destination().remote);
    }

    #[test]
    fn hosted_providers_ignore_a_supplied_endpoint_and_stay_remote() {
        let provider = test_provider(ProviderKind::Anthropic, "http://127.0.0.1:1")
            .normalized()
            .unwrap();
        assert_eq!(provider.base_url, "https://api.anthropic.com");
        assert!(provider.destination().remote);
        assert!(
            test_provider(ProviderKind::ClaudeCode, "")
                .destination()
                .remote
        );
    }

    #[test]
    fn consent_is_bound_to_the_endpoint_and_to_encryption() {
        let provider = test_provider(ProviderKind::OpenaiCompatible, "https://one.invalid");
        let destination = provider.destination();
        let mut settings = VaultSettings::default();
        assert!(!settings.has_consent(&provider, &destination, false));
        settings.consents.insert(
            provider.id.clone(),
            Consent {
                endpoint: destination.endpoint.clone(),
                encrypted: false,
            },
        );
        assert!(settings.has_consent(&provider, &destination, false));
        assert!(!settings.has_consent(&provider, &destination, true));
        let moved = test_provider(ProviderKind::OpenaiCompatible, "https://two.invalid");
        assert!(!settings.has_consent(&moved, &moved.destination(), false));
    }

    #[test]
    fn exclusions_win_over_indexed_folders_and_match_whole_components() {
        let settings = VaultSettings {
            folders: vec!["Work/".into()],
            excluded: vec!["Work/Private".into()],
            ..VaultSettings::default()
        }
        .normalized()
        .unwrap();
        assert!(settings.in_vault_scope("Work/Plan.md"));
        assert!(!settings.in_vault_scope("Work/Private/Diary.md"));
        assert!(settings.in_vault_scope("Work/Private notes.md"));
        assert!(!settings.in_vault_scope("Workshop/Plan.md"));
        assert!(
            VaultSettings {
                folders: vec!["../outside".into()],
                ..VaultSettings::default()
            }
            .normalized()
            .is_err()
        );
    }

    #[test]
    fn cost_needs_user_prices_and_reported_tokens() {
        let mut provider = test_provider(ProviderKind::Openai, "");
        assert_eq!(provider.cost(Some(10), Some(10)), None);
        provider.input_price = Some(2.0);
        provider.output_price = Some(10.0);
        assert_eq!(provider.cost(Some(500_000), Some(100_000)), Some(2.0));
        assert_eq!(provider.cost(None, Some(1)), None);
    }
}
