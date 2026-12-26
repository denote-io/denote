import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { api, errorMessage } from "../lib/api";
import {
  chatMarkdown, chatTitle, citationParts, scopeLabel, sourceLabel, usageLabel, withoutChangeBlocks,
  type AssistantChatSummary, type AssistantFailureCode, type AssistantMessage, type AssistantMode, type AssistantScope,
  type AssistantSelection, type AssistantSource, type AssistantState, type UsableChange,
} from "../lib/assistant";
import type { AssistantSession } from "../lib/assistantSession";
import { AssistantChanges } from "./AssistantChanges";
import { AssistantSettings, DestinationBadge } from "./AssistantSettings";
import { PluginMarkdown } from "./PluginGuide";
import { SensitiveToolPanel } from "./SensitiveToolPanel";
import "./SensitiveTools.css";
import "./AssistantPanel.css";

type ScopeType = AssistantScope["type"];

/** What a command asked the panel to prepare. */
export interface AssistantRequest {
  id: number;
  scope: ScopeType;
  mode: AssistantMode;
}

export interface AssistantPanelProps {
  session: AssistantSession;
  request: AssistantRequest | null;
  /** The open Markdown note, if any. */
  notePath: string | null;
  /** Vault paths that can be chosen; folders end with a slash. */
  entries: readonly string[];
  readSelection: () => AssistantSelection | null;
  /** Saves open notes so the assistant reads what the user sees. */
  saveNotes: () => Promise<boolean>;
  onOpenSource: (source: AssistantSource) => Promise<void>;
  onApplyChange: (change: UsableChange) => Promise<void>;
  onSaveAsNote: (title: string, markdown: string) => Promise<string>;
  onClose: () => void;
}

const SETTINGS_FAILURES: readonly AssistantFailureCode[] = [
  "no-provider", "unreachable", "model-missing", "sign-in-required", "context-too-large", "no-content",
];
const MAX_CHOICES = 40;
/** Closer to the end than this, the view follows a growing answer. */
const FOLLOW_DISTANCE = 160;

function Sources({ sources, onOpen }: { sources: readonly AssistantSource[]; onOpen: (source: AssistantSource) => void }) {
  if (!sources.length) return null;
  return <details>
    <summary>{sources.length === 1 ? "1 source" : `${sources.length} sources`}</summary>
    <ol className="assistant-sources">
      {sources.map((source, index) => <li key={index}>
        <button type="button" className="assistant-link" onClick={() => onOpen(source)}>{sourceLabel(source)}</button>
      </li>)}
    </ol>
  </details>;
}

function Answer({ text, sources, onOpen }: {
  text: string; sources: readonly AssistantSource[]; onOpen: (source: AssistantSource) => void;
}) {
  return <PluginMarkdown markdown={text} renderText={(value) => citationParts(value, sources).map((part, index) =>
    typeof part === "string" ? part : <button key={index} type="button" className="assistant-citation"
      aria-label={`Open source ${part.number}: ${sourceLabel(part.source)}`} title={sourceLabel(part.source)}
      onClick={() => onOpen(part.source)}>{part.number}</button>)} />;
}

function PathPicker({ entries, chosen, onChange }: {
  entries: readonly string[]; chosen: readonly string[]; onChange: (paths: string[]) => void;
}) {
  const [filter, setFilter] = useState("");
  const matches = useMemo(() => {
    const wanted = filter.trim().toLowerCase();
    return entries.filter((path) => !chosen.includes(path) && path.toLowerCase().includes(wanted));
  }, [chosen, entries, filter]);
  const option = (path: string, checked: boolean) => <label key={path} className="sensitive-tool__check">
    <input type="checkbox" checked={checked}
      onChange={() => onChange(checked ? chosen.filter((item) => item !== path) : [...chosen, path])} />
    <span>{path}</span>
  </label>;
  return <fieldset className="assistant-picker">
    <legend>Files and folders</legend>
    <input type="search" aria-label="Filter files and folders" placeholder="Filter" value={filter} onChange={(event) => setFilter(event.target.value)} />
    <div className="assistant-picker__list">
      {chosen.map((path) => option(path, true))}
      {matches.slice(0, MAX_CHOICES).map((path) => option(path, false))}
    </div>
    {matches.length > MAX_CHOICES ? <p className="authoring-muted">{matches.length - MAX_CHOICES} more. Use the filter to find them.</p> : null}
  </fieldset>;
}

export function AssistantPanel(props: AssistantPanelProps) {
  const { session, request, notePath, entries, readSelection, saveNotes, onOpenSource, onApplyChange, onSaveAsNote, onClose } = props;
  const { pluginId, workspaceScope } = session;
  const { messages, run, failure, pending, changes } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [view, setView] = useState<"chat" | "history" | "settings">("chat");
  const [state, setState] = useState<AssistantState | null>(null);
  const [chats, setChats] = useState<AssistantChatSummary[] | null>(null);
  const [scopeType, setScopeType] = useState<ScopeType>(notePath ? "note" : "vault");
  const [mode, setMode] = useState<AssistantMode>("answer");
  const [selection, setSelection] = useState<AssistantSelection | null>(null);
  const [paths, setPaths] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const composer = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const handledRequest = useRef(0);
  const hintId = useId();

  const attempt = useCallback(async (operation: () => Promise<string | void>) => {
    setError(""); setNotice("");
    try { setNotice(await operation() ?? ""); }
    catch (caught) { setError(errorMessage(caught)); }
  }, []);

  useEffect(() => {
    let current = true;
    api.assistantState(pluginId, workspaceScope).then((value) => { if (current) setState(value); })
      .catch((caught: unknown) => { if (current) setError(errorMessage(caught)); });
    return () => { current = false; };
  }, [pluginId, workspaceScope]);

  useEffect(() => {
    if (!request || request.id === handledRequest.current) return;
    handledRequest.current = request.id;
    setView("chat"); setMode(request.mode); setScopeType(request.scope);
    setSelection(request.scope === "selection" ? readSelection() : null);
    // The command palette gives focus back to the editor when it closes.
    const timer = window.setTimeout(() => composer.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [request, readSelection]);

  useEffect(() => {
    const body = log.current?.closest<HTMLElement>(".sensitive-tool-panel__body");
    if (!body) return;
    const following = body.scrollHeight - body.scrollTop - body.clientHeight < FOLLOW_DISTANCE;
    if (following || (messages[messages.length - 1]?.role === "user" && !run?.text)) body.scrollTop = body.scrollHeight;
  }, [messages, run?.text, pending, failure, view]);

  const provider = state?.providers.find((candidate) => candidate.id === state.settings.providerId) ?? null;
  const ready = Boolean(provider && state?.settings.model);
  const working = Boolean(run) || preparing;

  const scope = (): AssistantScope => {
    switch (scopeType) {
      case "note":
        if (!notePath) throw new Error("Open a Markdown note first, or ask about the whole vault.");
        return { type: "note", path: notePath };
      case "selection": {
        const current = readSelection() ?? selection;
        if (!current) throw new Error("Select some text in a note first. If the same text appears more than once, select a longer part.");
        setSelection(current);
        return { type: "selection", ...current };
      }
      case "paths":
        if (!paths.length) throw new Error("Choose at least one file or folder.");
        return { type: "paths", paths: paths.map((path) => path.replace(/\/$/, "")) };
      case "vault":
        return { type: "vault" };
    }
  };

  const send = (retry = false) => void attempt(async () => {
    if (working || pending || !provider) return;
    const text = draft.trim();
    if (!retry && !text) return;
    const target = scope();
    setPreparing(true);
    try {
      if (!(await saveNotes())) throw new Error("Save your open notes first, then ask again.");
    } finally {
      setPreparing(false);
    }
    if (retry) await session.retry(mode, target, provider.id);
    else {
      setDraft("");
      await session.ask(text, mode, target, provider.id);
    }
  });

  const open = (source: AssistantSource) => void attempt(() => onOpenSource(source));

  const showHistory = () => {
    setView("history"); setDeletingAll(false);
    void attempt(async () => setChats(await api.assistantChats(pluginId, workspaceScope)));
  };

  const deleteChats = (id: string | null) => void attempt(async () => {
    await api.assistantDeleteChats(pluginId, workspaceScope, id);
    if (id === null || id === session.getSnapshot().chatId) session.newChat();
    setChats(await api.assistantChats(pluginId, workspaceScope));
    setDeletingAll(false);
    return id === null ? "All chats of this vault deleted." : "Chat deleted.";
  });

  const applyChange = async (change: UsableChange) => {
    if (!(await saveNotes())) throw new Error("Save your open notes first, then accept the change.");
    await onApplyChange(change);
    setNotice(change.type === "move" ? `Moved to ${change.to}.` : `${change.path} saved.`);
  };

  const review = (index: number) => void attempt(async () => {
    if (!(await saveNotes())) throw new Error("Save your open notes first, then review the changes.");
    await session.review(index);
  });

  const progress = !run ? preparing ? "Saving open notes…" : "" :
    run.indexing ? `Indexing ${run.indexing.done} of ${run.indexing.total} notes…` :
      run.text ? "Answering…" : run.sources.length ? "Waiting for the model…" : "Reading notes…";

  const renderMessage = (message: AssistantMessage, index: number) => {
    if (message.role === "user") {
      return <article key={index} className="assistant-message assistant-message--user" aria-label="Your question">
        <p>{message.text}</p>
        {message.scopeLabel ? <span className="authoring-muted">{message.scopeLabel}</span> : null}
      </article>;
    }
    const { prose, hasChanges } = message.mode === "changes" ? withoutChangeBlocks(message.text) : { prose: message.text, hasChanges: false };
    const sources = message.sources ?? [];
    const usage = usageLabel(message.usage);
    return <article key={index} className="assistant-message" aria-label="Answer">
      <Answer text={prose} sources={sources} onOpen={open} />
      {hasChanges ? <AssistantChanges changes={changes[index]} settled={message.settled ?? []} onApply={applyChange}
        onReview={() => review(index)} onSettle={(path) => void session.settle(index, path)} /> : null}
      <Sources sources={sources} onOpen={open} />
      {message.stopped ? <p className="authoring-muted">This answer is incomplete.</p> : null}
      {message.truncated ? <p className="authoring-muted">The model reached its length limit, so this answer may be cut off.</p> : null}
      {message.partial ? <p className="authoring-muted">Only part of the chosen notes fit into this question.</p> : null}
      {message.notice ? <p className="authoring-muted">{message.notice}</p> : null}
      {message.destination ? <p className="assistant-row authoring-muted">
        <span>{message.model} by {message.destination.providerName}{usage ? `, ${usage}` : ""}</span>
        <DestinationBadge remote={message.destination.remote} />
      </p> : null}
    </article>;
  };

  const chat = <>
    {state && !ready ? <section aria-label="Set up the assistant">
      <p>{provider ? "Choose a model for this vault to start." :
        "Choose a provider and a model for this vault to start. A local provider keeps every note on this computer."}</p>
      <div className="authoring-actions"><button type="button" className="primary-button" onClick={() => setView("settings")}>Set up the assistant</button></div>
    </section> : null}
    <div className="assistant-log" ref={log} role="log" aria-label="Conversation" aria-live="off" tabIndex={0} aria-busy={Boolean(run)}>
      {messages.length === 0 && ready ? <p className="authoring-muted">
        Ask about a note, a selection, chosen files, or the whole vault. Answers link to the notes they use.
      </p> : null}
      {messages.map(renderMessage)}
      {run?.text ? <article className="assistant-message" aria-label="Answer in progress">
        <Answer text={messages[messages.length - 1]?.mode === "changes" ? withoutChangeBlocks(run.text).prose : run.text} sources={run.sources} onOpen={open} />
      </article> : null}
      {pending ? <section className="assistant-consent" aria-label="Allow remote provider">
        <strong>Send notes to {pending.preview.destination.providerName}?</strong>
        <p>Your question, this conversation, and text from the notes below leave this computer
          for {pending.preview.destination.endpoint}. About {pending.preview.estimatedTokens.toLocaleString()} tokens
          go to {pending.preview.model}.</p>
        {state?.encrypted ? <p>This vault is encrypted. The provider receives the text decrypted.</p> : null}
        <ul className="assistant-sources">{[...new Set(pending.preview.sources.map((source) => source.path))].map((path) => <li key={path}>{path}</li>)}</ul>
        <p className="authoring-muted">Denote remembers this for this vault and provider. Later questions can send other notes. You can stop it in Settings.</p>
        <div className="authoring-actions">
          <button type="button" className="primary-button" onClick={() => void attempt(async () => {
            await session.allow();
            setState(await api.assistantState(pluginId, workspaceScope));
          })}>Allow and send</button>
          <button type="button" className="secondary-button" onClick={() => { setDraft(session.decline()); composer.current?.focus(); }}>Do not send</button>
        </div>
      </section> : null}
      {failure ? <div role="alert" className="authoring-error">
        <p>{failure.message}</p>
        <div className="authoring-actions">
          {SETTINGS_FAILURES.includes(failure.code) ?
            <button type="button" className="secondary-button" onClick={() => setView("settings")}>Open assistant settings</button> : null}
          {messages.length && !working ? <button type="button" className="secondary-button" onClick={() => send(true)}>Try again</button> : null}
        </div>
      </div> : null}
    </div>
    <form className="assistant-composer" aria-label="Ask the assistant" onSubmit={(event: FormEvent) => { event.preventDefault(); send(); }}>
      <div className="assistant-options">
        <label>Ask about
          <select value={scopeType} onChange={(event) => {
            const next = event.target.value as ScopeType;
            setScopeType(next);
            if (next === "selection") setSelection(readSelection());
          }}>
            <option value="note">This note</option>
            <option value="selection">Selected text</option>
            <option value="paths">Chosen files</option>
            <option value="vault">Whole vault</option>
          </select>
        </label>
        <label>Result
          <select value={mode} onChange={(event) => setMode(event.target.value as AssistantMode)}>
            <option value="answer">Answer</option>
            <option value="changes">Suggest changes</option>
          </select>
        </label>
      </div>
      {scopeType === "note" ? <p className="authoring-muted">{notePath ?? "No Markdown note is open."}</p> : null}
      {scopeType === "selection" ? <p className="authoring-muted">{selection ?
        `${scopeLabel({ type: "selection", ...selection })}, from line ${selection.startLine}` : "Select text in a note."}</p> : null}
      {scopeType === "paths" ? <PathPicker entries={entries} chosen={paths} onChange={setPaths} /> : null}
      <label>{mode === "changes" ? "What should change?" : "Question"}
        <textarea ref={composer} rows={3} value={draft} aria-describedby={hintId} onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send();
          }} />
      </label>
      <p id={hintId} className="authoring-muted">{provider ? <span className="assistant-row">
        <span>{state?.settings.model || "No model"} by {provider.name}</span><DestinationBadge remote={provider.destination.remote} />
      </span> : "Enter sends, Shift+Enter adds a line."}</p>
      <div className="authoring-actions">
        {run ? <button type="button" className="secondary-button" onClick={() => session.stop()}>Stop</button> :
          <button type="submit" className={ready ? "primary-button" : "secondary-button"}
            disabled={!ready || working || Boolean(pending) || !draft.trim()}>Ask</button>}
      </div>
    </form>
  </>;

  const history = <section aria-label="Saved chats">
    <p className="authoring-muted">Chats stay on this computer{state?.encrypted ? ", encrypted with the vault key" : ""}, outside the vault.</p>
    {chats === null ? <p>Loading chats…</p> : chats.length === 0 ? <p>No saved chats for this vault.</p> : <>
      <ul className="assistant-list">{chats.map((item) => <li key={item.id}>
        <button type="button" className="assistant-link" onClick={() => void attempt(async () => {
          await session.open(item.id);
          setView("chat");
        })}>{item.title}</button>
        <div className="assistant-row">
          <span className="authoring-muted">{new Date(item.updatedAt).toLocaleString()}</span>
          <button type="button" className="secondary-button" aria-label={`Delete chat ${item.title}`} onClick={() => deleteChats(item.id)}>Delete</button>
        </div>
      </li>)}</ul>
      <div className="authoring-actions">
        {deletingAll ? <>
          <span>Delete every chat of this vault? This cannot be undone.</span>
          <button type="button" className="danger-button" onClick={() => deleteChats(null)}>Delete all chats</button>
          <button type="button" className="secondary-button" onClick={() => setDeletingAll(false)}>Keep</button>
        </> : <button type="button" className="secondary-button" onClick={() => setDeletingAll(true)}>Delete all…</button>}
      </div>
    </>}
  </section>;

  return <SensitiveToolPanel title="Assistant" feature="assistant" onClose={onClose}>
    <div className="sensitive-tool assistant-panel" data-view={view}>
      <nav className="authoring-actions" aria-label="Assistant views">
        <button type="button" className="secondary-button" aria-pressed={view === "chat"} onClick={() => setView("chat")}>Chat</button>
        <button type="button" className="secondary-button" aria-pressed={view === "history"} onClick={showHistory}>History</button>
        <button type="button" className="secondary-button" aria-pressed={view === "settings"} onClick={() => setView("settings")}>Settings</button>
      </nav>
      {error ? <p role="alert" className="authoring-error">{error}</p> : null}
      <p role="status" className="authoring-muted">{progress || notice}</p>
      {view === "chat" && messages.length ? <div className="authoring-actions">
        <button type="button" className="secondary-button" onClick={() => { session.newChat(); composer.current?.focus(); }}>New chat</button>
        <button type="button" className="secondary-button" disabled={working || Boolean(pending)} onClick={() => void attempt(async () => {
          const title = chatTitle(messages[0].text);
          return `Chat saved as ${await onSaveAsNote(title, chatMarkdown(title, messages))}.`;
        })}>Save as note</button>
      </div> : null}
      {view === "chat" ? chat : view === "history" ? history :
        state ? <AssistantSettings pluginId={pluginId} workspaceScope={workspaceScope} state={state} onState={setState} /> :
          <p>Loading settings…</p>}
    </div>
  </SensitiveToolPanel>;
}
