import { useEffect, useState } from "react";
import { api, errorMessage } from "./api";
import {
  chatTitle, scopeLabel,
  type AssistantChange, type AssistantFailure, type AssistantMessage, type AssistantMode, type AssistantPreview,
  type AssistantQuestion, type AssistantReply, type AssistantScope, type AssistantSource,
} from "./assistant";

export interface AssistantRun {
  id: string;
  text: string;
  sources: AssistantSource[];
  indexing: { done: number; total: number } | null;
}

export interface AssistantSnapshot {
  chatId: string;
  messages: AssistantMessage[];
  run: AssistantRun | null;
  failure: AssistantFailure | null;
  /** A question waiting for the user to allow its remote destination. */
  pending: { question: AssistantQuestion; providerId: string; preview: AssistantPreview } | null;
  /** Reviewed changes by message position. */
  changes: Record<number, AssistantChange[]>;
}

const empty = (): AssistantSnapshot => ({
  chatId: crypto.randomUUID(), messages: [], run: null, failure: null, pending: null, changes: {},
});

/**
 * One vault's conversation. It outlives the panel, so an answer keeps
 * arriving while the user looks at files, and ends with the vault.
 */
export class AssistantSession {
  private snapshot = empty();
  private readonly listeners = new Set<() => void>();
  private disposed = false;

  constructor(readonly pluginId: string, readonly workspaceScope: string) {}

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  readonly getSnapshot = () => this.snapshot;

  private update(next: Partial<AssistantSnapshot>) {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...next };
    this.listeners.forEach((listener) => listener());
  }

  dispose() {
    this.stop();
    this.snapshot = empty();
    this.disposed = true;
    this.listeners.clear();
  }

  newChat() {
    this.stop();
    this.update(empty());
  }

  async open(chatId: string) {
    this.stop();
    const chat = await api.assistantLoadChat(this.pluginId, this.workspaceScope, chatId);
    this.update({ ...empty(), chatId: chat.id, messages: chat.messages });
  }

  stop() {
    const { run } = this.snapshot;
    if (!run) return;
    void api.assistantCancel(this.pluginId, run.id).catch((error: unknown) => {
      console.error("Unable to stop the assistant:", error);
    });
  }

  async ask(text: string, mode: AssistantMode, scope: AssistantScope, providerId: string) {
    if (this.snapshot.run) return;
    const question: AssistantQuestion = {
      text, mode, scope,
      history: this.snapshot.messages.map((message) => ({ role: message.role, text: message.text })),
    };
    const messages = [...this.snapshot.messages, { role: "user" as const, text, mode, scopeLabel: scopeLabel(scope) }];
    this.update({ messages, failure: null, pending: null });
    await this.send(question, providerId);
  }

  /** Asks the last question again after a failure or a stop. */
  async retry(mode: AssistantMode, scope: AssistantScope, providerId: string) {
    const { messages, run } = this.snapshot;
    const last = messages.map((message) => message.role).lastIndexOf("user");
    if (run || last < 0) return;
    this.update({ messages: messages.slice(0, last) });
    await this.ask(messages[last].text, mode, scope, providerId);
  }

  async allow() {
    const { pending } = this.snapshot;
    if (!pending) return;
    try {
      await api.assistantSetConsent(this.pluginId, this.workspaceScope, pending.providerId, pending.preview.destination.endpoint);
    } catch (error) {
      this.update({ failure: { code: "host", message: errorMessage(error) } });
      return;
    }
    this.update({ pending: null });
    await this.send(pending.question, pending.providerId);
  }

  /** Drops the question that was not sent and returns its text. */
  decline(): string {
    const text = this.snapshot.pending?.question.text ?? "";
    this.update({ pending: null, messages: this.snapshot.messages.slice(0, -1) });
    return text;
  }

  private async run<T>(
    work: (runId: string, update: (next: Partial<AssistantRun>) => void) => Promise<AssistantReply<T>>,
  ): Promise<{ reply: AssistantReply<T>; run: AssistantRun; current: boolean }> {
    let run: AssistantRun = { id: crypto.randomUUID(), text: "", sources: [], indexing: null };
    this.update({ run, failure: null });
    const isCurrent = () => !this.disposed && this.snapshot.run?.id === run.id;
    const update = (next: Partial<AssistantRun>) => {
      if (!isCurrent()) return;
      run = { ...run, ...next };
      this.update({ run });
    };
    let reply: AssistantReply<T>;
    try {
      reply = await work(run.id, update);
    } catch (error) {
      reply = { status: "failed", failure: { code: "host", message: errorMessage(error) } };
    }
    const current = isCurrent();
    if (current) this.update({ run: null });
    return { reply, run, current };
  }

  private async send(question: AssistantQuestion, providerId: string) {
    let text = "";
    const { reply, run, current } = await this.run((runId, update) =>
      api.assistantAsk(this.pluginId, this.workspaceScope, runId, question, (event) => {
        if (event.type === "text") update({ text: text += event.text, indexing: null });
        else if (event.type === "sources") update({ sources: event.sources, indexing: null });
        else update({ indexing: event });
      }));
    if (!current) return;
    if (reply.status === "done") {
      this.append({ role: "assistant", mode: question.mode, ...reply.value });
      await this.save();
      if (question.mode === "changes") await this.review(this.snapshot.messages.length - 1);
      return;
    }
    const { failure } = reply;
    if (failure.code === "consent-required") {
      await this.requestConsent(question, providerId);
      return;
    }
    if (run.text) {
      this.append({ role: "assistant", mode: question.mode, text: run.text, sources: run.sources, stopped: true });
      await this.save();
    }
    if (failure.code !== "cancelled") this.update({ failure });
  }

  private async requestConsent(question: AssistantQuestion, providerId: string) {
    const { reply, current } = await this.run((runId, update) =>
      api.assistantPreview(this.pluginId, this.workspaceScope, runId, question, (event) => {
        if (event.type === "indexing") update({ indexing: event });
      }));
    if (!current) return;
    if (reply.status === "done") this.update({ pending: { question, providerId, preview: reply.value } });
    else if (reply.failure.code !== "cancelled") this.update({ failure: reply.failure });
  }

  private append(message: AssistantMessage) {
    this.update({ messages: [...this.snapshot.messages, message] });
  }

  private async save() {
    const { chatId, messages } = this.snapshot;
    try {
      await api.assistantSaveChat(this.pluginId, this.workspaceScope, chatId, chatTitle(messages[0]?.text ?? ""), messages);
    } catch (error) {
      this.update({ failure: { code: "host", message: `This chat could not be saved. ${errorMessage(error)}` } });
    }
  }

  /** Compares the proposed changes with the notes as they are now. */
  async review(index: number) {
    const { chatId } = this.snapshot;
    const message = this.snapshot.messages[index];
    if (!message) return;
    const paths = [...new Set(message.sources?.map((source) => source.path))];
    try {
      const changes = await api.assistantReviewChanges(this.pluginId, this.workspaceScope, message.text, paths);
      if (this.snapshot.chatId === chatId) this.update({ changes: { ...this.snapshot.changes, [index]: changes } });
    } catch (error) {
      this.update({ failure: { code: "host", message: errorMessage(error) } });
    }
  }

  /** Marks a change as accepted or dismissed so it is not offered again. */
  async settle(index: number, path: string) {
    this.update({
      messages: this.snapshot.messages.map((message, position) =>
        position === index ? { ...message, settled: [...(message.settled ?? []), path] } : message),
    });
    await this.save();
  }
}

/** The conversation of the open, unlocked vault while the plugin runs. */
export function useAssistantSession(pluginId: string | null, workspaceScope: string | null): AssistantSession | null {
  const [session, setSession] = useState<AssistantSession | null>(null);
  useEffect(() => {
    if (!pluginId || !workspaceScope) return;
    const next = new AssistantSession(pluginId, workspaceScope);
    setSession(next);
    return () => {
      next.dispose();
      setSession(null);
    };
  }, [pluginId, workspaceScope]);
  return session?.pluginId === pluginId && session.workspaceScope === workspaceScope ? session : null;
}
