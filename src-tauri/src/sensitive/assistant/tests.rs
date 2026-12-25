//! Provider contracts against a synthetic server on this computer.

use std::{
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    sync::{Arc, Mutex, mpsc},
    time::{Duration, Instant},
};

use serde_json::{Value, json};
use tauri::Manager;

use super::{
    Runs, commands,
    config::{Provider, ProviderKind, test_provider},
    failure::{FailureCode, Outcome},
    prompt::{Prompt, Role, Turn},
    providers::{Completion, Connection},
};
use crate::{db::AppState, plugins::PluginManager};

struct Request {
    line: String,
    headers: String,
    body: Value,
}

/// Answers each connection with the next canned response.
struct Server {
    base: String,
    requests: mpsc::Receiver<Request>,
}

fn serve(responses: Vec<String>) -> Server {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let (sender, requests) = mpsc::channel();
    std::thread::spawn(move || {
        for response in responses {
            let (stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            let mut headers = String::new();
            loop {
                let mut header = String::new();
                reader.read_line(&mut header).unwrap();
                if header.trim().is_empty() {
                    break;
                }
                headers.push_str(&header.to_ascii_lowercase());
            }
            let length = headers
                .lines()
                .find_map(|header| header.strip_prefix("content-length: "))
                .map_or(0, |length| length.trim().parse().unwrap());
            let mut body = vec![0; length];
            reader.read_exact(&mut body).unwrap();
            let _ = sender.send(Request {
                line: line.trim().to_string(),
                headers,
                body: serde_json::from_slice(&body).unwrap_or(Value::Null),
            });
            let _ = reader.get_mut().write_all(response.as_bytes());
        }
    });
    Server { base, requests }
}

fn reply(status: &str, body: &str) -> String {
    format!(
        "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

fn events(values: &[Value]) -> String {
    reply(
        "200 OK",
        &values
            .iter()
            .map(|value| format!("event: synthetic\ndata: {value}\n\n"))
            .collect::<String>(),
    )
}

fn prompt() -> Prompt {
    Prompt {
        system: "synthetic system".into(),
        turns: vec![Turn {
            role: Role::User,
            text: "synthetic question".into(),
        }],
        sources: vec![],
        estimated_tokens: 10,
        output_tokens: 256,
        partial: false,
    }
}

/// Hosted providers have fixed addresses, so tests point the saved value at
/// the synthetic server after validation would have run.
fn provider(kind: ProviderKind, server: &Server) -> Provider {
    test_provider(kind, &server.base)
}

fn chat(provider: &Provider, key: Option<&str>) -> (Outcome<Completion>, String) {
    let streamed = Arc::new(Mutex::new(String::new()));
    let sink = streamed.clone();
    let result = tauri::async_runtime::block_on(Connection { provider, key }.chat(
        "synthetic-model",
        &prompt(),
        Box::new(move |text| sink.lock().unwrap().push_str(text)),
    ));
    let streamed = streamed.lock().unwrap().clone();
    (result, streamed)
}

#[test]
fn ollama_streams_text_and_reports_usage() {
    let server = serve(vec![reply(
        "200 OK",
        "{\"message\":{\"thinking\":\"hidden\",\"content\":\"\"},\"done\":false}\n\
         {\"message\":{\"content\":\"Hé\"},\"done\":false}\n\
         {\"message\":{\"content\":\"llo\"},\"done\":false}\n\
         {\"message\":{\"content\":\"\"},\"done\":true,\"done_reason\":\"length\",\"prompt_eval_count\":12,\"eval_count\":3}\n",
    )]);
    let (result, streamed) = chat(&provider(ProviderKind::Ollama, &server), None);
    let completion = result.unwrap();
    assert_eq!(completion.text, "Héllo");
    assert_eq!(streamed, "Héllo");
    assert!(completion.truncated);
    assert_eq!(completion.usage.input_tokens, Some(12));
    assert_eq!(completion.usage.cost, None);
    let request = server.requests.recv().unwrap();
    assert_eq!(request.line, "POST /api/chat HTTP/1.1");
    assert_eq!(request.body["options"]["num_ctx"], 8_192);
    assert_eq!(request.body["messages"][0]["role"], "system");
    assert!(!request.headers.contains("authorization"));
}

#[test]
fn compatible_servers_work_with_and_without_a_version_path() {
    let stream = || {
        reply(
            "200 OK",
            ": keepalive\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"Hi\"},\"finish_reason\":null}]}\n\n\
             data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n\
             data: {\"choices\":[],\"usage\":{\"prompt_tokens\":1000000,\"completion_tokens\":500000}}\n\n\
             data: [DONE]\n\n",
        )
    };
    let server = serve(vec![stream(), stream()]);
    for suffix in ["", "/v1"] {
        let mut provider = provider(ProviderKind::OpenaiCompatible, &server);
        provider.base_url.push_str(suffix);
        provider.input_price = Some(1.0);
        provider.output_price = Some(4.0);
        let completion = chat(&provider, Some("synthetic-key")).0.unwrap();
        assert_eq!(completion.text, "Hi");
        assert_eq!(completion.usage.cost, Some(3.0));
        let request = server.requests.recv().unwrap();
        assert_eq!(request.line, "POST /v1/chat/completions HTTP/1.1");
        assert!(
            request
                .headers
                .contains("authorization: bearer synthetic-key")
        );
    }
}

#[test]
fn openai_requests_are_not_stored() {
    let server = serve(vec![events(&[
        json!({"type": "response.output_text.delta", "delta": "Hi"}),
        json!({"type": "response.completed", "response": {"usage": {"input_tokens": 4, "output_tokens": 2}}}),
    ])]);
    let completion = chat(
        &provider(ProviderKind::Openai, &server),
        Some("synthetic-key"),
    )
    .0
    .unwrap();
    assert_eq!(
        (completion.text.as_str(), completion.truncated),
        ("Hi", false)
    );
    let request = server.requests.recv().unwrap();
    assert_eq!(request.line, "POST /v1/responses HTTP/1.1");
    assert_eq!(request.body["store"], false);
    assert_eq!(request.body["instructions"], "synthetic system");
}

#[test]
fn anthropic_uses_its_key_header_and_explains_a_refusal() {
    let server = serve(vec![
        events(&[
            json!({"type": "message_start", "message": {"usage": {"input_tokens": 5}}}),
            json!({"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Hi"}}),
            json!({"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 6}}),
            json!({"type": "message_stop"}),
        ]),
        events(&[
            json!({"type": "message_delta", "delta": {"stop_reason": "refusal"}, "usage": {}}),
        ]),
    ]);
    let provider = provider(ProviderKind::Anthropic, &server);
    let completion = chat(&provider, Some("synthetic-key")).0.unwrap();
    assert_eq!(completion.usage.output_tokens, Some(6));
    let request = server.requests.recv().unwrap();
    assert_eq!(request.line, "POST /v1/messages HTTP/1.1");
    assert!(request.headers.contains("x-api-key: synthetic-key"));
    assert!(request.headers.contains("anthropic-version: "));
    assert!(request.body.get("temperature").is_none());
    let refusal = chat(&provider, Some("synthetic-key")).0.unwrap_err();
    assert_eq!(refusal.code, FailureCode::Refused);
}

#[test]
fn gemini_hides_thoughts_and_keeps_the_key_out_of_the_address() {
    let server = serve(vec![events(&[
        json!({"candidates": [{"content": {"parts": [{"text": "hidden", "thought": true}, {"text": "Hi"}]}}]}),
        json!({"candidates": [{"finishReason": "STOP"}], "usageMetadata": {"promptTokenCount": 3, "candidatesTokenCount": 2, "thoughtsTokenCount": 5}}),
    ])]);
    let completion = chat(
        &provider(ProviderKind::Google, &server),
        Some("synthetic-key"),
    )
    .0
    .unwrap();
    assert_eq!(completion.text, "Hi");
    assert_eq!(completion.usage.output_tokens, Some(7));
    let request = server.requests.recv().unwrap();
    assert!(!request.line.contains("synthetic-key"));
    assert!(request.headers.contains("x-goog-api-key: synthetic-key"));
}

#[test]
fn failures_become_actionable_states() {
    let cases = [
        (
            "404 Not Found",
            "{\"error\":\"model 'x' not found\"}",
            FailureCode::ModelMissing,
        ),
        (
            "401 Unauthorized",
            "{\"error\":{\"message\":\"bad key\"}}",
            FailureCode::SignInRequired,
        ),
        ("429 Too Many Requests", "{}", FailureCode::RateLimited),
        ("413 Payload Too Large", "{}", FailureCode::ContextTooLarge),
        (
            "400 Bad Request",
            "{\"error\":{\"message\":\"prompt is too long: 9 tokens\"}}",
            FailureCode::ContextTooLarge,
        ),
        ("503 Service Unavailable", "busy", FailureCode::Unreachable),
        // The connection ends before the model says it is done.
        (
            "200 OK",
            "{\"message\":{\"content\":\"par\"},\"done\":false}\n",
            FailureCode::Incomplete,
        ),
        (
            "200 OK",
            "{\"error\":\"synthetic crash\"}\n",
            FailureCode::Provider,
        ),
    ];
    let server = serve(
        cases
            .iter()
            .map(|(status, body, _)| reply(status, body))
            .collect(),
    );
    let provider = provider(ProviderKind::Ollama, &server);
    for (status, _, expected) in cases {
        let failure = chat(&provider, Some("synthetic-secret")).0.unwrap_err();
        assert_eq!(failure.code, expected, "{status}: {}", failure.message);
        assert!(!failure.message.contains("synthetic-secret"));
    }
    let stopped = test_provider(ProviderKind::Ollama, "http://127.0.0.1:9");
    let failure = chat(&stopped, None).0.unwrap_err();
    assert_eq!(failure.code, FailureCode::Unreachable);
    assert!(failure.message.contains("Start Ollama"));
    let keyless = test_provider(ProviderKind::Openai, "http://127.0.0.1:9");
    assert_eq!(
        chat(&keyless, None).0.unwrap_err().code,
        FailureCode::SignInRequired
    );
}

#[test]
fn redirects_are_refused_so_notes_cannot_be_forwarded() {
    let other = serve(vec![reply("200 OK", "{}")]);
    let server = serve(vec![format!(
        "HTTP/1.1 307 Temporary Redirect\r\nLocation: {}/api/chat\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        other.base
    )]);
    let failure = chat(&provider(ProviderKind::Ollama, &server), None)
        .0
        .unwrap_err();
    assert!(failure.message.contains("redirect"));
    assert!(
        other
            .requests
            .recv_timeout(Duration::from_millis(200))
            .is_err()
    );
}

#[test]
fn cloud_models_behind_a_local_server_count_as_remote() {
    let server = serve(vec![
        reply("200 OK", "{\"details\":{}}"),
        reply(
            "200 OK",
            "{\"remote_host\":\"https://cloud.invalid\",\"remote_model\":\"big\"}",
        ),
    ]);
    let provider = provider(ProviderKind::Ollama, &server);
    let connection = Connection {
        provider: &provider,
        key: None,
    };
    let local = tauri::async_runtime::block_on(connection.destination("small")).unwrap();
    assert!(!local.remote);
    let cloud = tauri::async_runtime::block_on(connection.destination("big")).unwrap();
    assert!(cloud.remote);
    assert_eq!(cloud.endpoint, "https://cloud.invalid, forwarded by Ollama");
}

#[test]
fn health_lists_models_and_embeddings_match_their_texts() {
    let server = serve(vec![
        reply("200 OK", "{\"version\":\"1.2.3\"}"),
        reply(
            "200 OK",
            "{\"models\":[{\"name\":\"small:latest\"},{\"name\":\"big:cloud\"}]}",
        ),
        reply("200 OK", "{\"embeddings\":[[1,0],[0,1]]}"),
        reply("200 OK", "{\"embeddings\":[[1,0]]}"),
    ]);
    let provider = provider(ProviderKind::Ollama, &server);
    let connection = Connection {
        provider: &provider,
        key: None,
    };
    let health = tauri::async_runtime::block_on(connection.health()).unwrap();
    assert_eq!(health.detail, "Ollama 1.2.3");
    let remote: Vec<bool> = health.models.iter().map(|model| model.remote).collect();
    assert_eq!(remote, [false, true]);
    let texts = ["one".to_string(), "two".to_string()];
    let vectors = tauri::async_runtime::block_on(connection.embed("e", &texts)).unwrap();
    assert_eq!(vectors, [[1.0, 0.0], [0.0, 1.0]]);
    assert!(tauri::async_runtime::block_on(connection.embed("e", &texts)).is_err());
}

#[test]
fn running_requests_stop_for_the_user_and_for_their_plugin_only() {
    let runs = Arc::new(Runs::default());
    let start = |plugin: &'static str, run: &'static str| {
        let runs = runs.clone();
        std::thread::spawn(move || {
            tauri::async_runtime::block_on(runs.cancellable(plugin, run, async {
                std::future::pending::<()>().await;
                Ok(())
            }))
        })
    };
    let user = start("synthetic.one", "a");
    let plugin = start("synthetic.two", "b");
    let deadline = Instant::now() + Duration::from_secs(5);
    while runs.entries().len() < 2 {
        assert!(Instant::now() < deadline);
        std::thread::yield_now();
    }
    let stopped = |thread: std::thread::JoinHandle<Outcome<()>>| {
        thread.join().unwrap().unwrap_err().code == FailureCode::Cancelled
    };
    runs.cancel_run("synthetic.two", "a");
    std::thread::sleep(Duration::from_millis(50));
    assert_eq!(runs.entries().len(), 2);
    runs.cancel_run("synthetic.one", "a");
    assert!(stopped(user));
    assert_eq!(runs.entries().len(), 1);
    runs.cancel(Some("synthetic.two"));
    assert!(stopped(plugin));
    assert!(runs.entries().is_empty());
}

const PLUGIN: &str = "synthetic.assistant";

struct Host {
    app: tauri::App<tauri::test::MockRuntime>,
    root: std::path::PathBuf,
    directory: tempfile::TempDir,
}

impl Host {
    fn new(notes: &[(&str, &str)]) -> Self {
        let directory = tempfile::tempdir().unwrap();
        let root = directory.path().join("vault");
        for (path, content) in notes {
            let path = root.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, content).unwrap();
        }
        let root = std::fs::canonicalize(root).unwrap();
        let database = directory.path().join("denote.sqlite3");
        crate::db::initialize(&database).unwrap();
        crate::vault::open_vault(&database, root.to_str().unwrap()).unwrap();
        let plugins =
            PluginManager::new(directory.path().join("app"), directory.path().join("cache"));
        plugins.enable_for_test(PLUGIN, super::CAPABILITY);
        let app = tauri::test::mock_builder()
            .manage(AppState::new(database, Some(root.clone())))
            .manage(plugins)
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        Self {
            app,
            root,
            directory,
        }
    }

    fn scope(&self) -> String {
        self.root.to_string_lossy().into_owned()
    }

    fn configure(&self, server: &Server, settings: Value) {
        let app = self.app.handle();
        tauri::async_runtime::block_on(async {
            commands::assistant_save_provider(
                app.clone(),
                PLUGIN.into(),
                self.scope(),
                test_provider(ProviderKind::Ollama, &server.base),
                None,
            )
            .await
            .unwrap();
            commands::assistant_save_settings(
                app.clone(),
                PLUGIN.into(),
                self.scope(),
                serde_json::from_value(settings).unwrap(),
            )
            .await
            .unwrap();
        });
    }

    fn consent(&self, endpoint: &str) {
        tauri::async_runtime::block_on(commands::assistant_set_consent(
            self.app.handle().clone(),
            PLUGIN.into(),
            self.scope(),
            "synthetic".into(),
            Some(endpoint.into()),
        ))
        .unwrap();
    }

    fn ask(&self, scope: Value) -> Outcome<(String, Vec<super::prompt::Source>, Option<String>)> {
        commands::test_access::ask(
            self.app.handle(),
            &self.root,
            json!({ "text": "Where is the heron?", "mode": "answer", "scope": scope }),
        )
    }

    fn encrypt(&self) -> crate::crypto::VaultKey {
        let (mut manifest, key, _) =
            crate::crypto::create_manifest("synthetic vault password").unwrap();
        manifest.phase = crate::crypto::EncryptionPhase::Encrypted;
        crate::crypto::save_manifest(&self.root, &manifest).unwrap();
        let state = self.app.state::<AppState>();
        crate::vault::encrypt_vault_contents(&state.db_path, &self.scope(), &key.copy_bytes())
            .unwrap();
        super::seal_vault(&state, &self.root, &key.copy_bytes()).unwrap();
        key
    }

    fn stored(&self) -> String {
        String::from_utf8_lossy(
            &std::fs::read(self.directory.path().join(super::store::FILE_NAME)).unwrap(),
        )
        .into_owned()
    }
}

fn answered() -> String {
    reply(
        "200 OK",
        "{\"message\":{\"content\":\"By the pond [1]\"},\"done\":true}\n",
    )
}

fn local_model() -> String {
    reply("200 OK", "{\"details\":{}}")
}

fn cloud_model() -> String {
    reply("200 OK", "{\"remote_host\":\"https://cloud.invalid\"}")
}

const CLOUD: &str = "https://cloud.invalid, forwarded by Ollama";

#[test]
fn a_vault_question_uses_the_local_model_and_skips_excluded_notes() {
    let host = Host::new(&[
        ("Birds/Heron.md", "# Places\nThe heron lives by the pond."),
        ("Private/Heron.md", "The heron secret."),
        (".hidden/Heron.md", "The hidden heron."),
        ("Work.md", "Budget."),
    ]);
    let server = serve(vec![local_model(), answered()]);
    host.configure(
        &server,
        json!({ "providerId": "synthetic", "model": "m", "excluded": ["Private"] }),
    );
    let (text, sources, notice) = host.ask(json!({ "type": "vault" })).unwrap();
    assert_eq!(text, "By the pond [1]");
    assert_eq!(notice, None);
    let paths: Vec<_> = sources.iter().map(|source| source.path.as_str()).collect();
    assert_eq!(paths, ["Birds/Heron.md"]);
    server.requests.recv().unwrap();
    let sent = server.requests.recv().unwrap().body.to_string();
    assert!(sent.contains("by the pond"));
    assert!(!sent.contains("secret") && !sent.contains("hidden heron"));
    for scope in [
        json!({ "type": "note", "path": "Private/Heron.md" }),
        json!({ "type": "selection", "path": "Private/Heron.md", "text": "x", "startLine": 1 }),
    ] {
        let server = serve(vec![local_model()]);
        host.configure(
            &server,
            json!({ "providerId": "synthetic", "model": "m", "excluded": ["Private"] }),
        );
        assert_eq!(host.ask(scope).unwrap_err().code, FailureCode::NoContent);
    }
}

#[test]
fn nothing_goes_to_a_remote_model_before_consent_and_encryption_needs_its_own() {
    let host = Host::new(&[("Heron.md", "The heron lives by the pond.")]);
    let server = serve(vec![
        cloud_model(),
        cloud_model(),
        answered(),
        cloud_model(),
        cloud_model(),
        answered(),
    ]);
    host.configure(&server, json!({ "providerId": "synthetic", "model": "m" }));
    let note = || json!({ "type": "note", "path": "Heron.md" });
    let requests = || -> Vec<String> {
        std::iter::from_fn(|| {
            server
                .requests
                .recv_timeout(Duration::from_millis(300))
                .ok()
        })
        .map(|request| request.line.split(' ').nth(1).unwrap().to_string())
        .collect()
    };

    assert_eq!(
        host.ask(note()).unwrap_err().code,
        FailureCode::ConsentRequired
    );
    assert_eq!(requests(), ["/api/show"]);
    host.consent(CLOUD);
    host.ask(note()).unwrap();
    assert_eq!(requests(), ["/api/show", "/api/chat"]);

    let key = host.encrypt();
    let locked = host.ask(note()).unwrap_err();
    assert!(locked.message.contains("locked"), "{}", locked.message);
    assert!(requests().is_empty());
    host.app.state::<AppState>().set_vault_key(key).unwrap();
    assert_eq!(
        host.ask(note()).unwrap_err().code,
        FailureCode::ConsentRequired
    );
    assert_eq!(requests(), ["/api/show"]);
    host.consent(CLOUD);
    host.ask(note()).unwrap();
    assert_eq!(requests(), ["/api/show", "/api/chat"]);
    assert!(!host.stored().contains("cloud.invalid"));
}

#[test]
fn a_broken_embedding_model_falls_back_to_words_and_says_so() {
    let host = Host::new(&[("Heron.md", "The heron lives by the pond.")]);
    let server = serve(vec![
        local_model(),
        local_model(),
        reply("500 Internal Server Error", "{}"),
        answered(),
    ]);
    host.configure(
        &server,
        json!({
            "providerId": "synthetic",
            "model": "m",
            "embedding": { "providerId": "synthetic", "model": "e" },
        }),
    );
    let (_, sources, notice) = host.ask(json!({ "type": "vault" })).unwrap();
    assert_eq!(sources.len(), 1);
    assert!(notice.unwrap().contains("words only"));
}

#[test]
fn a_disabled_plugin_can_neither_ask_nor_keep_an_index() {
    let host = Host::new(&[("Heron.md", "The heron lives by the pond.")]);
    let server = serve(vec![local_model(), answered()]);
    host.configure(&server, json!({ "providerId": "synthetic", "model": "m" }));
    host.ask(json!({ "type": "vault" })).unwrap();
    assert!(host.stored().contains("by the pond"));
    host.app
        .state::<PluginManager>()
        .enable_for_test(PLUGIN, "commands");
    super::cleanup_disabled(PLUGIN, host.directory.path(), false).unwrap();
    assert!(!host.stored().contains("by the pond"));
    assert!(host.stored().contains("127.0.0.1"));
    assert_eq!(
        host.ask(json!({ "type": "vault" })).unwrap_err().code,
        FailureCode::Host
    );
    super::cleanup_disabled(PLUGIN, host.directory.path(), true).unwrap();
    assert!(!host.stored().contains("127.0.0.1"));
}
