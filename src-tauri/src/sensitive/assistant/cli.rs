use std::{
    collections::VecDeque,
    env,
    ffi::OsString,
    fs,
    io::{BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{Command, Stdio},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};

use command_group::GroupChild;
use serde_json::{Value, json};

use super::{
    config::ProviderKind,
    failure::{Failure, FailureCode, Outcome},
    http,
    prompt::{Prompt, Role},
    providers::{AnthropicStream, Health, Model, Usage},
};
use crate::plugins::git::{background_command, spawn_background_group};

const POLL: Duration = Duration::from_millis(100);
const CHECK_TIMEOUT: Duration = Duration::from_secs(30);
const ANSWER_TIMEOUT: Duration = Duration::from_secs(600);
const MAX_LINE_BYTES: u64 = 8 * 1024 * 1024;

/// Variables that would send notes to another account or address than the
/// signed-in one the user agreed to.
const REMOVED_VARIABLES: &[&str] = &[
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_VERTEX",
    "CLAUDE_CODE_USE_FOUNDRY",
    "CLAUDECODE",
    "OPENAI_API_KEY",
    "OPENAI_BASE_URL",
    "CODEX_API_KEY",
];

#[derive(Debug)]
pub(crate) enum Event {
    Text(String),
    Done { usage: Usage, truncated: bool },
}

/// Output of a running tool. Dropping it stops the tool.
pub(crate) struct Events {
    receiver: tauri::async_runtime::Receiver<Outcome<Event>>,
    stop: Arc<AtomicBool>,
}

impl Events {
    pub(crate) async fn next(&mut self) -> Outcome<Event> {
        self.receiver
            .recv()
            .await
            .unwrap_or_else(|| Err(http::interrupted()))
    }
}

impl Drop for Events {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
    }
}

struct Tool {
    name: &'static str,
    executable: &'static str,
    sign_in: &'static str,
}

fn tool(kind: ProviderKind) -> Tool {
    match kind {
        ProviderKind::Codex => Tool {
            name: "Codex",
            executable: "codex",
            sign_in: "codex login",
        },
        _ => Tool {
            name: "Claude Code",
            executable: "claude",
            sign_in: "claude auth login",
        },
    }
}

fn signed_out(tool: &Tool) -> Failure {
    Failure::new(
        FailureCode::SignInRequired,
        format!(
            "{} is not signed in. Run \"{}\" in a terminal, then check again. Denote never sees that sign-in.",
            tool.name, tool.sign_in
        ),
    )
}

/// Desktop apps often start without the user's shell path, so common install
/// folders are searched too.
fn search_folders() -> Vec<PathBuf> {
    let mut folders: Vec<PathBuf> = env::var_os("PATH")
        .map(|path| env::split_paths(&path).collect())
        .unwrap_or_default();
    if let Some(home) = env::home_dir() {
        for folder in [
            ".local/bin",
            ".claude/local",
            ".npm-global/bin",
            ".volta/bin",
            ".bun/bin",
            ".cargo/bin",
        ] {
            folders.push(home.join(folder));
        }
        if let Ok(versions) = fs::read_dir(home.join(".nvm/versions/node")) {
            let mut versions: Vec<_> = versions.flatten().map(|entry| entry.path()).collect();
            versions.sort();
            folders.extend(versions.into_iter().rev().map(|path| path.join("bin")));
        }
    }
    if cfg!(unix) {
        folders.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"].map(PathBuf::from));
    }
    folders.retain(|folder| folder.is_absolute());
    folders
}

fn find(tool: &Tool, folders: &[PathBuf]) -> Outcome<PathBuf> {
    let name = format!("{}{}", tool.executable, env::consts::EXE_SUFFIX);
    folders
        .iter()
        .map(|folder| folder.join(&name))
        .find(|path| path.is_file())
        .ok_or_else(|| {
            Failure::new(
                FailureCode::Unreachable,
                format!(
                    "{} is not installed on this computer. Install it, then check again.",
                    tool.name
                ),
            )
        })
}

struct Launch {
    executable: PathBuf,
    path: OsString,
    folder: tempfile::TempDir,
}

impl Launch {
    fn new(kind: ProviderKind) -> Outcome<Self> {
        let folders = search_folders();
        let executable = find(&tool(kind), &folders)?;
        Self::at(executable, &folders)
    }

    fn at(executable: PathBuf, folders: &[PathBuf]) -> Outcome<Self> {
        let path = env::join_paths(folders).unwrap_or_default();
        let folder = tempfile::Builder::new()
            .prefix("denote-assistant-")
            .tempdir()
            .map_err(|_| Failure::new(FailureCode::Host, "Unable to create a temporary folder."))?;
        Ok(Self {
            executable,
            path,
            folder,
        })
    }

    /// Runs in an empty folder so the tool finds no project to read.
    fn command(&self, arguments: &[&str]) -> Command {
        let mut command = background_command(&self.executable);
        command
            .args(arguments)
            .current_dir(self.folder.path())
            .env("PATH", &self.path)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        for name in REMOVED_VARIABLES {
            command.env_remove(name);
        }
        command
    }
}

/// A tool that exchanges one JSON value per line.
struct Session {
    child: GroupChild,
    lines: mpsc::Receiver<String>,
    stop: Arc<AtomicBool>,
    deadline: Instant,
}

impl Session {
    fn start(mut command: Command, stop: Arc<AtomicBool>, timeout: Duration) -> Outcome<Self> {
        let failed = || {
            Failure::new(
                FailureCode::Unreachable,
                "The command-line tool did not start.",
            )
        };
        let mut child = spawn_background_group(&mut command).map_err(|_| failed())?;
        let Some(stdout) = child.inner().stdout.take() else {
            let _ = child.kill();
            let _ = child.wait();
            return Err(failed());
        };
        let (sender, lines) = mpsc::sync_channel(256);
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            loop {
                let mut line = Vec::new();
                match reader
                    .by_ref()
                    .take(MAX_LINE_BYTES)
                    .read_until(b'\n', &mut line)
                {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {}
                }
                if sender
                    .send(String::from_utf8_lossy(&line).trim().to_string())
                    .is_err()
                {
                    break;
                }
            }
        });
        Ok(Self {
            child,
            lines,
            stop,
            deadline: Instant::now() + timeout,
        })
    }

    fn write(&mut self, text: &str) -> Outcome<()> {
        self.child
            .inner()
            .stdin
            .as_mut()
            .and_then(|stdin| {
                stdin
                    .write_all(text.as_bytes())
                    .and_then(|()| stdin.flush())
                    .ok()
            })
            .ok_or_else(http::interrupted)
    }

    fn close_input(&mut self) {
        self.child.inner().stdin.take();
    }

    /// The next JSON value, or `None` once the tool has closed its output.
    fn next(&mut self) -> Outcome<Option<Value>> {
        loop {
            if self.stop.load(Ordering::Acquire) {
                return Err(Failure::cancelled());
            }
            if Instant::now() > self.deadline {
                return Err(Failure::new(
                    FailureCode::Unreachable,
                    "The command-line tool took too long to answer. Try again.",
                ));
            }
            match self.lines.recv_timeout(POLL) {
                Ok(line) => {
                    if let Ok(value) = serde_json::from_str(&line) {
                        return Ok(Some(value));
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(None),
            }
        }
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn transcript(prompt: &Prompt) -> String {
    let Some((question, earlier)) = prompt.turns.split_last() else {
        return String::new();
    };
    if earlier.is_empty() {
        return question.text.clone();
    }
    let mut text = "Earlier in this conversation:\n\n".to_string();
    for turn in earlier {
        let speaker = match turn.role {
            Role::User => "User",
            Role::Assistant => "You",
        };
        text.push_str(&format!("{speaker}: {}\n\n", turn.text));
    }
    text.push_str("The user now asks:\n\n");
    text.push_str(&question.text);
    text
}

type Emit<'a> = &'a mut dyn FnMut(Event) -> Outcome<()>;

pub(crate) fn start(kind: ProviderKind, model: &str, prompt: &Prompt) -> Outcome<Events> {
    Ok(start_at(Launch::new(kind)?, kind, model, prompt))
}

fn start_at(launch: Launch, kind: ProviderKind, model: &str, prompt: &Prompt) -> Events {
    let (sender, receiver) = tauri::async_runtime::channel(256);
    let stop = Arc::new(AtomicBool::new(false));
    let running = stop.clone();
    let (model, prompt) = (model.to_string(), prompt.clone());
    std::thread::spawn(move || {
        let mut emit = |event| {
            sender
                .blocking_send(Ok(event))
                .map_err(|_| Failure::cancelled())
        };
        let result = match kind {
            ProviderKind::Codex => codex_answer(&launch, &model, &prompt, running, &mut emit),
            _ => claude_answer(&launch, &model, &prompt, running, &mut emit),
        };
        if let Err(failure) = result {
            let _ = sender.blocking_send(Err(failure));
        }
    });
    Events { receiver, stop }
}

fn claude_answer(
    launch: &Launch,
    model: &str,
    prompt: &Prompt,
    stop: Arc<AtomicBool>,
    emit: Emit<'_>,
) -> Outcome<()> {
    let mut arguments = vec![
        "-p",
        "--output-format",
        "stream-json",
        "--include-partial-messages",
        "--verbose",
        "--tools",
        "",
        "--strict-mcp-config",
        "--mcp-config",
        r#"{"mcpServers":{}}"#,
        "--setting-sources",
        "",
        "--disable-slash-commands",
        "--no-session-persistence",
        "--no-chrome",
        "--permission-mode",
        "dontAsk",
        "--system-prompt",
        &prompt.system,
    ];
    if !model.is_empty() {
        arguments.extend(["--model", model]);
    }
    let mut session = Session::start(launch.command(&arguments), stop, ANSWER_TIMEOUT)?;
    // Without input the tool reports its setup only after reading the prompt,
    // so the empty tool list is enforced by its arguments and checked below.
    session.write(&transcript(prompt))?;
    session.close_input();
    let mut stream = AnthropicStream::default();
    while let Some(value) = session.next()? {
        match value["type"].as_str().unwrap_or_default() {
            "system" if value["subtype"] == "init" => {
                let empty = |field: &str| value[field].as_array().is_some_and(Vec::is_empty);
                if !empty("tools") || !empty("mcp_servers") {
                    return Err(Failure::new(
                        FailureCode::Provider,
                        "This Claude Code version kept its tools on, so Denote stopped it. Update Claude Code.",
                    ));
                }
            }
            "stream_event" => {
                if let Some(text) = stream.accept(&value["event"])? {
                    emit(Event::Text(text.to_string()))?;
                }
            }
            "result" => {
                if value["is_error"] == true || value["subtype"] != "success" {
                    return Err(claude_failure(&value));
                }
                let mut usage = stream.usage;
                usage.cost = value["total_cost_usd"].as_f64();
                return emit(Event::Done {
                    usage,
                    truncated: stream.truncated,
                });
            }
            _ => {}
        }
    }
    Err(http::interrupted())
}

fn claude_failure(result: &Value) -> Failure {
    let detail = http::error_text(&json!({ "error": result["result"] }));
    let lower = detail.to_ascii_lowercase();
    let has = |signs: &[&str]| signs.iter().any(|sign| lower.contains(sign));
    if has(&["/login", "auth", "401"]) {
        return signed_out(&tool(ProviderKind::ClaudeCode));
    }
    let (code, message) = if has(&["limit", "429"]) {
        (
            FailureCode::RateLimited,
            "Your Claude plan's usage limit is reached. Try again later.",
        )
    } else if has(&["too long", "context"]) {
        (
            FailureCode::ContextTooLarge,
            "The request is larger than the model accepts. Ask about less text.",
        )
    } else if has(&["model"]) {
        (
            FailureCode::ModelMissing,
            "Claude Code cannot use this model. Choose another model.",
        )
    } else {
        (FailureCode::Provider, "Claude Code stopped with an error.")
    };
    let message = if detail.is_empty() {
        message.to_string()
    } else {
        format!("{message} Message: {detail}")
    };
    Failure::new(code, message)
}

/// JSON-RPC client for `codex app-server`.
struct Codex {
    session: Session,
    request: u64,
    waiting: VecDeque<Value>,
}

impl Codex {
    fn start(launch: &Launch, stop: Arc<AtomicBool>, timeout: Duration) -> Outcome<Self> {
        let session = Session::start(launch.command(&["app-server"]), stop, timeout)?;
        let mut codex = Self {
            session,
            request: 0,
            waiting: VecDeque::new(),
        };
        codex.call(
            "initialize",
            json!({
                "clientInfo": { "name": "denote", "title": "Denote", "version": env!("CARGO_PKG_VERSION") },
                "capabilities": { "experimentalApi": true },
            }),
        )?;
        codex.send(&json!({ "method": "initialized" }))?;
        Ok(codex)
    }

    fn send(&mut self, value: &Value) -> Outcome<()> {
        self.session.write(&format!("{value}\n"))
    }

    fn receive(&mut self) -> Outcome<Value> {
        let value = self.session.next()?.ok_or_else(http::interrupted)?;
        // Codex may only answer. Anything it asks permission for is refused.
        if value["method"].is_string() && !value["id"].is_null() {
            self.send(&json!({
                "id": value["id"],
                "error": { "code": -32601, "message": "Not available" },
            }))?;
            return Err(Failure::new(
                FailureCode::Provider,
                "Codex tried to do more than answer, so Denote stopped it.",
            ));
        }
        Ok(value)
    }

    fn call(&mut self, method: &str, params: Value) -> Outcome<Value> {
        self.request += 1;
        let id = self.request;
        self.send(&json!({ "id": id, "method": method, "params": params }))?;
        loop {
            let mut value = self.receive()?;
            if value["id"] == id {
                if !value["error"].is_null() {
                    return Err(codex_failure(&value["error"]));
                }
                return Ok(value["result"].take());
            }
            self.waiting.push_back(value);
        }
    }

    fn notification(&mut self) -> Outcome<Value> {
        match self.waiting.pop_front() {
            Some(value) => Ok(value),
            None => self.receive(),
        }
    }

    fn require_account(&mut self) -> Outcome<String> {
        let result = self.call("account/read", json!({ "refreshToken": false }))?;
        let account = &result["account"];
        match account["type"].as_str() {
            Some("chatgpt") => Ok(match account["planType"].as_str() {
                Some(plan) => format!("Signed in with ChatGPT ({plan})"),
                None => "Signed in with ChatGPT".into(),
            }),
            Some("apiKey") => Ok("Signed in with an OpenAI API key".into()),
            Some(_) => Err(Failure::new(
                FailureCode::Provider,
                "Codex is set up for another cloud. Sign in with ChatGPT or an OpenAI API key to use it here.",
            )),
            None => Err(signed_out(&tool(ProviderKind::Codex))),
        }
    }
}

fn codex_failure(error: &Value) -> Failure {
    let info = &error["codexErrorInfo"];
    let (code, message) = match info.as_str().unwrap_or_default() {
        "unauthorized" => return signed_out(&tool(ProviderKind::Codex)),
        "contextWindowExceeded" => (
            FailureCode::ContextTooLarge,
            "The request is larger than the model accepts. Ask about less text.",
        ),
        "rateLimitExceeded" | "usageLimitExceeded" | "sessionBudgetExceeded" => (
            FailureCode::RateLimited,
            "Your Codex usage limit is reached. Try again later.",
        ),
        "serverOverloaded" => (
            FailureCode::RateLimited,
            "OpenAI is busy. Try again in a moment.",
        ),
        "modelNotFound" => (
            FailureCode::ModelMissing,
            "Codex cannot use this model. Choose another model.",
        ),
        _ => (FailureCode::Provider, "Codex stopped with an error."),
    };
    let detail = http::error_text(error);
    let message = if detail.is_empty() {
        message.to_string()
    } else {
        format!("{message} Message: {detail}")
    };
    Failure::new(code, message)
}

fn codex_answer(
    launch: &Launch,
    model: &str,
    prompt: &Prompt,
    stop: Arc<AtomicBool>,
    emit: Emit<'_>,
) -> Outcome<()> {
    let mut codex = Codex::start(launch, stop, ANSWER_TIMEOUT)?;
    codex.require_account()?;
    let thread = codex.call(
        "thread/start",
        json!({
            "model": (!model.is_empty()).then_some(model),
            "modelProvider": "openai",
            "cwd": launch.folder.path(),
            "approvalPolicy": "never",
            "sandbox": "read-only",
            "ephemeral": true,
            "isolatedDynamicTools": true,
            "dynamicTools": [],
            "environments": [],
            "baseInstructions": prompt.system,
            "developerInstructions": "Answer from the message only.",
        }),
    )?;
    // Older versions ignore the isolation request, so no note text is sent
    // until Codex confirms it runs without tools.
    if thread["isolatedDynamicTools"] != true || thread["modelProvider"] != "openai" {
        return Err(Failure::new(
            FailureCode::Provider,
            "This Codex version cannot run without its tools, so nothing was sent. Update Codex, then try again.",
        ));
    }
    let thread_id = thread["thread"]["id"]
        .as_str()
        .ok_or_else(http::unexpected)?;
    codex.call(
        "turn/start",
        json!({
            "threadId": thread_id,
            "input": [{ "type": "text", "text": transcript(prompt) }],
        }),
    )?;
    let mut usage = Usage::default();
    loop {
        let value = codex.notification()?;
        let params = &value["params"];
        match value["method"].as_str().unwrap_or_default() {
            "item/agentMessage/delta" => {
                if let Some(text) = params["delta"].as_str() {
                    emit(Event::Text(text.to_string()))?;
                }
            }
            "thread/tokenUsage/updated" => {
                let total = &params["tokenUsage"]["total"];
                usage.input_tokens = total["inputTokens"].as_u64();
                usage.output_tokens = total["outputTokens"].as_u64();
            }
            "turn/completed" => {
                return match params["turn"]["status"].as_str() {
                    Some("completed") => emit(Event::Done {
                        usage,
                        truncated: false,
                    }),
                    _ => Err(codex_failure(&params["turn"]["error"])),
                };
            }
            _ => {}
        }
    }
}

pub(crate) async fn health(kind: ProviderKind) -> Outcome<Health> {
    let launch = Launch::new(kind)?;
    health_at(launch, kind).await
}

async fn health_at(launch: Launch, kind: ProviderKind) -> Outcome<Health> {
    tauri::async_runtime::spawn_blocking(move || match kind {
        ProviderKind::Codex => codex_health(&launch),
        _ => claude_health(&launch),
    })
    .await
    .map_err(|_| Failure::new(FailureCode::Host, "The check stopped unexpectedly."))?
}

fn claude_health(launch: &Launch) -> Outcome<Health> {
    let output = run_to_end(launch.command(&["auth", "status", "--json"]))?;
    let status: Value = serde_json::from_str(&output).map_err(|_| http::unexpected())?;
    if status["loggedIn"] != true {
        return Err(signed_out(&tool(ProviderKind::ClaudeCode)));
    }
    let detail = match status["subscriptionType"].as_str() {
        Some(plan) => format!("Signed in to Claude ({plan})"),
        None => "Signed in to Claude".to_string(),
    };
    // Claude Code resolves these names to the current model of each family.
    let models = [("opus", "Opus"), ("sonnet", "Sonnet"), ("haiku", "Haiku")]
        .map(|(id, name)| Model {
            id: id.into(),
            name: name.into(),
            remote: true,
        })
        .to_vec();
    Ok(Health { detail, models })
}

fn run_to_end(command: Command) -> Outcome<String> {
    let mut session = Session::start(command, Arc::default(), CHECK_TIMEOUT)?;
    session.close_input();
    let mut output = String::new();
    loop {
        match session.lines.recv_timeout(POLL) {
            Ok(line) => {
                output.push_str(&line);
                output.push('\n');
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(output),
            Err(mpsc::RecvTimeoutError::Timeout) if Instant::now() > session.deadline => {
                return Err(Failure::new(
                    FailureCode::Unreachable,
                    "The command-line tool took too long to answer. Try again.",
                ));
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
    }
}

fn codex_health(launch: &Launch) -> Outcome<Health> {
    let mut codex = Codex::start(launch, Arc::default(), CHECK_TIMEOUT)?;
    let detail = codex.require_account()?;
    let list = codex.call("model/list", json!({}))?;
    let models = list["data"]
        .as_array()
        .ok_or_else(http::unexpected)?
        .iter()
        .filter(|model| model["hidden"] != true)
        .filter_map(|model| {
            let id = model["model"].as_str()?;
            Some(Model {
                id: id.to_string(),
                name: model["displayName"].as_str().unwrap_or(id).to_string(),
                remote: true,
            })
        })
        .collect();
    Ok(Health { detail, models })
}

#[cfg(all(test, unix))]
pub(crate) mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn fake(script: &str) -> (tempfile::TempDir, Launch) {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("tool");
        fs::write(&path, format!("#!/bin/sh\n{script}\n")).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        let launch = Launch::at(path, &["/usr/bin".into(), "/bin".into()]).unwrap();
        (directory, launch)
    }

    fn prompt() -> Prompt {
        Prompt {
            system: "synthetic system".into(),
            turns: vec![super::super::prompt::Turn {
                role: Role::User,
                text: "synthetic question".into(),
            }],
            sources: vec![],
            estimated_tokens: 1,
            output_tokens: 100,
            partial: false,
        }
    }

    fn collect(launch: Launch, kind: ProviderKind) -> Outcome<(String, Usage)> {
        tauri::async_runtime::block_on(async {
            let mut events = start_at(launch, kind, "synthetic-model", &prompt());
            let mut text = String::new();
            loop {
                match events.next().await? {
                    Event::Text(part) => text.push_str(&part),
                    Event::Done { usage, .. } => return Ok((text, usage)),
                }
            }
        })
    }

    #[test]
    fn claude_code_answers_without_tools_and_gets_the_prompt_on_stdin() {
        let (directory, launch) = fake(
            r#"printf '%s\n' "$@" > "$(dirname "$0")/arguments"
cat > "$(dirname "$0")/input"
env > "$(dirname "$0")/environment"
echo '{"type":"system","subtype":"init","tools":[],"mcp_servers":[]}'
echo '{"type":"stream_event","event":{"type":"message_start","message":{"usage":{"input_tokens":3,"cache_read_input_tokens":4}}}}'
echo '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"hidden"}}}'
echo '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello [1]"}}}'
echo '{"type":"stream_event","event":{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}}'
echo '{"type":"result","subtype":"success","is_error":false,"total_cost_usd":0.25}'"#,
        );
        let (text, usage) = collect(launch, ProviderKind::ClaudeCode).unwrap();
        assert_eq!(text, "Hello [1]");
        assert_eq!(
            usage,
            Usage {
                input_tokens: Some(7),
                output_tokens: Some(5),
                cost: Some(0.25)
            }
        );
        let read = |name: &str| fs::read_to_string(directory.path().join(name)).unwrap();
        assert_eq!(read("input"), "synthetic question");
        let arguments = read("arguments");
        assert!(arguments.contains("--tools\n\n"));
        assert!(!arguments.contains("synthetic question"));
        assert!(!read("environment").contains("ANTHROPIC_API_KEY"));
    }

    /// Uses the signed-in account of the person who runs it.
    #[test]
    #[ignore = "needs an installed and signed-in Claude Code"]
    fn installed_claude_code_answers_without_tools() {
        let mut prompt = prompt();
        prompt.system = "Answer with one word.".into();
        prompt.turns[0].text = "Which color is a ripe synthetic banana?".into();
        let text = tauri::async_runtime::block_on(async {
            health(ProviderKind::ClaudeCode).await.unwrap();
            let mut events = start(ProviderKind::ClaudeCode, "haiku", &prompt).unwrap();
            let mut text = String::new();
            loop {
                match events.next().await.unwrap() {
                    Event::Text(part) => text.push_str(&part),
                    Event::Done { .. } => return text,
                }
            }
        });
        assert!(text.to_lowercase().contains("yellow"), "{text}");
    }

    #[test]
    fn claude_code_is_stopped_when_it_reports_tools() {
        let (_directory, launch) = fake(
            r#"echo '{"type":"system","subtype":"init","tools":["Bash"],"mcp_servers":[]}'
sleep 30"#,
        );
        let started = Instant::now();
        let failure = collect(launch, ProviderKind::ClaudeCode).unwrap_err();
        assert!(failure.message.contains("tools"));
        assert!(started.elapsed() < Duration::from_secs(10));
    }

    #[test]
    fn dropping_the_events_stops_the_tool() {
        let (directory, launch) = fake(
            r#"echo $$ > "$(dirname "$0")/pid"
echo '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"x"}}}'
sleep 30"#,
        );
        let mut events = start_at(launch, ProviderKind::ClaudeCode, "", &prompt());
        tauri::async_runtime::block_on(events.next()).unwrap();
        let pid = fs::read_to_string(directory.path().join("pid")).unwrap();
        drop(events);
        let deadline = Instant::now() + Duration::from_secs(10);
        while Command::new("kill")
            .args(["-0", pid.trim()])
            .stderr(Stdio::null())
            .status()
            .unwrap()
            .success()
        {
            assert!(Instant::now() < deadline, "the tool kept running");
            std::thread::sleep(POLL);
        }
    }

    const CODEX: &str = r#"log="$(dirname "$0")/requests"
while read -r line; do
  echo "$line" >> "$log"
  case "$line" in
    *'"initialize"'*) echo '{"id":1,"result":{}}' ;;
    *'"account/read"'*) echo '{"id":2,"result":{"requiresOpenaiAuth":true,"account":ACCOUNT}}' ;;
    *'"model/list"'*) echo '{"id":3,"result":{"data":[{"model":"m1","displayName":"M1","hidden":false},{"model":"m2","displayName":"M2","hidden":true}]}}' ;;
    *'"thread/start"'*) echo '{"id":3,"result":{"isolatedDynamicTools":ISOLATED,"modelProvider":"openai","thread":{"id":"t"}}}' ;;
    *'"turn/start"'*)
      echo '{"method":"item/agentMessage/delta","params":{"delta":"Early "}}'
      echo '{"id":4,"result":{}}'
      TURN
      echo '{"method":"thread/tokenUsage/updated","params":{"tokenUsage":{"total":{"inputTokens":9,"outputTokens":2}}}}'
      echo '{"method":"turn/completed","params":{"turn":{"status":"completed"}}}' ;;
  esac
done"#;

    fn codex(account: &str, isolated: &str, turn: &str) -> (tempfile::TempDir, Launch) {
        fake(
            &CODEX
                .replace("ACCOUNT", account)
                .replace("ISOLATED", isolated)
                .replace("TURN", turn),
        )
    }

    const CHATGPT: &str = r#"{"type":"chatgpt","planType":"plus","email":null}"#;

    #[test]
    fn codex_streams_an_answer_and_lists_visible_models() {
        let delta = r#"echo '{"method":"item/agentMessage/delta","params":{"delta":"answer"}}'"#;
        let (_directory, launch) = codex(CHATGPT, "true", delta);
        let (text, usage) = collect(launch, ProviderKind::Codex).unwrap();
        assert_eq!(text, "Early answer");
        assert_eq!(
            (usage.input_tokens, usage.output_tokens),
            (Some(9), Some(2))
        );

        let (_directory, launch) = codex(CHATGPT, "true", ":");
        let health =
            tauri::async_runtime::block_on(health_at(launch, ProviderKind::Codex)).unwrap();
        assert_eq!(health.detail, "Signed in with ChatGPT (plus)");
        assert_eq!(health.models.len(), 1);
    }

    #[test]
    fn codex_gets_no_note_text_unless_it_confirms_isolation() {
        let (directory, launch) = codex(CHATGPT, "false", ":");
        let failure = collect(launch, ProviderKind::Codex).unwrap_err();
        assert!(failure.message.contains("nothing was sent"));
        let requests = fs::read_to_string(directory.path().join("requests")).unwrap();
        assert!(!requests.contains("synthetic question"));
    }

    #[test]
    fn codex_requests_for_approval_end_the_run_and_sign_out_is_explained() {
        let ask =
            r#"echo '{"id":99,"method":"item/commandExecution/requestApproval","params":{}}'"#;
        let (_directory, launch) = codex(CHATGPT, "true", ask);
        let failure = collect(launch, ProviderKind::Codex).unwrap_err();
        assert!(failure.message.contains("more than answer"));

        let (_directory, launch) = codex("null", "true", ":");
        let failure = collect(launch, ProviderKind::Codex).unwrap_err();
        assert_eq!(failure.code, FailureCode::SignInRequired);
        assert!(failure.message.contains("codex login"));
    }

    #[test]
    fn a_missing_tool_is_reported_as_not_installed() {
        let empty = tempfile::tempdir().unwrap();
        let failure = find(&tool(ProviderKind::Codex), &[empty.path().into()]).unwrap_err();
        assert!(failure.message.contains("not installed"));
        assert_eq!(
            find(&tool(ProviderKind::Codex), &["/".into()])
                .unwrap_err()
                .code,
            FailureCode::Unreachable
        );
    }
}
