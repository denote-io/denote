import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, errorMessage } from "../lib/api";
import {
  PROVIDER_PRESETS, hasEditableAddress, isCliProvider,
  type AssistantHealth, type AssistantProvider, type AssistantProviderView, type AssistantState,
} from "../lib/assistant";

interface SettingsProps {
  pluginId: string;
  workspaceScope: string;
  state: AssistantState;
  onState: (state: AssistantState) => void;
}

type Perform = (operation: () => Promise<string>) => Promise<boolean>;

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id}><h3 id={id}>{title}</h3>{children}</section>;
}

const lines = (value: FormDataEntryValue | null) =>
  String(value ?? "").split("\n").map((line) => line.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean);

function price(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error("Enter prices as numbers, for example 2.50.");
  return parsed;
}

const presetFor = (provider: AssistantProvider) =>
  PROVIDER_PRESETS.find((preset) => preset.kind === provider.kind && preset.baseUrl === provider.baseUrl) ??
  PROVIDER_PRESETS.find((preset) => preset.id === "compatible" && provider.kind === "openai-compatible") ??
  PROVIDER_PRESETS.find((preset) => preset.kind === provider.kind)!;

function ProviderForm({ provider, busy, onSave, onCancel }: {
  provider: AssistantProviderView | null;
  busy: boolean;
  onSave: (provider: AssistantProvider, apiKey: string | null) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [presetId, setPresetId] = useState(provider ? presetFor(provider).id : PROVIDER_PRESETS[0].id);
  const [error, setError] = useState("");
  const keyInput = useRef<HTMLInputElement>(null);
  const preset = PROVIDER_PRESETS.find((candidate) => candidate.id === presetId)!;
  const helpId = useId();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setError("");
    try {
      const apiKey = String(values.get("apiKey") ?? "").trim();
      const removeKey = values.get("removeKey") === "on";
      if (preset.key === "required" && !apiKey && (!provider?.hasKey || removeKey)) {
        throw new Error(`Enter an API key for ${preset.label}.`);
      }
      const saved = await onSave({
        id: provider?.id ?? crypto.randomUUID(),
        kind: preset.kind,
        name: String(values.get("name") ?? "").trim() || preset.label,
        baseUrl: hasEditableAddress(preset.kind) ? String(values.get("baseUrl") ?? "").trim() : "",
        contextTokens: Number(values.get("contextTokens")),
        inputPrice: price(values.get("inputPrice")),
        outputPrice: price(values.get("outputPrice")),
        hasKey: provider?.hasKey ?? false,
      }, apiKey || (removeKey ? "" : null));
      if (saved) onCancel?.();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      if (keyInput.current) keyInput.current.value = "";
    }
  };

  return <form key={presetId} onSubmit={(event) => void submit(event)} aria-label={provider ? `Edit ${provider.name}` : "Add provider"}>
    {provider ? null : <label>Provider
      <select value={presetId} aria-describedby={helpId} onChange={(event) => setPresetId(event.target.value)}>
        {PROVIDER_PRESETS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </label>}
    <p id={helpId} className="authoring-muted">{preset.help}</p>
    <label>Name<input name="name" maxLength={80} defaultValue={provider?.name ?? preset.label} /></label>
    {hasEditableAddress(preset.kind) ? <label>Server address
      <input name="baseUrl" required spellCheck={false} autoCapitalize="off" defaultValue={provider?.baseUrl ?? preset.baseUrl} />
    </label> : null}
    {preset.key !== "none" ? <>
      <label>{preset.key === "required" ? "API key" : "API key (optional)"}
        <input ref={keyInput} name="apiKey" type="password" autoComplete="off" spellCheck={false}
          placeholder={provider?.hasKey ? "Saved. Leave empty to keep it." : undefined} />
      </label>
      <p className="authoring-muted">The key is stored in the system keychain, never in the vault or in settings files.</p>
      {provider?.hasKey ? <label className="sensitive-tool__check"><input type="checkbox" name="removeKey" />Remove the saved key</label> : null}
    </> : null}
    <details>
      <summary>Limits and prices</summary>
      <label>Context size in tokens
        <input name="contextTokens" type="number" min={2048} max={2_000_000} required defaultValue={provider?.contextTokens ?? preset.contextTokens} />
      </label>
      {isCliProvider(preset.kind) ? null : <>
        <label>Input price, US dollars per million tokens
          <input name="inputPrice" inputMode="decimal" defaultValue={provider?.inputPrice ?? ""} />
        </label>
        <label>Output price, US dollars per million tokens
          <input name="outputPrice" inputMode="decimal" defaultValue={provider?.outputPrice ?? ""} />
        </label>
        <p className="authoring-muted">Prices are only used to estimate cost. Leave them empty to show tokens alone.</p>
      </>}
    </details>
    {error ? <p role="alert" className="authoring-error">{error}</p> : null}
    <div className="authoring-actions">
      <button type="submit" className="secondary-button" disabled={busy}>{provider ? "Save provider" : "Add provider"}</button>
      {onCancel ? <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button> : null}
    </div>
  </form>;
}

export function DestinationBadge({ remote }: { remote: boolean }) {
  return <span className="assistant-badge" data-remote={remote}>{remote ? "Remote" : "On this computer"}</span>;
}

export function AssistantSettings({ pluginId, workspaceScope, state, onState }: SettingsProps) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(state.providers.length === 0);
  const [removing, setRemoving] = useState<string | null>(null);
  const [health, setHealth] = useState<Record<string, AssistantHealth>>({});
  const [providerId, setProviderId] = useState(state.settings.providerId ?? state.providers[0]?.id ?? "");
  const [embeddingId, setEmbeddingId] = useState(state.settings.embedding?.providerId ?? "");
  const [indexRun, setIndexRun] = useState<string | null>(null);
  const modelsId = useId();
  const embeddingModelsId = useId();

  const perform: Perform = async (operation) => {
    setBusy(true); setNotice(""); setError("");
    try {
      setNotice(await operation());
      return true;
    } catch (caught) {
      setError(errorMessage(caught));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const check = (id: string) => perform(async () => {
    const reply = await api.assistantCheckProvider(pluginId, workspaceScope, id);
    if (reply.status === "failed") throw new Error(reply.failure.message);
    setHealth((current) => ({ ...current, [id]: reply.value }));
    return reply.value.detail;
  });

  const saveProvider = (provider: AssistantProvider, apiKey: string | null) => perform(async () => {
    const next = await api.assistantSaveProvider(pluginId, workspaceScope, provider, apiKey);
    onState(next);
    setAdding(false);
    if (!providerId) setProviderId(provider.id);
    return `${provider.name} saved. Check it, then choose a model for this vault.`;
  });

  const saveSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void perform(async () => {
      onState(await api.assistantSaveSettings(pluginId, workspaceScope, {
        providerId: providerId || null,
        model: String(values.get("model") ?? "").trim(),
        folders: lines(values.get("folders")),
        excluded: lines(values.get("excluded")),
        embedding: embeddingId
          ? { providerId: embeddingId, model: String(values.get("embeddingModel") ?? "").trim() }
          : null,
      }));
      return "Assistant settings saved for this vault.";
    });
  };

  const updateIndex = () => {
    const runId = crypto.randomUUID();
    setIndexRun(runId);
    void perform(async () => {
      try {
        const reply = await api.assistantUpdateIndex(pluginId, workspaceScope, runId, (event) => {
          if (event.type === "indexing") setNotice(`Indexing ${event.done} of ${event.total} notes…`);
        });
        if (reply.status === "failed") throw new Error(reply.failure.message);
        const { notes, sections, embeddedSections, skipped } = reply.value;
        return `Indexed ${notes} notes in ${sections} sections${embeddedSections ? `, ${embeddedSections} with embeddings` : ""}${skipped ? `. ${skipped} files were skipped` : ""}.`;
      } finally {
        setIndexRun(null);
      }
    });
  };

  const embeddingProviders = state.providers.filter((provider) => hasEditableAddress(provider.kind));
  const allowed = state.providers.filter((provider) => provider.consented && provider.destination.remote);

  return <>
    {error ? <p role="alert" className="authoring-error">{error}</p> : null}
    <p role="status">{notice || (busy ? "Working…" : "")}</p>
    <Section title="Providers">
      {state.providers.length ? <ul className="assistant-list">
        {state.providers.map((provider) => <li key={provider.id}>
          <div className="assistant-row"><strong>{provider.name}</strong><DestinationBadge remote={provider.destination.remote} /></div>
          <span className="authoring-muted">{provider.destination.endpoint}</span>
          {editing === provider.id ? <ProviderForm provider={provider} busy={busy} onSave={saveProvider} onCancel={() => setEditing(null)} /> :
            removing === provider.id ? <div className="authoring-actions">
              <span>Remove this provider and its saved key?</span>
              <button type="button" className="danger-button" disabled={busy} onClick={() => void perform(async () => {
                onState(await api.assistantRemoveProvider(pluginId, workspaceScope, provider.id));
                setRemoving(null);
                if (providerId === provider.id) setProviderId("");
                if (embeddingId === provider.id) setEmbeddingId("");
                return `${provider.name} removed.`;
              })}>Remove provider</button>
              <button type="button" className="secondary-button" onClick={() => setRemoving(null)}>Keep</button>
            </div> : <div className="authoring-actions">
              <button type="button" className="secondary-button" disabled={busy} aria-label={`Check ${provider.name}`}
                onClick={() => void check(provider.id)}>Check</button>
              <button type="button" className="secondary-button" disabled={busy} aria-label={`Edit ${provider.name}`}
                onClick={() => setEditing(provider.id)}>Edit</button>
              <button type="button" className="secondary-button" disabled={busy} aria-label={`Remove ${provider.name}`}
                onClick={() => setRemoving(provider.id)}>Remove</button>
            </div>}
        </li>)}
      </ul> : <p>Add a provider to start. Local providers keep every note on this computer.</p>}
      {adding ? <ProviderForm provider={null} busy={busy} onSave={saveProvider}
        onCancel={state.providers.length ? () => setAdding(false) : undefined} /> :
        <div className="authoring-actions"><button type="button" className="secondary-button" onClick={() => setAdding(true)}>Add another provider</button></div>}
    </Section>
    {state.providers.length ? <Section title="This vault">
      <form onSubmit={saveSettings} aria-label="Assistant settings for this vault">
        <label>Chat provider
          <select value={providerId} onChange={(event) => setProviderId(event.target.value)}>
            <option value="">None</option>
            {state.providers.map((provider) => <option key={provider.id} value={provider.id}>
              {provider.name} ({provider.destination.remote ? "remote" : "on this computer"})
            </option>)}
          </select>
        </label>
        <label>Model
          <input name="model" list={modelsId} spellCheck={false} autoCapitalize="off" defaultValue={state.settings.model} />
        </label>
        <datalist id={modelsId}>{health[providerId]?.models.map((model) =>
          <option key={model.id} value={model.id}>{model.name}{model.remote ? " (remote)" : ""}</option>)}</datalist>
        {providerId ? <div className="authoring-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => void check(providerId)}>Load models</button>
        </div> : null}
        <label>Folders to search, one per line
          <textarea name="folders" rows={2} spellCheck={false} placeholder="Empty means the whole vault" defaultValue={state.settings.folders.join("\n")} />
        </label>
        <label>Never read these files or folders, one per line
          <textarea name="excluded" rows={2} spellCheck={false} defaultValue={state.settings.excluded.join("\n")} />
        </label>
        <label>Search by meaning
          <select value={embeddingId} onChange={(event) => setEmbeddingId(event.target.value)}>
            <option value="">Off, search by words only</option>
            {embeddingProviders.map((provider) => <option key={provider.id} value={provider.id}>
              {provider.name} ({provider.destination.remote ? "remote, receives every indexed note" : "on this computer"})
            </option>)}
          </select>
        </label>
        {embeddingId ? <>
          <label>Embedding model
            <input name="embeddingModel" list={embeddingModelsId} required spellCheck={false} autoCapitalize="off"
              defaultValue={state.settings.embedding?.model ?? ""} />
          </label>
          <datalist id={embeddingModelsId}>{health[embeddingId]?.models.map((model) => <option key={model.id} value={model.id}>{model.name}</option>)}</datalist>
        </> : null}
        <div className="authoring-actions"><button type="submit" className="primary-button" disabled={busy}>Save settings</button></div>
      </form>
    </Section> : null}
    <Section title="Remote access">
      {allowed.length ? <ul className="assistant-list">{allowed.map((provider) => <li key={provider.id} className="assistant-row">
        <span>{provider.name} may receive notes from this vault.</span>
        <button type="button" className="secondary-button" disabled={busy} aria-label={`Stop allowing ${provider.name}`}
          onClick={() => void perform(async () => {
            onState(await api.assistantSetConsent(pluginId, workspaceScope, provider.id, null));
            return `${provider.name} no longer receives notes from this vault.`;
          })}>Stop allowing</button>
      </li>)}</ul> : <p className="authoring-muted">No remote provider may receive notes from this vault. Denote asks before the first request.</p>}
    </Section>
    <Section title="Search index">
      <p className="authoring-muted">
        The index stays on this computer{state.encrypted ? ", encrypted with the vault key" : ""}, and updates when you ask about the vault.
      </p>
      <div className="authoring-actions">
        {indexRun ? <button type="button" className="secondary-button" onClick={() => {
          void api.assistantCancel(pluginId, indexRun).catch((caught: unknown) => setError(errorMessage(caught)));
        }}>Stop indexing</button> : <button type="button" className="secondary-button" disabled={busy} onClick={updateIndex}>Update index</button>}
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void perform(async () => {
          await api.assistantClearIndex(pluginId, workspaceScope);
          return "Search index removed. The next question about the vault builds it again.";
        })}>Remove index</button>
      </div>
    </Section>
  </>;
}
