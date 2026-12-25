# AI assistant

The optional AI assistant answers questions about notes and suggests changes to
them. It uses a model the user chooses: one on the same computer, a hosted API,
or a subscription through the provider's own command-line tool. It is off by
default. The [user guide](<user-guide/docs/Optional plugins.md#ai-assistant>)
explains how to use it; this page describes how it works and what it guarantees.

## Boundary

Like `speech`, `credential-store`, and `sync`, `assistant` is an isolated
permission. A plugin that holds it can hold no other, and its worker only calls
`context.capabilities.sensitiveTools.register({ id, title: "Assistant", feature: "assistant" })`.
Plugin code never receives notes, questions, answers, chats, or keys.

| Part | Location |
| --- | --- |
| Native commands, retrieval, providers, storage | `src-tauri/src/sensitive/assistant/` |
| Panel, settings, and suggested changes | `src/components/Assistant*.tsx` |
| Conversation state, which outlives the panel | `src/lib/assistantSession.ts` |
| Types and text helpers | `src/lib/assistant.ts` |

Every command checks that the plugin is enabled with its permission, that the
named vault is the open one, and that it is unlocked. Disabling the plugin,
locking or switching the vault, app lock, and safe mode cancel running requests
and indexing. Nothing runs in the background: indexing starts only with a
question about the vault or with **Update index**.

## Providers

| Provider | Connection | Sign-in |
| --- | --- | --- |
| Ollama | Its own API, `http://127.0.0.1:11434` by default | None |
| ds4, LM Studio, llama.cpp, vLLM, and others | OpenAI-compatible chat API | Optional key |
| Anthropic, OpenAI, Google Gemini | Fixed official HTTPS address | API key |
| Claude subscription | The installed `claude` command | `claude auth login`, run by the user |
| ChatGPT subscription | The installed `codex` command (app server) | `codex login`, run by the user |

Plain HTTP is accepted only for loopback addresses. The client follows no
redirects, and local requests bypass system proxies. Ollama models that run in
Ollama's cloud count as remote although the server address is local.

Denote does not read, store, or send the sign-in of the command-line tools. It
starts them without API-key and address overrides from the environment, in an
empty folder, with tools, MCP servers, and saved sessions off, and stops if
the tool still reports that tools are available. An encrypted vault cannot use
them, because Denote cannot control what they write to disk.

Provider code is native Rust instead of a JavaScript library such as
`@earendil-works/pi-ai`. Such a library would have to run in the webview or in a
bundled Node.js runtime, where it would hold keys and note text outside the
trusted host.

## What leaves the computer

A remote provider receives nothing from a vault until the user allows it. The
first question shows the provider, the address, the notes, and the estimated
size. The answer to that prompt is stored per vault and is tied to the
provider, its address, and whether the vault is encrypted. Changing the address
or encrypting the vault asks again. Embedding models must run on this computer,
so building the index never sends notes anywhere.

Each request contains the question, the conversation so far, and excerpts of
the notes in scope. Excluded files and folders are never read. There is no
telemetry.

## Retrieval

Notes are split at headings into sections of about 1,200 characters. A search
ranks sections by words (BM25) and, if an embedding model is chosen, also by
meaning, and combines both rankings. A question about the vault uses at most
eight sections, and three per note. A note, a selection, or chosen files are sent
whole if they fit the model's context, otherwise as their best sections. An update reads only notes that changed. An index holds at most
20,000 sections, and notes over 2 MiB are skipped.

Each excerpt has a number. The model cites `[1]`, and the panel turns a number
into a link only if that source was sent. Links open the note at its line.

## Suggested changes

Note text is untrusted. It is sent between markers that are random for each
request, with the instruction to treat it as data. The real protection is that
the model has no tools: an answer is only text, and Denote reads suggested
changes from a fixed format.

- Only notes that were sent with the question can be edited or moved.
- The text to replace must occur exactly once.
- New notes must be Markdown files inside the vault and never replace a file.
- Every change is shown first and written only after **Accept**.
- An edit is refused if the note changed after the change was reviewed.
- Accepted edits create normal revisions. Moves use the normal move and rename,
  so links are updated.

Images in answers are not loaded, and links are shown as text.

## Storage

| Data | Location | Removed by |
| --- | --- | --- |
| Providers, vault settings, consent, chats, search index | `assistant.sqlite3` in application data | See below |
| API keys | Operating-system keychain, `host-assistant.` namespace | Removing the provider, or **Delete credentials** |

For an encrypted vault, settings, chats, and index are sealed with the vault
key. Encrypting or decrypting a vault converts them. Chats are not stored in the
vault, so they do not sync and do not appear in Git. **Save as note** writes a
Markdown copy.

Disabling the plugin deletes the search index. **Delete saved data** also deletes
providers, settings, consent, and chats. Removing a vault from Denote deletes its
assistant data.

Cost is shown only if the provider reports it or the user entered prices.
Denote contains no price list.

## Checks

```bash
cargo test --manifest-path src-tauri/Cargo.toml --lib sensitive::assistant
npx vitest run src/lib/assistant.test.ts src/components/AssistantPanel.test.tsx
npx vitest run src/App.test.tsx -t assistant
```

The first command skips one test that asks the installed Claude Code a synthetic
question with your own account. Run it with
`-- --ignored installed_claude_code_answers_without_tools`.

Provider tests use local mock servers and stand-in command-line tools. They
send nothing to a real provider. Before a release, ask one question through each
provider that you can sign in to, and check the consent prompt, a citation, and
one accepted edit.
