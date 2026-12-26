import { structuredPatch } from "diff";

export type AssistantProviderKind =
  | "ollama"
  | "openai-compatible"
  | "openai"
  | "anthropic"
  | "google"
  | "claude-code"
  | "codex";

export interface AssistantProvider {
  id: string;
  kind: AssistantProviderKind;
  name: string;
  baseUrl: string;
  contextTokens: number;
  /** US dollars per million tokens, entered by the user. */
  inputPrice: number | null;
  outputPrice: number | null;
  hasKey: boolean;
}

export interface AssistantDestination {
  remote: boolean;
  providerName: string;
  endpoint: string;
}

export interface AssistantProviderView extends AssistantProvider {
  destination: AssistantDestination;
  consented: boolean;
}

export interface AssistantVaultSettings {
  providerId: string | null;
  model: string;
  folders: string[];
  excluded: string[];
  embedding: { providerId: string; model: string } | null;
}

export interface AssistantState {
  providers: AssistantProviderView[];
  settings: AssistantVaultSettings;
  encrypted: boolean;
}

export type AssistantFailureCode =
  | "no-provider"
  | "no-content"
  | "unreachable"
  | "model-missing"
  | "sign-in-required"
  | "rate-limited"
  | "context-too-large"
  | "consent-required"
  | "refused"
  | "incomplete"
  | "cancelled"
  | "provider"
  | "host";

export interface AssistantFailure {
  code: AssistantFailureCode;
  message: string;
}

export type AssistantReply<T> =
  | { status: "done"; value: T }
  | { status: "failed"; failure: AssistantFailure };

export interface AssistantModel {
  id: string;
  name: string;
  remote: boolean;
}

export interface AssistantHealth {
  detail: string;
  models: AssistantModel[];
}

export type AssistantMode = "answer" | "changes";

export interface AssistantSelection {
  path: string;
  text: string;
  startLine: number;
}

export type AssistantScope =
  | { type: "note"; path: string }
  | ({ type: "selection" } & AssistantSelection)
  | { type: "paths"; paths: string[] }
  | { type: "vault" };

export interface AssistantQuestion {
  text: string;
  mode: AssistantMode;
  scope: AssistantScope;
  history: Array<{ role: "user" | "assistant"; text: string }>;
}

export interface AssistantSource {
  path: string;
  title: string;
  heading: string;
  startLine: number;
  endLine: number;
}

export interface AssistantUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  cost: number | null;
}

export type AskEvent =
  | { type: "indexing"; done: number; total: number }
  | { type: "sources"; sources: AssistantSource[] }
  | { type: "text"; text: string };

export interface AssistantAnswer {
  text: string;
  sources: AssistantSource[];
  usage: AssistantUsage;
  model: string;
  destination: AssistantDestination;
  truncated: boolean;
  partial: boolean;
  notice: string | null;
}

export interface AssistantPreview {
  destination: AssistantDestination;
  consented: boolean;
  sources: AssistantSource[];
  estimatedTokens: number;
  model: string;
}

export interface AssistantIndexStatus {
  notes: number;
  sections: number;
  embeddedSections: number;
  skipped: number;
}

export type AssistantChange =
  | { type: "edit"; path: string; before: string; after: string; baseHash: string }
  | { type: "create"; path: string; after: string }
  | { type: "move"; path: string; to: string }
  | { type: "unusable"; path: string; reason: string };

export type UsableChange = Exclude<AssistantChange, { type: "unusable" }>;

export type ApprovedChange =
  | { type: "edit"; path: string; after: string; baseHash: string }
  | { type: "create"; path: string; after: string };

export interface AssistantMessage extends Partial<Omit<AssistantAnswer, "text">> {
  role: "user" | "assistant";
  text: string;
  mode: AssistantMode;
  scopeLabel?: string;
  /** The user stopped the answer before it was complete. */
  stopped?: boolean;
  /** Paths of changes the user has accepted or dismissed. */
  settled?: string[];
}

export interface AssistantChatSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface AssistantChat extends AssistantChatSummary {
  messages: AssistantMessage[];
}

interface ProviderPreset {
  id: string;
  label: string;
  kind: AssistantProviderKind;
  baseUrl: string;
  contextTokens: number;
  key: "none" | "optional" | "required";
  help: string;
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  { id: "ollama", label: "Ollama", kind: "ollama", baseUrl: "http://127.0.0.1:11434", contextTokens: 8_192, key: "none",
    help: "Runs models on this computer. Install Ollama, start it, and pull a model first." },
  { id: "ds4", label: "ds4", kind: "openai-compatible", baseUrl: "http://127.0.0.1:8000", contextTokens: 32_768, key: "none",
    help: "Runs DeepSeek models on this computer through ds4-server. Start the server first." },
  { id: "compatible", label: "OpenAI-compatible server", kind: "openai-compatible", baseUrl: "http://127.0.0.1:8080", contextTokens: 8_192, key: "optional",
    help: "Any server with the OpenAI chat API, such as LM Studio, llama.cpp, vLLM, or a hosted service. Addresses outside this computer need HTTPS." },
  { id: "anthropic", label: "Anthropic API", kind: "anthropic", baseUrl: "", contextTokens: 32_768, key: "required",
    help: "Uses an API key billed by Anthropic." },
  { id: "openai", label: "OpenAI API", kind: "openai", baseUrl: "", contextTokens: 32_768, key: "required",
    help: "Uses an API key billed by OpenAI." },
  { id: "google", label: "Google Gemini API", kind: "google", baseUrl: "", contextTokens: 32_768, key: "required",
    help: "Uses an API key from Google AI Studio." },
  { id: "claude-code", label: "Claude subscription", kind: "claude-code", baseUrl: "", contextTokens: 32_768, key: "none",
    help: "Uses Claude Code and its own sign-in on this computer. Run \"claude auth login\" in a terminal once. Denote never sees that sign-in." },
  { id: "codex", label: "ChatGPT subscription", kind: "codex", baseUrl: "", contextTokens: 32_768, key: "none",
    help: "Uses Codex and its own sign-in on this computer. Run \"codex login\" in a terminal once. Denote never sees that sign-in." },
];

export function isCliProvider(kind: AssistantProviderKind): boolean {
  return kind === "claude-code" || kind === "codex";
}

export function hasEditableAddress(kind: AssistantProviderKind): boolean {
  return kind === "ollama" || kind === "openai-compatible";
}

export function scopeLabel(scope: AssistantScope): string {
  switch (scope.type) {
    case "note":
      return scope.path;
    case "selection":
      return `Selection in ${scope.path}`;
    case "paths":
      return scope.paths.length === 1 ? scope.paths[0] : `${scope.paths.length} files and folders`;
    case "vault":
      return "Whole vault";
  }
}

export function sourceLabel(source: AssistantSource): string {
  const place = source.startLine === source.endLine
    ? `line ${source.startLine}`
    : `lines ${source.startLine} to ${source.endLine}`;
  return `${source.path}${source.heading ? `, ${source.heading}` : ""}, ${place}`;
}

export function usageLabel(usage: AssistantUsage | undefined): string {
  if (!usage) return "";
  const parts: string[] = [];
  if (usage.inputTokens !== null) parts.push(`${usage.inputTokens.toLocaleString()} tokens in`);
  if (usage.outputTokens !== null) parts.push(`${usage.outputTokens.toLocaleString()} tokens out`);
  if (usage.cost !== null) {
    parts.push(usage.cost > 0 && usage.cost < 0.0001 ? "less than $0.0001" : `$${usage.cost.toFixed(4)}`);
  }
  return parts.join(", ");
}

const CHANGE_START = /^=== (?:EDIT|CREATE|MOVE) /;
const BLOCK_START = /^<<<<<<< (?:SEARCH|CONTENT)\s*$/;
const BLOCK_END = /^>>>>>>> END\s*$/;

/** The explanation around proposed changes, which are shown as diffs. */
export function withoutChangeBlocks(text: string): { prose: string; hasChanges: boolean } {
  const prose: string[] = [];
  let inBlock = false;
  let hasChanges = false;
  for (const line of text.split("\n")) {
    if (inBlock) {
      inBlock = !BLOCK_END.test(line);
    } else if (CHANGE_START.test(line)) {
      hasChanges = true;
    } else if (hasChanges && BLOCK_START.test(line)) {
      inBlock = true;
    } else {
      prose.push(line);
    }
  }
  return { prose: prose.join("\n").trim(), hasChanges };
}

export type CitationPart = string | { number: number; source: AssistantSource };

/** Splits text at `[n]`. Numbers without a source stay plain text. */
export function citationParts(text: string, sources: readonly AssistantSource[]): CitationPart[] {
  const parts: CitationPart[] = [];
  let end = 0;
  for (const match of text.matchAll(/\[(\d{1,3})\]/g)) {
    const number = Number(match[1]);
    const source = sources[number - 1];
    if (!source) continue;
    if (match.index > end) parts.push(text.slice(end, match.index));
    parts.push({ number, source });
    end = match.index + match[0].length;
  }
  if (end < text.length) parts.push(text.slice(end));
  return parts;
}

export function chatTitle(question: string): string {
  const line = question.trim().split("\n")[0];
  return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
}

export function chatMarkdown(title: string, messages: readonly AssistantMessage[]): string {
  const sections = messages.map((message) => {
    if (message.role === "user") return `## ${message.text.trim().replace(/\s*\n\s*/g, " ")}`;
    const sources = message.sources?.length
      ? `\n\n${message.sources.map((source, index) => `${index + 1}. ${sourceLabel(source)}`).join("\n")}`
      : "";
    return `${message.text.trim()}${sources}`;
  });
  return `# ${title}\n\n${sections.join("\n\n")}\n`;
}

/** A file name based on the chat title that is not taken yet. */
export function chatNotePath(title: string, exists: (path: string) => boolean): string {
  const name = title.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "").trim() || "Chat";
  for (let copy = 1; ; copy += 1) {
    const path = `${name}${copy === 1 ? "" : ` ${copy}`}.md`;
    if (!exists(path)) return path;
  }
}

const plain = (line: string) => line.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

/**
 * Finds the source lines behind text selected in the rich editor, where
 * Markdown markers are not part of the selection.
 */
export function locateSelection(content: string, selected: string): { text: string; startLine: number } | null {
  const wanted = selected.split("\n").map(plain).filter(Boolean);
  if (!wanted.length) return null;
  const lines = content.split("\n");
  const found: Array<{ start: number; end: number }> = [];
  for (let start = 0; start < lines.length; start += 1) {
    if (!plain(lines[start]).includes(wanted[0])) continue;
    let next = start;
    let matched = 1;
    for (; matched < wanted.length; matched += 1) {
      next += 1;
      while (next < lines.length && !plain(lines[next])) next += 1;
      if (next >= lines.length || !plain(lines[next]).includes(wanted[matched])) break;
    }
    if (matched === wanted.length) found.push({ start, end: next });
  }
  // The same words in two places cannot be told apart, so ask for a new one.
  if (found.length !== 1) return null;
  const [{ start, end }] = found;
  return { text: lines.slice(start, end + 1).join("\n"), startLine: start + 1 };
}

export interface DiffLine {
  kind: "added" | "removed" | "context" | "gap";
  text: string;
}

export function changeLines(before: string, after: string): DiffLine[] {
  const { hunks } = structuredPatch("before", "after", before, after, undefined, undefined, { context: 2 });
  return hunks.flatMap((hunk, index) => [
    ...(index ? [{ kind: "gap" as const, text: "" }] : []),
    ...hunk.lines.filter((line) => !line.startsWith("\\")).map((line): DiffLine => ({
      kind: line.startsWith("+") ? "added" : line.startsWith("-") ? "removed" : "context",
      text: line.slice(1),
    })),
  ]);
}
