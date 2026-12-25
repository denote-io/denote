use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager, Runtime, ipc::Channel};

use super::{
    CAPABILITY, RUNS, app_data,
    config::{Consent, Destination, Provider, VaultSettings, covers},
    failure::{Failure, FailureCode, Outcome},
    index::{self, IndexStatus, IndexedNote},
    prompt::{self, Material, Prompt, Question, Scope, Source},
    proposals::{self, Approved, Change},
    providers::{Connection, Health, Usage},
    store::{Kind, Store},
    store_gate, vault_scope,
};
use crate::{
    error::{AppError, AppResult},
    models::FileEncoding,
    plugins::PluginManager,
    sensitive::scoped,
    vault,
};

const MAX_PROVIDERS: usize = 20;
const MAX_CHAT_BYTES: usize = 8 * 1024 * 1024;
const EMBED_BATCH: usize = 32;

/// Failures the panel explains itself, kept apart from host errors.
#[derive(Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub(crate) enum Reply<T> {
    Done { value: T },
    Failed { failure: Failure },
}

impl<T> From<Outcome<T>> for Reply<T> {
    fn from(outcome: Outcome<T>) -> Self {
        match outcome {
            Ok(value) => Self::Done { value },
            Err(failure) => Self::Failed { failure },
        }
    }
}

struct Context<R: Runtime> {
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
}

struct Session<'a> {
    db_path: &'a Path,
    app_data: &'a Path,
    root: &'a Path,
    key: Option<&'a [u8; 32]>,
    store: Store,
}

impl Session<'_> {
    fn providers(&self) -> AppResult<Vec<Provider>> {
        Ok(Store::global(self.app_data)?
            .get(Kind::Providers, "all")?
            .unwrap_or_default())
    }

    fn settings(&self) -> AppResult<VaultSettings> {
        Ok(self.store.get(Kind::Settings, "vault")?.unwrap_or_default())
    }

    fn save_settings(&self, settings: &VaultSettings) -> AppResult<()> {
        self.store.put(Kind::Settings, "vault", settings)
    }
}

impl<R: Runtime> Context<R> {
    fn new(app: AppHandle<R>, plugin_id: String, workspace_scope: String) -> Self {
        Self {
            app,
            plugin_id,
            workspace_scope,
        }
    }

    /// Opens the assistant data of the active, unlocked vault.
    async fn with<T: Send + 'static>(
        &self,
        operation: impl FnOnce(&Session<'_>) -> AppResult<T> + Send + 'static,
    ) -> AppResult<T> {
        let manager = self.manager();
        let plugin_id = self.plugin_id.clone();
        scoped(
            self.app.clone(),
            self.plugin_id.clone(),
            self.workspace_scope.clone(),
            CAPABILITY,
            move |state, root, key| {
                let _gate = store_gate();
                manager.enabled_permission(&plugin_id, CAPABILITY)?;
                let app_data = app_data(state);
                let scope = vault_scope(&state.db_path, root)?;
                operation(&Session {
                    db_path: &state.db_path,
                    app_data,
                    root,
                    key,
                    store: Store::open(app_data, &scope, key)?,
                })
            },
        )
        .await
    }

    fn manager(&self) -> PluginManager {
        self.app.state::<PluginManager>().inner().clone()
    }

    async fn secret(&self, provider: &Provider) -> AppResult<Option<String>> {
        if !provider.has_key {
            return Ok(None);
        }
        let (manager, plugin_id, id) =
            (self.manager(), self.plugin_id.clone(), provider.id.clone());
        blocking(move || manager.assistant_secret_get(&plugin_id, &id)).await
    }

    async fn provider(&self, id: &str) -> Outcome<(Provider, Option<String>)> {
        let id = id.to_string();
        let provider = self
            .with(move |session| {
                Ok(session
                    .providers()?
                    .into_iter()
                    .find(|provider| provider.id == id))
            })
            .await?
            .ok_or_else(no_provider)?;
        let key = self.secret(&provider).await?;
        Ok((provider, key))
    }
}

async fn blocking<T: Send + 'static>(
    operation: impl FnOnce() -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    tauri::async_runtime::spawn_blocking(operation)
        .await
        .map_err(|_| AppError::State("The assistant stopped unexpectedly.".into()))?
}

fn no_provider() -> Failure {
    Failure::new(
        FailureCode::NoProvider,
        "Choose a provider and a model in the assistant settings.",
    )
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AssistantState {
    providers: Vec<ProviderView>,
    settings: VaultSettings,
    encrypted: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProviderView {
    #[serde(flatten)]
    provider: Provider,
    destination: Destination,
    consented: bool,
}

fn state_of(session: &Session<'_>) -> AppResult<AssistantState> {
    let settings = session.settings()?;
    let encrypted = session.key.is_some();
    Ok(AssistantState {
        providers: session
            .providers()?
            .into_iter()
            .map(|provider| {
                let destination = provider.destination();
                ProviderView {
                    consented: settings.has_consent(&provider, &destination, encrypted),
                    destination,
                    provider,
                }
            })
            .collect(),
        settings,
        encrypted,
    })
}

#[tauri::command]
pub(crate) async fn assistant_state<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
) -> AppResult<AssistantState> {
    Context::new(app, plugin_id, workspace_scope)
        .with(state_of)
        .await
}

/// Saves a provider. An empty `api_key` removes the saved key. A key never
/// follows a provider to another address.
#[tauri::command]
pub(crate) async fn assistant_save_provider<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    provider: Provider,
    api_key: Option<String>,
) -> AppResult<AssistantState> {
    let context = Context::new(app, plugin_id, workspace_scope);
    let api_key = api_key.map(|key| zeroize::Zeroizing::new(key.trim().to_string()));
    if let Some(key) = &api_key
        && (key.len() > 4_096 || !key.bytes().all(|byte| byte.is_ascii_graphic()))
    {
        return Err(AppError::InvalidData(
            "The API key contains characters that cannot be used.".into(),
        ));
    }
    let mut provider = provider.normalized()?;
    if provider.kind.is_cli() && api_key.is_some() {
        return Err(AppError::InvalidData(
            "This provider uses its own sign-in and takes no API key.".into(),
        ));
    }
    let (manager, plugin_id) = (context.manager(), context.plugin_id.clone());
    context
        .with(move |session| {
            let mut providers = session.providers()?;
            let position = providers.iter().position(|saved| saved.id == provider.id);
            let kept = position.is_some_and(|position| {
                let saved = &providers[position];
                saved.has_key && saved.kind == provider.kind && saved.base_url == provider.base_url
            });
            provider.has_key = match &api_key {
                Some(key) if !key.is_empty() => {
                    manager.assistant_secret_set(&plugin_id, &provider.id, key)?;
                    true
                }
                None if kept => true,
                _ => {
                    if position.is_some_and(|position| providers[position].has_key) {
                        manager.assistant_secret_delete(&plugin_id, &provider.id)?;
                    }
                    false
                }
            };
            match position {
                Some(position) => providers[position] = provider,
                None if providers.len() >= MAX_PROVIDERS => {
                    return Err(AppError::InvalidData(
                        "Remove a provider before adding another.".into(),
                    ));
                }
                None => providers.push(provider),
            }
            Store::global(session.app_data)?.put(Kind::Providers, "all", &providers)?;
            state_of(session)
        })
        .await
}

#[tauri::command]
pub(crate) async fn assistant_remove_provider<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    provider_id: String,
) -> AppResult<AssistantState> {
    let context = Context::new(app, plugin_id, workspace_scope);
    let (manager, plugin_id) = (context.manager(), context.plugin_id.clone());
    context
        .with(move |session| {
            let mut providers = session.providers()?;
            let Some(position) = providers.iter().position(|saved| saved.id == provider_id) else {
                return state_of(session);
            };
            if providers[position].has_key {
                manager.assistant_secret_delete(&plugin_id, &provider_id)?;
            }
            providers.remove(position);
            Store::global(session.app_data)?.put(Kind::Providers, "all", &providers)?;
            let mut settings = session.settings()?;
            settings.consents.remove(&provider_id);
            if settings.provider_id.as_ref() == Some(&provider_id) {
                settings.provider_id = None;
                settings.model.clear();
            }
            if settings
                .embedding
                .as_ref()
                .is_some_and(|embedding| embedding.provider_id == provider_id)
            {
                settings.embedding = None;
            }
            session.save_settings(&settings)?;
            state_of(session)
        })
        .await
}

#[tauri::command]
pub(crate) async fn assistant_save_settings<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    settings: VaultSettings,
) -> AppResult<AssistantState> {
    let mut settings = settings.normalized()?;
    Context::new(app, plugin_id, workspace_scope)
        .with(move |session| {
            let providers = session.providers()?;
            let find = |id: &str| providers.iter().find(|provider| provider.id == id);
            if settings
                .provider_id
                .as_deref()
                .is_some_and(|id| find(id).is_none())
            {
                return Err(AppError::InvalidData("That provider was removed.".into()));
            }
            if let Some(embedding) = &settings.embedding
                && !find(&embedding.provider_id).is_some_and(Provider::is_loopback)
            {
                return Err(AppError::InvalidData(
                    "Embeddings need a model server on this computer.".into(),
                ));
            }
            // Consent changes only through its own command.
            settings.consents = session.settings()?.consents;
            session.save_settings(&settings)?;
            state_of(session)
        })
        .await
}

#[tauri::command]
pub(crate) async fn assistant_check_provider<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    provider_id: String,
) -> AppResult<Reply<Health>> {
    let context = Context::new(app, plugin_id.clone(), workspace_scope);
    let run_id = uuid::Uuid::new_v4().to_string();
    Ok(RUNS
        .cancellable(&plugin_id, &run_id, async move {
            let (provider, key) = context.provider(&provider_id).await?;
            Connection {
                provider: &provider,
                key: key.as_deref(),
            }
            .health()
            .await
        })
        .await
        .into())
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub(crate) enum AskEvent {
    Indexing { done: usize, total: usize },
    Sources { sources: Vec<Source> },
    Text { text: String },
}

struct Prepared {
    provider: Provider,
    key: Option<String>,
    model: String,
    destination: Destination,
    consented: bool,
    prompt: Prompt,
    notice: Option<String>,
}

fn collect(session: &Session<'_>, question: &Question) -> Outcome<(Material, usize)> {
    let settings = session.settings()?;
    let indexed = |path: &str, title: &str, content: &str, first_line: usize| {
        let mut chunks = index::chunk_note(content);
        for chunk in &mut chunks {
            chunk.start_line += first_line - 1;
            chunk.end_line += first_line - 1;
        }
        IndexedNote {
            path: path.to_string(),
            title: title.to_string(),
            modified: 0,
            size: 0,
            embedding: None,
            chunks,
        }
    };
    let title = |path: &str| {
        let name = path.rsplit('/').next().unwrap_or(path);
        name.rsplit_once('.')
            .map_or(name, |(stem, _)| stem)
            .to_string()
    };
    Ok(match &question.scope {
        Scope::Note { path } => {
            prompt::refuse_excluded(&settings, path)?;
            let note = vault::read_note_without_recording(
                session.db_path,
                &session.root.to_string_lossy(),
                path,
                session.key,
            )?;
            if note.encoding != FileEncoding::Utf8 {
                return Err(Failure::new(
                    FailureCode::NoContent,
                    "Only text notes can be used.",
                ));
            }
            let title = title(path);
            (
                Material {
                    whole: vec![prompt::whole_note(path, &title, &note.content)],
                    notes: vec![indexed(path, &title, &note.content, 1)],
                },
                0,
            )
        }
        Scope::Selection {
            path,
            text,
            start_line,
        } => {
            prompt::refuse_excluded(&settings, path)?;
            let title = title(path);
            let first = (*start_line).max(1);
            let mut source = prompt::whole_note(path, &title, text);
            source.start_line = first;
            source.end_line += first - 1;
            (
                Material {
                    whole: vec![source],
                    notes: vec![indexed(path, &title, text, first)],
                },
                0,
            )
        }
        Scope::Paths { paths } => {
            let notes = index::read_chosen(
                session.db_path,
                session.root,
                |path| {
                    !settings.is_excluded(path) && paths.iter().any(|chosen| covers(chosen, path))
                },
                session.key,
            )?;
            (
                Material {
                    whole: notes
                        .iter()
                        .map(|(path, title, content)| prompt::whole_note(path, title, content))
                        .collect(),
                    notes: notes
                        .iter()
                        .map(|(path, title, content)| indexed(path, title, content, 1))
                        .collect(),
                },
                0,
            )
        }
        Scope::Vault => {
            let (notes, skipped) = index::refresh(
                &session.store,
                &settings,
                session.db_path,
                session.root,
                session.key,
            )?;
            (
                Material {
                    whole: Vec::new(),
                    notes,
                },
                skipped,
            )
        }
    })
}

/// Fills in missing vectors with the local embedding model. Finished batches
/// are saved, so stopping keeps the work done so far.
async fn embed_notes<R: Runtime>(
    context: &Context<R>,
    settings: &VaultSettings,
    notes: &mut [IndexedNote],
    progress: &(dyn Fn(usize, usize) + Sync),
) -> Outcome<Option<(Provider, Option<String>, String)>> {
    let Some(choice) = &settings.embedding else {
        return Ok(None);
    };
    let (provider, key) = context.provider(&choice.provider_id).await?;
    let connection = Connection {
        provider: &provider,
        key: key.as_deref(),
    };
    if connection.destination(&choice.model).await?.remote {
        return Err(Failure::new(
            FailureCode::ConsentRequired,
            "The embedding model does not run on this computer.",
        ));
    }
    let tag = format!("{} {} {}", provider.id, provider.base_url, choice.model);
    let pending: Vec<usize> = (0..notes.len())
        .filter(|index| notes[*index].embedding.as_ref() != Some(&tag))
        .collect();
    let total: usize = pending.iter().map(|index| notes[*index].chunks.len()).sum();
    let mut done = 0;
    let mut group = Vec::new();
    let mut size = 0;
    for (position, note_index) in pending.iter().enumerate() {
        group.push(*note_index);
        size += notes[*note_index].chunks.len();
        if size < EMBED_BATCH && position + 1 < pending.len() {
            continue;
        }
        progress(done, total);
        let texts: Vec<String> = group
            .iter()
            .flat_map(|index| {
                let note = &notes[*index];
                note.chunks
                    .iter()
                    .map(move |chunk| format!("{}\n{}\n{}", note.title, chunk.heading, chunk.text))
            })
            .collect();
        let mut vectors = Vec::with_capacity(texts.len());
        for batch in texts.chunks(EMBED_BATCH) {
            vectors.extend(connection.embed(&choice.model, batch).await?);
        }
        let mut vectors = vectors.into_iter();
        let mut finished = Vec::new();
        for index in group.drain(..) {
            let note = &mut notes[index];
            for chunk in &mut note.chunks {
                chunk.vector = vectors
                    .next()
                    .and_then(|vector| index::pack_vector(&vector));
            }
            note.embedding = Some(tag.clone());
            finished.push(note.clone());
        }
        context
            .with(move |session| {
                session.store.batch(|| {
                    finished
                        .iter()
                        .try_for_each(|note| session.store.put(Kind::Document, &note.path, note))
                })
            })
            .await?;
        done += size;
        size = 0;
    }
    if total > 0 {
        progress(total, total);
    }
    Ok(Some((provider, key, choice.model.clone())))
}

async fn embed_question<R: Runtime>(
    context: &Context<R>,
    settings: &VaultSettings,
    notes: &mut [IndexedNote],
    text: &str,
    progress: &(dyn Fn(usize, usize) + Sync),
) -> Outcome<Option<String>> {
    let Some((provider, key, model)) = embed_notes(context, settings, notes, progress).await?
    else {
        return Ok(None);
    };
    let vectors = Connection {
        provider: &provider,
        key: key.as_deref(),
    }
    .embed(&model, &[text.to_string()])
    .await?;
    Ok(vectors
        .first()
        .and_then(|vector| index::pack_vector(vector)))
}

async fn prepare<R: Runtime>(
    context: &Context<R>,
    question: Question,
    progress: &(dyn Fn(usize, usize) + Sync),
) -> Outcome<Prepared> {
    prompt::validate(&question)?;
    let (settings, encrypted) = context
        .with(|session| Ok((session.settings()?, session.key.is_some())))
        .await?;
    let id = settings.provider_id.clone().ok_or_else(no_provider)?;
    let (provider, key) = context.provider(&id).await?;
    let model = settings.model.clone();
    if model.is_empty() && !provider.kind.is_cli() {
        return Err(Failure::new(
            FailureCode::ModelMissing,
            format!("Choose a model for {}.", provider.name),
        ));
    }
    refuse_cli_for_encrypted(&provider, encrypted)?;
    let destination = Connection {
        provider: &provider,
        key: key.as_deref(),
    }
    .destination(&model)
    .await?;
    let consented = settings.has_consent(&provider, &destination, encrypted);

    let asked = question.clone();
    let (mut material, _) = context
        .with(move |session| Ok(collect(session, &asked)))
        .await??;
    let mut notice = None;
    let mut query_vector = None;
    if matches!(question.scope, Scope::Vault) {
        match embed_question(
            context,
            &settings,
            &mut material.notes,
            &question.text,
            progress,
        )
        .await
        {
            Ok(vector) => query_vector = vector,
            Err(failure) => {
                notice = Some(format!(
                    "Notes were found by words only, because the embedding model did not work. {}",
                    failure.message
                ));
            }
        }
    }
    let prompt = prompt::build(&provider, &question, material, query_vector.as_deref())?;
    Ok(Prepared {
        provider,
        key,
        model,
        destination,
        consented,
        prompt,
        notice,
    })
}

fn refuse_cli_for_encrypted(provider: &Provider, encrypted: bool) -> Outcome<()> {
    if encrypted && provider.kind.is_cli() {
        return Err(Failure::new(
            FailureCode::Provider,
            format!(
                "{} runs outside Denote and may keep its own files, so it cannot be used with an encrypted vault. Choose another provider.",
                provider.name
            ),
        ));
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Preview {
    destination: Destination,
    consented: bool,
    sources: Vec<Source>,
    estimated_tokens: u32,
    model: String,
}

/// Shows where a question would go and which notes would go with it. Nothing
/// leaves this computer.
#[tauri::command]
pub(crate) async fn assistant_preview<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    run_id: String,
    question: Question,
    on_event: Channel<AskEvent>,
) -> AppResult<Reply<Preview>> {
    let context = Context::new(app, plugin_id.clone(), workspace_scope);
    Ok(RUNS
        .cancellable(&plugin_id, &run_id, async move {
            let prepared = prepare(&context, question, &report(&on_event)).await?;
            Ok(Preview {
                destination: prepared.destination,
                consented: prepared.consented,
                sources: prepared.prompt.sources,
                estimated_tokens: prepared.prompt.estimated_tokens,
                model: prepared.model,
            })
        })
        .await
        .into())
}

fn report(channel: &Channel<AskEvent>) -> impl Fn(usize, usize) + Sync + use<> {
    let channel = channel.clone();
    move |done, total| {
        let _ = channel.send(AskEvent::Indexing { done, total });
    }
}

/// Records the user's decision for exactly the destination they were shown.
#[tauri::command]
pub(crate) async fn assistant_set_consent<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    provider_id: String,
    endpoint: Option<String>,
) -> AppResult<AssistantState> {
    Context::new(app, plugin_id, workspace_scope)
        .with(move |session| {
            let mut settings = session.settings()?;
            match endpoint {
                Some(endpoint) => {
                    let providers = session.providers()?;
                    let provider = providers
                        .iter()
                        .find(|provider| provider.id == provider_id)
                        .ok_or_else(|| {
                            AppError::InvalidData("That provider was removed.".into())
                        })?;
                    let encrypted = session.key.is_some();
                    refuse_cli_for_encrypted(provider, encrypted)
                        .map_err(|failure| AppError::InvalidData(failure.message))?;
                    settings.consents.insert(
                        provider_id,
                        Consent {
                            endpoint,
                            encrypted,
                        },
                    );
                }
                None => {
                    settings.consents.remove(&provider_id);
                }
            }
            session.save_settings(&settings)?;
            state_of(session)
        })
        .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Answer {
    text: String,
    sources: Vec<Source>,
    usage: Usage,
    model: String,
    destination: Destination,
    truncated: bool,
    partial: bool,
    notice: Option<String>,
}

async fn answer<R: Runtime>(
    context: &Context<R>,
    question: Question,
    on_event: Channel<AskEvent>,
) -> Outcome<Answer> {
    let prepared = prepare(context, question, &report(&on_event)).await?;
    if !prepared.consented {
        return Err(Failure::new(
            FailureCode::ConsentRequired,
            format!(
                "Allow {} to receive notes from this vault first.",
                prepared.provider.name
            ),
        ));
    }
    let _ = on_event.send(AskEvent::Sources {
        sources: prepared.prompt.sources.clone(),
    });
    let channel = on_event.clone();
    let completion = Connection {
        provider: &prepared.provider,
        key: prepared.key.as_deref(),
    }
    .chat(
        &prepared.model,
        &prepared.prompt,
        Box::new(move |text| {
            let _ = channel.send(AskEvent::Text {
                text: text.to_string(),
            });
        }),
    )
    .await?;
    Ok(Answer {
        text: completion.text,
        sources: prepared.prompt.sources,
        usage: completion.usage,
        model: prepared.model,
        destination: prepared.destination,
        truncated: completion.truncated,
        partial: prepared.prompt.partial,
        notice: prepared.notice,
    })
}

#[tauri::command]
pub(crate) async fn assistant_ask<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    run_id: String,
    question: Question,
    on_event: Channel<AskEvent>,
) -> AppResult<Reply<Answer>> {
    let context = Context::new(app, plugin_id.clone(), workspace_scope);
    Ok(RUNS
        .cancellable(&plugin_id, &run_id, async move {
            answer(&context, question, on_event).await
        })
        .await
        .into())
}

#[tauri::command]
pub(crate) fn assistant_cancel(plugin_id: String, run_id: String) {
    RUNS.cancel_run(&plugin_id, &run_id);
}

/// Updates the index now, including vectors when an embedding model is set.
#[tauri::command]
pub(crate) async fn assistant_update_index<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    run_id: String,
    on_event: Channel<AskEvent>,
) -> AppResult<Reply<IndexStatus>> {
    let context = Context::new(app, plugin_id.clone(), workspace_scope);
    Ok(RUNS
        .cancellable(&plugin_id, &run_id, async move {
            let (settings, mut notes, skipped) = context
                .with(|session| {
                    let settings = session.settings()?;
                    let (notes, skipped) = index::refresh(
                        &session.store,
                        &settings,
                        session.db_path,
                        session.root,
                        session.key,
                    )?;
                    Ok((settings, notes, skipped))
                })
                .await?;
            embed_notes(&context, &settings, &mut notes, &report(&on_event)).await?;
            Ok(index::status(&notes, skipped))
        })
        .await
        .into())
}

#[tauri::command]
pub(crate) async fn assistant_clear_index<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
) -> AppResult<()> {
    Context::new(app, plugin_id, workspace_scope)
        .with(|session| session.store.clear(Kind::Document))
        .await
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Chat {
    id: String,
    title: String,
    updated_at: String,
    messages: Vec<Value>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ChatSummary {
    id: String,
    title: String,
    updated_at: String,
}

#[tauri::command]
pub(crate) async fn assistant_chats<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
) -> AppResult<Vec<ChatSummary>> {
    Context::new(app, plugin_id, workspace_scope)
        .with(|session| {
            let mut chats: Vec<ChatSummary> = session.store.list(Kind::Chat)?;
            chats.sort_by(|left, right| right.updated_at.cmp(&left.updated_at));
            Ok(chats)
        })
        .await
}

#[tauri::command]
pub(crate) async fn assistant_load_chat<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    chat_id: String,
) -> AppResult<Chat> {
    Context::new(app, plugin_id, workspace_scope)
        .with(move |session| {
            session
                .store
                .get(Kind::Chat, &chat_id)?
                .ok_or_else(|| AppError::NotFound("This chat was deleted.".into()))
        })
        .await
}

#[tauri::command]
pub(crate) async fn assistant_save_chat<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    chat_id: String,
    title: String,
    messages: Vec<Value>,
) -> AppResult<ChatSummary> {
    let id = uuid::Uuid::parse_str(&chat_id)
        .map_err(|_| AppError::InvalidData("The chat identifier is invalid.".into()))?
        .to_string();
    let size: usize = messages
        .iter()
        .map(|message| message.to_string().len())
        .sum();
    if size > MAX_CHAT_BYTES {
        return Err(AppError::InvalidData(
            "This chat is too long to save. Start a new one.".into(),
        ));
    }
    let chat = Chat {
        id,
        title: title.trim().chars().take(120).collect(),
        updated_at: crate::db::now(),
        messages,
    };
    Context::new(app, plugin_id, workspace_scope)
        .with(move |session| {
            session.store.put(Kind::Chat, &chat.id, &chat)?;
            Ok(ChatSummary {
                id: chat.id,
                title: chat.title,
                updated_at: chat.updated_at,
            })
        })
        .await
}

/// Deletes one chat, or every chat of this vault without an identifier.
#[tauri::command]
pub(crate) async fn assistant_delete_chats<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    chat_id: Option<String>,
) -> AppResult<()> {
    Context::new(app, plugin_id, workspace_scope)
        .with(move |session| match chat_id {
            Some(id) => session.store.delete(Kind::Chat, &id),
            None => session.store.clear(Kind::Chat),
        })
        .await
}

#[tauri::command]
pub(crate) async fn assistant_review_changes<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    answer: String,
    source_paths: Vec<String>,
) -> AppResult<Vec<Change>> {
    Context::new(app, plugin_id, workspace_scope)
        .with(move |session| {
            let settings = session.settings()?;
            let allowed: Vec<String> = source_paths
                .into_iter()
                .filter(|path| !settings.is_excluded(path))
                .collect();
            proposals::review(
                &answer,
                &allowed,
                session.db_path,
                session.root,
                session.key,
            )
        })
        .await
}

/// Writes one change the user approved.
#[tauri::command]
pub(crate) async fn assistant_apply_change<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    change: Approved,
) -> AppResult<String> {
    Context::new(app, plugin_id, workspace_scope)
        .with(move |session| proposals::apply(change, session.db_path, session.root, session.key))
        .await
}

#[cfg(test)]
pub(super) mod test_access {
    use super::*;

    /// Asks without the shared run registry, which other tests clear.
    pub(crate) fn ask<R: Runtime>(
        app: &AppHandle<R>,
        vault: &Path,
        question: Value,
    ) -> Outcome<(String, Vec<Source>, Option<String>)> {
        let context = Context::new(
            app.clone(),
            "synthetic.assistant".into(),
            vault.to_string_lossy().into_owned(),
        );
        let question = serde_json::from_value(question).unwrap();
        tauri::async_runtime::block_on(answer(&context, question, Channel::new(|_| Ok(()))))
            .map(|answer| (answer.text, answer.sources, answer.notice))
    }
}
