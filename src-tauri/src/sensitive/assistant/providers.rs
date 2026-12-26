use reqwest::{Client, RequestBuilder};
use serde::Serialize;
use serde_json::{Value, json};

use super::{
    cli,
    config::{Destination, Provider, ProviderKind},
    failure::{Failure, FailureCode, Outcome},
    http::{self, Lines},
    prompt::{Prompt, Role},
};

const ANTHROPIC_VERSION: &str = "2026-10-21";
const MAX_ANSWER_BYTES: usize = 2 * 1024 * 1024;
const MAX_MODELS: usize = 1_000;

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Usage {
    pub input_tokens: Option<u64>,
    pub output_tokens: Option<u64>,
    /// Reported by the provider, or computed from prices the user entered.
    pub cost: Option<f64>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct Completion {
    pub text: String,
    /// The model stopped at its output limit.
    pub truncated: bool,
    pub usage: Usage,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Model {
    pub id: String,
    pub name: String,
    /// The model runs elsewhere even though its server is on this computer.
    pub remote: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Health {
    pub detail: String,
    pub models: Vec<Model>,
}

/// Receives answer text as it arrives.
pub(crate) type OnText = Box<dyn FnMut(&str) + Send>;

struct Answer {
    completion: Completion,
    on_text: OnText,
}

impl Answer {
    fn new(on_text: OnText) -> Self {
        Self {
            completion: Completion::default(),
            on_text,
        }
    }

    fn push(&mut self, text: &str) -> Outcome<()> {
        if text.is_empty() {
            return Ok(());
        }
        if self.completion.text.len() + text.len() > MAX_ANSWER_BYTES {
            return Err(Failure::new(
                FailureCode::Provider,
                "The answer is too long. Ask for a shorter one.",
            ));
        }
        self.completion.text.push_str(text);
        (self.on_text)(text);
        Ok(())
    }

    fn finish(self) -> Outcome<Completion> {
        if self.completion.text.trim().is_empty() {
            return Err(Failure::new(
                FailureCode::Provider,
                if self.completion.truncated {
                    "The model used its whole output limit before answering. Try a shorter question or another model."
                } else {
                    "The model sent an empty answer. Try again or choose another model."
                },
            ));
        }
        Ok(self.completion)
    }
}

fn refused(detail: &str) -> Failure {
    let mut message = "The provider declined to answer this request.".to_string();
    if !detail.is_empty() {
        message.push_str(&format!(" Provider message: {detail}"));
    }
    Failure::new(FailureCode::Refused, message)
}

fn parse(data: &str) -> Outcome<Value> {
    serde_json::from_str(data).map_err(|_| http::unexpected())
}

fn stream_failure(value: &Value) -> Failure {
    let detail = http::error_text(value);
    let lower = detail.to_ascii_lowercase();
    let code = if lower.contains("overloaded") || lower.contains("rate limit") {
        FailureCode::RateLimited
    } else if lower.contains("context length") || lower.contains("context window") {
        FailureCode::ContextTooLarge
    } else {
        FailureCode::Provider
    };
    let mut message = "The provider stopped with an error.".to_string();
    if !detail.is_empty() {
        message.push_str(&format!(" Provider message: {detail}"));
    }
    Failure::new(code, message)
}

pub(crate) struct Connection<'a> {
    pub provider: &'a Provider,
    pub key: Option<&'a str>,
}

impl Connection<'_> {
    fn client(&self) -> Outcome<Client> {
        http::client(&http::endpoint(&self.provider.base_url, "")?)
    }

    /// OpenAI-compatible addresses are accepted with or without `/v1`.
    fn versioned(&self, path: &str) -> String {
        let base = self.provider.base_url.as_str();
        let last = base.rsplit('/').next().unwrap_or_default();
        let versioned = last.len() > 1
            && last.starts_with('v')
            && last[1..].starts_with(|c: char| c.is_ascii_digit());
        if versioned {
            path.to_string()
        } else {
            format!("/v1{path}")
        }
    }

    fn authorize(&self, request: RequestBuilder) -> Outcome<RequestBuilder> {
        let key = match self.key {
            Some(key) => key,
            None if self.provider.kind.needs_key() => {
                return Err(Failure::new(
                    FailureCode::SignInRequired,
                    format!(
                        "Enter an API key for {} in the provider settings.",
                        self.provider.name
                    ),
                ));
            }
            None => return Ok(request),
        };
        let (name, value) = match self.provider.kind {
            ProviderKind::Anthropic => ("x-api-key", key.to_string()),
            ProviderKind::Google => ("x-goog-api-key", key.to_string()),
            _ => ("authorization", format!("Bearer {key}")),
        };
        let mut value = reqwest::header::HeaderValue::from_str(&value).map_err(|_| {
            Failure::new(
                FailureCode::SignInRequired,
                "The saved API key contains characters that cannot be sent. Enter it again.",
            )
        })?;
        value.set_sensitive(true);
        let request = request.header(name, value);
        Ok(if self.provider.kind == ProviderKind::Anthropic {
            request.header("anthropic-version", ANTHROPIC_VERSION)
        } else {
            request
        })
    }

    async fn get(&self, client: &Client, path: &str) -> Outcome<Value> {
        let url = http::endpoint(&self.provider.base_url, path)?;
        let request = self.authorize(client.get(url))?;
        http::body(http::send(request, self.provider.kind).await?).await
    }

    async fn post(&self, client: &Client, path: &str, body: &Value) -> Outcome<reqwest::Response> {
        let url = http::endpoint(&self.provider.base_url, path)?;
        let request = self
            .authorize(client.post(url))?
            .header("content-type", "application/json")
            .body(body.to_string());
        http::send(request, self.provider.kind).await
    }

    /// Resolves where a model really runs. Ollama can forward a request to a
    /// cloud model, which makes a local server a remote destination.
    pub(crate) async fn destination(&self, model: &str) -> Outcome<Destination> {
        let mut destination = self.provider.destination();
        if self.provider.kind == ProviderKind::Ollama && !destination.remote {
            let client = self.client()?;
            let response = self
                .post(&client, "/api/show", &json!({ "model": model }))
                .await?;
            let details = http::body(response).await?;
            if ollama_is_remote(model, &details) {
                destination.remote = true;
                destination.endpoint = format!(
                    "{}, forwarded by Ollama",
                    details["remote_host"]
                        .as_str()
                        .filter(|host| !host.is_empty())
                        .unwrap_or("https://ollama.com")
                );
            }
        }
        Ok(destination)
    }

    pub(crate) async fn health(&self) -> Outcome<Health> {
        if self.provider.kind.is_cli() {
            return cli::health(self.provider.kind).await;
        }
        let client = self.client()?;
        let mut models = Vec::new();
        let mut detail = "Connected".to_string();
        match self.provider.kind {
            ProviderKind::Ollama => {
                let version = self.get(&client, "/api/version").await?;
                if let Some(version) = version["version"].as_str() {
                    detail = format!("Ollama {}", version.chars().take(40).collect::<String>());
                }
                let list = self.get(&client, "/api/tags").await?;
                for model in array(&list["models"])? {
                    if let Some(id) = model["name"].as_str() {
                        models.push(Model {
                            id: id.to_string(),
                            name: id.to_string(),
                            remote: ollama_is_remote(id, model),
                        });
                    }
                }
            }
            ProviderKind::Google => {
                let mut page = String::new();
                loop {
                    let list = self
                        .get(&client, &format!("/v1beta/models?pageSize=1000{page}"))
                        .await?;
                    for model in array(&list["models"])? {
                        let chats =
                            model["supportedGenerationMethods"]
                                .as_array()
                                .is_some_and(|methods| {
                                    methods.iter().any(|method| method == "generateContent")
                                });
                        if let (true, Some(name)) = (chats, model["name"].as_str()) {
                            let id = name.trim_start_matches("models/");
                            models.push(self.model(id, model["displayName"].as_str()));
                        }
                    }
                    match list["nextPageToken"].as_str() {
                        Some(token)
                            if models.len() < MAX_MODELS
                                && token.bytes().all(|byte| {
                                    byte.is_ascii_alphanumeric() || b"-_=.~".contains(&byte)
                                }) =>
                        {
                            page = format!("&pageToken={token}");
                        }
                        _ => break,
                    }
                }
            }
            _ => {
                let path = if self.provider.kind == ProviderKind::Anthropic {
                    "/v1/models?limit=1000".to_string()
                } else {
                    self.versioned("/models")
                };
                let list = self.get(&client, &path).await?;
                for model in array(&list["data"])? {
                    if let Some(id) = model["id"].as_str() {
                        models.push(self.model(id, model["display_name"].as_str()));
                    }
                }
            }
        }
        models.truncate(MAX_MODELS);
        Ok(Health { detail, models })
    }

    fn model(&self, id: &str, name: Option<&str>) -> Model {
        Model {
            id: id.to_string(),
            name: name.unwrap_or(id).to_string(),
            remote: !self.provider.is_loopback(),
        }
    }

    pub(crate) async fn embed(&self, model: &str, texts: &[String]) -> Outcome<Vec<Vec<f32>>> {
        let client = self.client()?;
        let body = json!({ "model": model, "input": texts });
        let vectors: Vec<Vec<f32>> = if self.provider.kind == ProviderKind::Ollama {
            let response = self.post(&client, "/api/embed", &body).await?;
            numbers(array(&http::body(response).await?["embeddings"])?.iter())?
        } else {
            let path = self.versioned("/embeddings");
            let response = self.post(&client, &path, &body).await?;
            let value = http::body(response).await?;
            numbers(array(&value["data"])?.iter().map(|item| &item["embedding"]))?
        };
        if vectors.len() != texts.len() {
            return Err(http::unexpected());
        }
        Ok(vectors)
    }

    pub(crate) async fn chat(
        &self,
        model: &str,
        prompt: &Prompt,
        on_text: OnText,
    ) -> Outcome<Completion> {
        let mut answer = Answer::new(on_text);
        match self.provider.kind {
            ProviderKind::Ollama => self.chat_ollama(model, prompt, &mut answer).await?,
            ProviderKind::OpenaiCompatible => {
                self.chat_compatible(model, prompt, &mut answer).await?;
            }
            ProviderKind::Openai => self.chat_openai(model, prompt, &mut answer).await?,
            ProviderKind::Anthropic => self.chat_anthropic(model, prompt, &mut answer).await?,
            ProviderKind::Google => self.chat_google(model, prompt, &mut answer).await?,
            ProviderKind::ClaudeCode | ProviderKind::Codex => {
                let mut events = cli::start(self.provider.kind, model, prompt)?;
                loop {
                    match events.next().await? {
                        cli::Event::Text(text) => answer.push(&text)?,
                        cli::Event::Done { usage, truncated } => {
                            answer.completion.usage = usage;
                            answer.completion.truncated = truncated;
                            break;
                        }
                    }
                }
            }
        }
        let mut completion = answer.finish()?;
        let usage = &mut completion.usage;
        if usage.cost.is_none() {
            usage.cost = self.provider.cost(usage.input_tokens, usage.output_tokens);
        }
        Ok(completion)
    }

    async fn chat_ollama(&self, model: &str, prompt: &Prompt, answer: &mut Answer) -> Outcome<()> {
        let body = json!({
            "model": model,
            "stream": true,
            "messages": messages(prompt, true),
            "options": {
                "num_ctx": self.provider.context_tokens,
                "num_predict": prompt.output_tokens,
            },
        });
        let response = self.post(&self.client()?, "/api/chat", &body).await?;
        let mut lines = Lines::new(response);
        while let Some(line) = lines.next().await? {
            if line.trim().is_empty() {
                continue;
            }
            let value = parse(&line)?;
            if !value["error"].is_null() {
                return Err(stream_failure(&value));
            }
            answer.push(value["message"]["content"].as_str().unwrap_or_default())?;
            if value["done"] == true {
                answer.completion.truncated = value["done_reason"] == "length";
                answer.completion.usage = Usage {
                    input_tokens: value["prompt_eval_count"].as_u64(),
                    output_tokens: value["eval_count"].as_u64(),
                    cost: None,
                };
                return Ok(());
            }
        }
        Err(http::interrupted())
    }

    async fn chat_compatible(
        &self,
        model: &str,
        prompt: &Prompt,
        answer: &mut Answer,
    ) -> Outcome<()> {
        let body = json!({
            "model": model,
            "stream": true,
            "stream_options": { "include_usage": true },
            "max_tokens": prompt.output_tokens,
            "messages": messages(prompt, true),
        });
        let path = self.versioned("/chat/completions");
        let response = self.post(&self.client()?, &path, &body).await?;
        let mut lines = Lines::new(response);
        let mut finished = false;
        while let Some(data) = lines.next_event().await? {
            if data.trim() == "[DONE]" {
                finished = true;
                break;
            }
            let value = parse(&data)?;
            if !value["error"].is_null() {
                return Err(stream_failure(&value));
            }
            let choice = &value["choices"][0];
            answer.push(choice["delta"]["content"].as_str().unwrap_or_default())?;
            match choice["finish_reason"].as_str() {
                Some("content_filter") => return Err(refused("")),
                Some(reason) => {
                    finished = true;
                    answer.completion.truncated = reason == "length";
                }
                None => {}
            }
            if value["usage"].is_object() {
                answer.completion.usage = Usage {
                    input_tokens: value["usage"]["prompt_tokens"].as_u64(),
                    output_tokens: value["usage"]["completion_tokens"].as_u64(),
                    cost: None,
                };
            }
        }
        if finished {
            Ok(())
        } else {
            Err(http::interrupted())
        }
    }

    async fn chat_openai(&self, model: &str, prompt: &Prompt, answer: &mut Answer) -> Outcome<()> {
        let body = json!({
            "model": model,
            "stream": true,
            "store": false,
            "instructions": prompt.system,
            "input": messages(prompt, false),
            "max_output_tokens": prompt.output_tokens,
        });
        let path = self.versioned("/responses");
        let response = self.post(&self.client()?, &path, &body).await?;
        let mut lines = Lines::new(response);
        while let Some(data) = lines.next_event().await? {
            let value = parse(&data)?;
            let result = &value["response"];
            let kind = value["type"].as_str().unwrap_or_default();
            match kind {
                "response.output_text.delta" => {
                    answer.push(value["delta"].as_str().unwrap_or_default())?;
                }
                "response.refusal.delta" => return Err(refused("")),
                "response.completed" | "response.incomplete" => {
                    if result["incomplete_details"]["reason"] == "content_filter" {
                        return Err(refused(""));
                    }
                    answer.completion.truncated = kind == "response.incomplete";
                    answer.completion.usage = Usage {
                        input_tokens: result["usage"]["input_tokens"].as_u64(),
                        output_tokens: result["usage"]["output_tokens"].as_u64(),
                        cost: None,
                    };
                    return Ok(());
                }
                "response.failed" => return Err(stream_failure(result)),
                "error" => return Err(stream_failure(&value)),
                _ => {}
            }
        }
        Err(http::interrupted())
    }

    async fn chat_anthropic(
        &self,
        model: &str,
        prompt: &Prompt,
        answer: &mut Answer,
    ) -> Outcome<()> {
        let body = json!({
            "model": model,
            "stream": true,
            "max_tokens": prompt.output_tokens,
            "system": prompt.system,
            "messages": messages(prompt, false),
        });
        let response = self.post(&self.client()?, "/v1/messages", &body).await?;
        let mut lines = Lines::new(response);
        let mut state = AnthropicStream::default();
        while let Some(data) = lines.next_event().await? {
            let value = parse(&data)?;
            if let Some(text) = state.accept(&value)? {
                answer.push(text)?;
            }
            if state.stopped {
                answer.completion.truncated = state.truncated;
                answer.completion.usage = state.usage;
                return Ok(());
            }
        }
        Err(http::interrupted())
    }

    async fn chat_google(&self, model: &str, prompt: &Prompt, answer: &mut Answer) -> Outcome<()> {
        if !model
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"-_.".contains(&byte))
        {
            return Err(Failure::new(
                FailureCode::ModelMissing,
                "Choose a valid Gemini model.",
            ));
        }
        let contents: Vec<Value> = prompt
            .turns
            .iter()
            .map(|turn| {
                let role = match turn.role {
                    Role::User => "user",
                    Role::Assistant => "model",
                };
                json!({ "role": role, "parts": [{ "text": turn.text }] })
            })
            .collect();
        let body = json!({
            "systemInstruction": { "parts": [{ "text": prompt.system }] },
            "contents": contents,
            "generationConfig": { "maxOutputTokens": prompt.output_tokens },
        });
        let path = format!("/v1beta/models/{model}:streamGenerateContent?alt=sse");
        let response = self.post(&self.client()?, &path, &body).await?;
        let mut lines = Lines::new(response);
        let mut finished = false;
        while let Some(data) = lines.next_event().await? {
            let value = parse(&data)?;
            if !value["error"].is_null() {
                return Err(stream_failure(&value));
            }
            if value["promptFeedback"]["blockReason"].is_string() {
                return Err(refused(""));
            }
            let candidate = &value["candidates"][0];
            for part in candidate["content"]["parts"]
                .as_array()
                .into_iter()
                .flatten()
            {
                if part["thought"] != true {
                    answer.push(part["text"].as_str().unwrap_or_default())?;
                }
            }
            let usage = &value["usageMetadata"];
            if usage.is_object() {
                answer.completion.usage = Usage {
                    input_tokens: usage["promptTokenCount"].as_u64(),
                    output_tokens: usage["candidatesTokenCount"].as_u64().map(|tokens| {
                        tokens + usage["thoughtsTokenCount"].as_u64().unwrap_or_default()
                    }),
                    cost: None,
                };
            }
            match candidate["finishReason"].as_str() {
                Some("STOP") => finished = true,
                Some("MAX_TOKENS") => {
                    finished = true;
                    answer.completion.truncated = true;
                }
                Some(_) => return Err(refused("")),
                None => {}
            }
        }
        if finished {
            Ok(())
        } else {
            Err(http::interrupted())
        }
    }
}

/// Messages API stream events, shared by the API and Claude Code.
#[derive(Default)]
pub(crate) struct AnthropicStream {
    pub usage: Usage,
    pub truncated: bool,
    pub stopped: bool,
}

impl AnthropicStream {
    pub(crate) fn accept<'a>(&mut self, value: &'a Value) -> Outcome<Option<&'a str>> {
        match value["type"].as_str().unwrap_or_default() {
            "message_start" => {
                let usage = &value["message"]["usage"];
                self.usage.input_tokens = usage["input_tokens"].as_u64().map(|tokens| {
                    tokens
                        + usage["cache_read_input_tokens"]
                            .as_u64()
                            .unwrap_or_default()
                        + usage["cache_creation_input_tokens"]
                            .as_u64()
                            .unwrap_or_default()
                });
            }
            "content_block_delta" if value["delta"]["type"] == "text_delta" => {
                return Ok(value["delta"]["text"].as_str());
            }
            "message_delta" => {
                if let Some(tokens) = value["usage"]["output_tokens"].as_u64() {
                    self.usage.output_tokens = Some(tokens);
                }
                match value["delta"]["stop_reason"].as_str() {
                    Some("refusal") => return Err(refused("")),
                    Some("max_tokens") => self.truncated = true,
                    Some("model_context_window_exceeded") => {
                        return Err(Failure::new(
                            FailureCode::ContextTooLarge,
                            "The request filled the model's context. Ask about less text.",
                        ));
                    }
                    _ => {}
                }
            }
            "message_stop" => self.stopped = true,
            "error" => return Err(stream_failure(value)),
            _ => {}
        }
        Ok(None)
    }
}

fn messages(prompt: &Prompt, with_system: bool) -> Vec<Value> {
    with_system
        .then(|| json!({ "role": "system", "content": prompt.system }))
        .into_iter()
        .chain(
            prompt
                .turns
                .iter()
                .map(|turn| json!({ "role": turn.role, "content": turn.text })),
        )
        .collect()
}

fn array(value: &Value) -> Outcome<&Vec<Value>> {
    value.as_array().ok_or_else(http::unexpected)
}

fn numbers<'a>(vectors: impl Iterator<Item = &'a Value>) -> Outcome<Vec<Vec<f32>>> {
    vectors
        .map(|vector| {
            array(vector)?
                .iter()
                .map(|number| {
                    number
                        .as_f64()
                        .map(|number| number as f32)
                        .ok_or_else(http::unexpected)
                })
                .collect()
        })
        .collect()
}

fn ollama_is_remote(name: &str, details: &Value) -> bool {
    ["remote_host", "remote_model"]
        .iter()
        .any(|field| details[field].as_str().is_some_and(|text| !text.is_empty()))
        || name.ends_with(":cloud")
        || name.ends_with("-cloud")
}
