import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AskEvent, AssistantAnswer, AssistantProviderView, AssistantReply, AssistantState,
} from "../lib/assistant";
import { AssistantSession } from "../lib/assistantSession";
import { AssistantPanel, type AssistantPanelProps } from "./AssistantPanel";

const native = vi.hoisted(() => ({
  assistantState: vi.fn(), assistantAsk: vi.fn(), assistantPreview: vi.fn(), assistantSetConsent: vi.fn(),
  assistantCancel: vi.fn(), assistantSaveChat: vi.fn(), assistantReviewChanges: vi.fn(), assistantChats: vi.fn(),
  assistantLoadChat: vi.fn(), assistantDeleteChats: vi.fn(), assistantSaveProvider: vi.fn(),
  assistantCheckProvider: vi.fn(), assistantSaveSettings: vi.fn(),
}));
vi.mock("../lib/api", async (original) => ({ ...await original<typeof import("../lib/api")>(), api: native }));

const local: AssistantProviderView = {
  id: "local", kind: "ollama", name: "Ollama", baseUrl: "http://127.0.0.1:11434", contextTokens: 8192,
  inputPrice: null, outputPrice: null, hasKey: false, consented: true,
  destination: { remote: false, providerName: "Ollama", endpoint: "http://127.0.0.1:11434" },
};
const remote: AssistantProviderView = {
  ...local, id: "remote", kind: "openai", name: "Synthetic cloud", baseUrl: "", hasKey: true, consented: false,
  destination: { remote: true, providerName: "Synthetic cloud", endpoint: "https://cloud.invalid" },
};
const stateWith = (provider: AssistantProviderView | null, encrypted = false): AssistantState => ({
  providers: provider ? [provider] : [], encrypted,
  settings: { providerId: provider?.id ?? null, model: provider ? "synthetic-model" : "", folders: [], excluded: [], embedding: null },
});
const source = { path: "Trip.md", title: "Trip", heading: "", startLine: 3, endLine: 5 };
const answer = (text: string): AssistantReply<AssistantAnswer> => ({ status: "done", value: {
  text, sources: [source], usage: { inputTokens: 12, outputTokens: 3, cost: null }, model: "synthetic-model",
  destination: local.destination, truncated: false, partial: false, notice: null,
} });

let session: AssistantSession;
function open(props: Partial<AssistantPanelProps> = {}) {
  const callbacks = {
    onOpenSource: vi.fn(async () => {}), onApplyChange: vi.fn(async () => {}), onSaveAsNote: vi.fn(async () => "Chat.md"),
    saveNotes: vi.fn(async () => true), readSelection: vi.fn(() => null), onClose: vi.fn(),
  };
  render(<AssistantPanel session={session} request={null} notePath="Trip.md" entries={["Plans/", "Trip.md"]} {...callbacks} {...props} />);
  return { user: userEvent.setup(), ...callbacks };
}
async function ask(user: ReturnType<typeof userEvent.setup>, text: string) {
  const input = await screen.findByRole("textbox", { name: /Question|What should change/ });
  await screen.findByText(/synthetic-model by/);
  await user.type(input, `${text}{Enter}`);
}

beforeEach(() => {
  vi.resetAllMocks();
  native.assistantState.mockResolvedValue(stateWith(local));
  native.assistantSaveChat.mockResolvedValue({ id: "chat", title: "Chat", updatedAt: "2026-01-01T00:00:00Z" });
  native.assistantCancel.mockResolvedValue(undefined);
  session = new AssistantSession("denote.ai-assistant", "/synthetic");
});
afterEach(() => session.dispose());

describe("assistant panel", () => {
  it("answers about the open note and opens the cited lines", async () => {
    native.assistantAsk.mockResolvedValue(answer("It starts on Monday [1]. ![x](https://tracker.invalid/a.png)"));
    const { user, onOpenSource, saveNotes } = open();
    await ask(user, "When?");
    await user.click(await screen.findByRole("button", { name: "Open source 1: Trip.md, lines 3 to 5" }));
    expect(onOpenSource).toHaveBeenCalledExactlyOnceWith(source);
    expect(saveNotes).toHaveBeenCalledOnce();
    expect(native.assistantAsk.mock.calls[0][3]).toEqual({
      text: "When?", mode: "answer", scope: { type: "note", path: "Trip.md" }, history: [],
    });
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText(/12 tokens in, 3 tokens out/)).toBeVisible();
    expect(screen.getAllByText("On this computer").length).toBeGreaterThan(0);
    expect(native.assistantSaveChat).toHaveBeenCalledOnce();
  });

  it("shows what a remote provider receives and sends nothing until allowed", async () => {
    native.assistantState.mockResolvedValue(stateWith(remote, true));
    native.assistantAsk.mockResolvedValueOnce({ status: "failed", failure: { code: "consent-required", message: "Consent needed" } });
    native.assistantPreview.mockResolvedValue({ status: "done", value: {
      destination: remote.destination, consented: false, sources: [source], estimatedTokens: 420, model: "synthetic-model",
    } });
    const { user } = open();
    await ask(user, "When?");
    const consent = await screen.findByRole("region", { name: "Allow remote provider" });
    expect(consent).toHaveTextContent("https://cloud.invalid");
    expect(consent).toHaveTextContent("Trip.md");
    expect(consent).toHaveTextContent("This vault is encrypted");
    await user.click(within(consent).getByRole("button", { name: "Do not send" }));
    expect(native.assistantSetConsent).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Question" })).toHaveValue("When?");

    native.assistantAsk.mockResolvedValueOnce({ status: "failed", failure: { code: "consent-required", message: "Consent needed" } })
      .mockResolvedValueOnce(answer("Monday"));
    native.assistantSetConsent.mockResolvedValue(stateWith({ ...remote, consented: true }));
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(await screen.findByRole("button", { name: "Allow and send" }));
    expect(await screen.findByText("Monday")).toBeVisible();
    expect(native.assistantSetConsent).toHaveBeenCalledExactlyOnceWith("denote.ai-assistant", "/synthetic", "remote", "https://cloud.invalid");
  });

  it("streams, stops, and keeps the partial answer", async () => {
    let finish: (reply: AssistantReply<AssistantAnswer>) => void = () => {};
    native.assistantAsk.mockImplementation((_plugin, _scope, _run, _question, onEvent: (event: AskEvent) => void) => {
      onEvent({ type: "text", text: "Partial " });
      onEvent({ type: "text", text: "answer" });
      return new Promise((resolve) => { finish = resolve; });
    });
    native.assistantCancel.mockImplementation(async () => finish({ status: "failed", failure: { code: "cancelled", message: "Stopped" } }));
    const { user } = open();
    await ask(user, "When?");
    expect(await screen.findByText("Partial answer")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("This answer is incomplete.")).toBeVisible();
    expect(native.assistantCancel).toHaveBeenCalledExactlyOnceWith("denote.ai-assistant", native.assistantAsk.mock.calls[0][2]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("previews suggested changes and writes only the accepted one", async () => {
    native.assistantAsk.mockResolvedValue(answer("Shorter.\n=== EDIT Trip.md\n<<<<<<< SEARCH\nold\n=======\nnew\n>>>>>>> END"));
    native.assistantReviewChanges.mockResolvedValue([
      { type: "edit", path: "Trip.md", before: "old", after: "new", baseHash: "hash" },
      { type: "create", path: "Packing.md", after: "- Bag" },
      { type: "unusable", path: "Other.md", reason: "This note was not part of the question." },
    ]);
    const { user, onApplyChange } = open();
    await user.selectOptions(await screen.findByRole("combobox", { name: "Result" }), "changes");
    await ask(user, "Shorten");
    const diff = await screen.findByRole("region", { name: "Changes in Trip.md" });
    expect(within(diff).getByRole("deletion")).toHaveTextContent("old");
    expect(within(diff).getByRole("insertion")).toHaveTextContent("new");
    expect(onApplyChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Dismiss change to Packing.md" }));
    onApplyChange.mockRejectedValueOnce(new Error("Trip.md changed since this suggestion was made."));
    await user.click(screen.getByRole("button", { name: "Accept change to Trip.md" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("changed since");
    await user.click(screen.getByRole("button", { name: "Accept change to Trip.md" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Changes in Trip.md" })).not.toBeInTheDocument());
    expect(onApplyChange).toHaveBeenCalledTimes(2);
    expect(onApplyChange).toHaveBeenLastCalledWith(expect.objectContaining({ type: "edit", path: "Trip.md", baseHash: "hash" }));
    expect(native.assistantReviewChanges).toHaveBeenCalledWith("denote.ai-assistant", "/synthetic", expect.any(String), ["Trip.md"]);
  });

  it("explains a failure and leads to the fix", async () => {
    native.assistantAsk.mockResolvedValue({ status: "failed", failure: { code: "unreachable", message: "Ollama is not running." } });
    const { user } = open();
    await ask(user, "When?");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ollama is not running.");
    native.assistantAsk.mockResolvedValue(answer("Monday"));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Monday")).toBeVisible();
    expect(screen.getAllByRole("article", { name: "Your question" })).toHaveLength(1);
  });

  it("asks for a selection instead of guessing one", async () => {
    const readSelection = vi.fn<AssistantPanelProps["readSelection"]>(() => null);
    const { user } = open({ request: { id: 1, scope: "selection", mode: "changes" }, readSelection });
    await ask(user, "Shorten");
    expect(await screen.findByRole("alert")).toHaveTextContent("Select some text");
    expect(native.assistantAsk).not.toHaveBeenCalled();
    readSelection.mockReturnValue({ path: "Trip.md", text: "old", startLine: 3 });
    native.assistantAsk.mockResolvedValue(answer("Nothing to change."));
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await screen.findByText("Nothing to change.");
    expect(native.assistantAsk.mock.calls[0][3].scope).toEqual({ type: "selection", path: "Trip.md", text: "old", startLine: 3 });
  });

  it("sets up a provider, clears the typed key, and saves the vault model", async () => {
    native.assistantState.mockResolvedValue(stateWith(null));
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: "Set up the assistant" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Provider" }), "openai");
    await user.click(screen.getByRole("button", { name: "Add provider" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter an API key");
    native.assistantSaveProvider.mockResolvedValue({ ...stateWith(null), providers: [remote] });
    await user.type(screen.getByLabelText("API key"), "synthetic-key");
    await user.click(screen.getByRole("button", { name: "Add provider" }));
    expect(await screen.findByRole("button", { name: "Check Synthetic cloud" })).toBeVisible();
    expect(native.assistantSaveProvider.mock.calls[0][2]).toMatchObject({ kind: "openai", baseUrl: "", hasKey: false });
    expect(native.assistantSaveProvider.mock.calls[0][3]).toBe("synthetic-key");
    expect(document.body.innerHTML).not.toContain("synthetic-key");

    native.assistantSaveSettings.mockResolvedValue(stateWith(remote));
    await user.type(screen.getByRole("combobox", { name: "Model" }), "synthetic-model");
    await user.type(screen.getByRole("textbox", { name: /Never read/ }), "/Private/");
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await screen.findByText("Assistant settings saved for this vault.");
    expect(native.assistantSaveSettings.mock.calls[0][2]).toMatchObject({ model: "synthetic-model", excluded: ["Private"], embedding: null });
  });

  it("offers only servers on this computer for search by meaning", async () => {
    const hosted = { ...remote, id: "hosted", kind: "openai-compatible" as const, name: "Hosted server", baseUrl: "https://models.invalid" };
    native.assistantState.mockResolvedValue({ ...stateWith(local), providers: [local, hosted, remote] });
    const { user } = open();
    await screen.findByText(/synthetic-model by/);
    await user.click(screen.getByRole("button", { name: "Settings" }));
    const choices = within(screen.getByRole("combobox", { name: "Search by meaning" })).getAllByRole("option");
    expect(choices.map((choice) => choice.textContent)).toEqual(["Off, search by words only", "Ollama (on this computer)"]);
  });

  it("opens and deletes saved chats", async () => {
    native.assistantChats.mockResolvedValueOnce([{ id: "saved", title: "Trip dates", updatedAt: "2026-01-01T00:00:00Z" }]).mockResolvedValue([]);
    native.assistantLoadChat.mockResolvedValue({ id: "saved", title: "Trip dates", updatedAt: "2026-01-01T00:00:00Z",
      messages: [{ role: "user", text: "When?", mode: "answer" }] });
    const { user } = open();
    await user.click(screen.getByRole("button", { name: "History" }));
    await user.click(await screen.findByRole("button", { name: "Trip dates" }));
    expect(await screen.findByText("When?")).toBeVisible();
    native.assistantChats.mockResolvedValueOnce([{ id: "saved", title: "Trip dates", updatedAt: "2026-01-01T00:00:00Z" }]);
    await user.click(screen.getByRole("button", { name: "History" }));
    await user.click(await screen.findByRole("button", { name: "Delete all…" }));
    expect(native.assistantDeleteChats).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete all chats" }));
    expect(await screen.findByText("No saved chats for this vault.")).toBeVisible();
    expect(native.assistantDeleteChats).toHaveBeenCalledExactlyOnceWith("denote.ai-assistant", "/synthetic", null);
    expect(session.getSnapshot().messages).toEqual([]);
  });

  it("ignores an answer that arrives after the vault closed", async () => {
    let finish: (reply: AssistantReply<AssistantAnswer>) => void = () => {};
    native.assistantAsk.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const running = session.ask("When?", "answer", { type: "vault" }, "local");
    session.dispose();
    finish(answer("Late"));
    await running;
    expect(native.assistantCancel).toHaveBeenCalledOnce();
    expect(native.assistantSaveChat).not.toHaveBeenCalled();
    expect(session.getSnapshot().messages).toEqual([]);
  });
});
