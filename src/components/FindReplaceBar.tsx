import {
  ArrowDown,
  ArrowUp,
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  Regex,
  Replace,
  ReplaceAll,
  SlidersHorizontal,
  Undo2,
  WholeWord,
  X,
} from "lucide-react";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { errorMessage } from "../lib/api";
import {
  clearMatchHighlights,
  focusEditor,
  forgetShownText,
  highlightMatches,
  selectedText,
  selectionOffset,
} from "../lib/editorFind";
import { probeRegex } from "../lib/regexProbe";
import {
  escapePattern,
  findMatches,
  findPattern,
  type FindQuery,
  type ReplaceApplySummary,
  type ReplacePreview,
  type ReplaceRequest,
  type ReplaceScope,
  type ReplaceUndo,
} from "../lib/replace";
import type { SearchMatch } from "../types";

const MAX_UNDO_STEPS = 50;
/** Longer than this on every keystroke is felt while typing. */
const SLOW_HIGHLIGHT_MS = 4;
const TYPING_PAUSE_MS = 150;

/** Each request opens the bar, or refocuses it when it is already open. */
export interface FindBarRequest {
  id: number;
  replace: boolean;
}

interface FindReplaceBarProps {
  request: FindBarRequest | null;
  paneId: string;
  /** The open file, or null when it has no text to change. */
  file: { path: string; content: string; readOnly: boolean } | null;
  onClose: () => void;
  onNavigate: (match: SearchMatch, query: FindQuery, explicit: boolean) => void;
  onPreview: (request: ReplaceRequest) => Promise<ReplacePreview[]>;
  /** Replaces what was previewed, every match in scope, or one match. */
  onApply: (
    request: ReplaceRequest,
    selection: { previews?: ReplacePreview[]; only?: number },
  ) => Promise<ReplaceApplySummary>;
  onUndo: (entries: ReplaceUndo[]) => Promise<ReplaceApplySummary>;
}

type Options = Omit<ReplaceRequest, "find" | "replacement">;

export function FindReplaceBar({
  request,
  paneId,
  file,
  onClose,
  onNavigate,
  onPreview,
  onApply,
  onUndo,
}: FindReplaceBarProps) {
  const open = request !== null;
  // Moving one node keeps the bar's fields when another pane gets focus.
  const [host] = useState(() => {
    const element = document.createElement("div");
    element.className = "find-bar-host";
    return element;
  });
  const findRef = useRef<HTMLInputElement>(null);
  const [find, setFind] = useState("");
  const [replacement, setReplacement] = useState("");
  const [options, setOptions] = useState<Options>({
    matchCase: false,
    wholeWord: false,
    regex: false,
    preserveCase: false,
    scope: "current",
    pathPattern: "",
  });
  const [showReplace, setShowReplace] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [previews, setPreviews] = useState<ReplacePreview[] | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [undoSteps, setUndoSteps] = useState<ReplaceUndo[][]>([]);
  const [currentFrom, setCurrentFrom] = useState<number | null>(null);
  /** Where to show the next match from, once the matches are up to date. */
  const [resumeFrom, setResumeFrom] = useState<number | null>(null);
  const handledRequest = useRef(0);
  const previewVersion = useRef(0);

  const { matchCase, wholeWord, regex } = options;
  const query = useMemo<FindQuery>(
    () => ({ find, matchCase, wholeWord, regex }),
    [find, matchCase, regex, wholeWord],
  );
  const scope: ReplaceScope = options.scope === "current" && !file ? "vault" : options.scope;
  const replaceRequest: ReplaceRequest = { ...options, find, replacement, scope };
  const path = file?.path ?? null;
  const source = file?.content ?? "";
  const content = useDeferredValue(source);
  const { matches, error, ready } = useMatches(open && file !== null, content, query);
  const currentIndex = matches.findIndex(({ from }) => from === currentFrom);

  const pane = useCallback(
    () => document.querySelector(`[data-pane-id="${CSS.escape(paneId)}"] .editor-pane`),
    [paneId],
  );

  useLayoutEffect(() => {
    if (!open) return;
    pane()?.append(host);
    return () => host.remove();
  }, [host, open, pane]);

  useEffect(() => (open ? forgetShownText : undefined), [open]);

  const clearPreview = () => {
    previewVersion.current += 1;
    setPreviews(null);
    setMessage(null);
  };

  useLayoutEffect(() => {
    if (!request || handledRequest.current === request.id) return;
    handledRequest.current = request.id;
    const container = pane();
    const inBar = host.contains(document.activeElement);
    const selected = inBar ? null : selectedText(container);
    if (!inBar) {
      setResumeFrom(selectionOffset(
        container,
        source,
        selected === null ? null : { find: selected, matchCase, wholeWord, regex: false },
      ));
    }
    if (selected !== null) {
      clearPreview();
      setFind(regex ? escapePattern(selected) : selected);
    }
    if (request.replace) setShowReplace(true);
    findRef.current?.focus();
  }, [host, matchCase, pane, regex, request, source, wholeWord]);

  // The field holds the new text only after the render above.
  useEffect(() => {
    if (request) findRef.current?.select();
  }, [request]);

  useEffect(() => {
    setCurrentFrom(null);
  }, [path]);

  useEffect(() => {
    if (!open || !ready || content !== source || resumeFrom === null) return;
    setResumeFrom(null);
    const next = matches.find(({ from }) => from >= resumeFrom) ?? matches[0];
    setCurrentFrom(next?.from ?? null);
    if (next) onNavigate(next, query, false);
  }, [content, matches, onNavigate, open, query, ready, resumeFrom, source]);

  useMatchHighlights(open && ready && !error, pane, host, query);

  const setOption = <Key extends keyof Options>(key: Key, value: Options[Key]) => {
    if (key === "matchCase" || key === "wholeWord" || key === "regex") {
      setResumeFrom(currentFrom ?? 0);
    }
    clearPreview();
    setOptions((current) => ({ ...current, [key]: value }));
  };

  const step = (direction: 1 | -1) => {
    if (matches.length === 0) return;
    const index = currentIndex < 0
      ? direction > 0 ? 0 : matches.length - 1
      : (currentIndex + direction + matches.length) % matches.length;
    setCurrentFrom(matches[index].from);
    onNavigate(matches[index], query, true);
  };

  const close = () => {
    previewVersion.current += 1;
    setResumeFrom(null);
    setPreviews(null);
    setMessage(null);
    setUndoSteps([]);
    const container = pane();
    onClose();
    focusEditor(container);
  };

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (caught) {
      setMessage({ text: errorMessage(caught), failed: true });
    } finally {
      setBusy(false);
      // A button that turns disabled drops focus, and Escape with it.
      window.setTimeout(() => {
        if (document.activeElement === document.body) findRef.current?.focus();
      }, 0);
    }
  };

  const preview = () =>
    run(async () => {
      if (!find) {
        findRef.current?.focus();
        return;
      }
      clearPreview();
      const version = previewVersion.current;
      const next = await onPreview(replaceRequest);
      if (version !== previewVersion.current) return;
      setPreviews(next);
      setSelectedPaths(new Set(next.map((item) => item.path)));
      const total = next.reduce((sum, item) => sum + item.occurrences, 0);
      setMessage({
        text: total === 0
          ? "No results"
          : `${count(total, "match", "matches")} in ${count(next.length, "file")}`,
        failed: false,
      });
    });

  const replace = (only?: SearchMatch) =>
    run(async () => {
      if (!find) {
        findRef.current?.focus();
        return;
      }
      const selected = only
        ? undefined
        : previews?.filter((item) => selectedPaths.has(item.path));
      const summary = await onApply(replaceRequest, { previews: selected, only: only?.from });
      previewVersion.current += 1;
      setPreviews(null);
      if (summary.undo.length > 0) {
        setUndoSteps((steps) => [...steps, summary.undo].slice(-MAX_UNDO_STEPS));
      }
      if (only) setResumeFrom(only.to + summary.addedCharacters);
      setMessage(
        summary.replacedOccurrences === 0 && summary.failedFiles === 0
          ? { text: "No results", failed: false }
          : {
              text: `Replaced ${count(summary.replacedOccurrences, "match", "matches")} in ${
                count(summary.appliedFiles, "file")}${failures(summary, "changed")}`,
              failed: summary.failedFiles > 0,
            },
      );
    });

  const undo = () =>
    run(async () => {
      const entries = undoSteps[undoSteps.length - 1];
      if (!entries) return;
      const summary = await onUndo(entries);
      setUndoSteps((steps) => steps.slice(0, -1));
      setResumeFrom(currentFrom ?? 0);
      setMessage({
        text: `Restored ${count(summary.replacedOccurrences, "match", "matches")} in ${
          count(summary.appliedFiles, "file")}${failures(summary, "restored because they changed")}`,
        failed: summary.failedFiles > 0,
      });
    });

  if (!open) return null;

  const onFindKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (scope === "current") step(event.shiftKey ? -1 : 1);
    else void preview();
  };
  const readOnly = scope === "current" && file?.readOnly === true;
  const canReplace = find !== "" && !busy && !readOnly && !error &&
    (scope !== "current" || matches.length > 0) &&
    (scope !== "files" || options.pathPattern.trim() !== "") &&
    (previews === null || selectedPaths.size > 0);
  const expanded = showOptions || scope !== "current";
  const current = matches[currentIndex] ?? matches[0];
  const results = !find || scope !== "current"
    ? ""
    : error
      ? "Error"
      : !ready
        ? "…"
        : matches.length === 0
          ? "No results"
          : currentIndex < 0
            ? count(matches.length, "result")
            : `${(currentIndex + 1).toLocaleString()} of ${matches.length.toLocaleString()}`;
  const notice = error && find ? { text: error, failed: true } : message;

  return createPortal(
    <section
      className="find-bar"
      role="search"
      aria-label="Find and replace"
      data-expanded={expanded}
      onMouseDown={(event) => {
        // Clicking a control keeps the caret in the field, so Enter and Escape work on.
        if (!(event.target instanceof HTMLInputElement && event.target.type === "text")) {
          event.preventDefault();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        type="button"
        className="icon-button find-bar__disclosure"
        aria-label="Toggle replace"
        title="Toggle replace"
        aria-expanded={showReplace}
        onClick={() => setShowReplace((shown) => !shown)}
      >
        {showReplace
          ? <ChevronDown aria-hidden="true" size={15} />
          : <ChevronRight aria-hidden="true" size={15} />}
      </button>
      <div className="find-bar__rows">
        <div className="find-bar__row">
          <div className="find-bar__field" data-invalid={Boolean(error && find)}>
            <input
              ref={findRef}
              type="text"
              aria-label="Find"
              aria-invalid={Boolean(error && find)}
              placeholder="Find"
              spellCheck={false}
              value={find}
              onChange={(event) => {
                setFind(event.currentTarget.value);
                setResumeFrom(currentFrom ?? 0);
                clearPreview();
              }}
              onKeyDown={onFindKeyDown}
            />
            <Toggle label="Match case" pressed={matchCase} onChange={(value) => setOption("matchCase", value)}>
              <CaseSensitive aria-hidden="true" size={15} />
            </Toggle>
            <Toggle label="Match whole word" pressed={wholeWord} onChange={(value) => setOption("wholeWord", value)}>
              <WholeWord aria-hidden="true" size={15} />
            </Toggle>
            <Toggle label="Use regular expression" pressed={regex} onChange={(value) => setOption("regex", value)}>
              <Regex aria-hidden="true" size={13} />
            </Toggle>
          </div>
          <span className="find-bar__count" role="status">{results}</span>
          <Action label="Previous match" disabled={scope !== "current" || matches.length === 0} onClick={() => step(-1)}>
            <ArrowUp aria-hidden="true" size={15} />
          </Action>
          <Action label="Next match" disabled={scope !== "current" || matches.length === 0} onClick={() => step(1)}>
            <ArrowDown aria-hidden="true" size={15} />
          </Action>
          <button
            type="button"
            className="icon-button"
            aria-label="Advanced options"
            title="Advanced options"
            aria-expanded={expanded}
            disabled={scope !== "current"}
            onClick={() => setShowOptions((shown) => !shown)}
          >
            <SlidersHorizontal aria-hidden="true" size={14} />
          </button>
          <Action label="Close find" onClick={close}>
            <X aria-hidden="true" size={15} />
          </Action>
        </div>

        {showReplace ? (
          <div className="find-bar__row">
            <div className="find-bar__field">
              <input
                type="text"
                aria-label="Replace with"
                placeholder="Replace"
                spellCheck={false}
                value={replacement}
                onChange={(event) => {
                  setReplacement(event.currentTarget.value);
                  clearPreview();
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  if (scope !== "current") void preview();
                  else if (canReplace) void replace(current);
                }}
              />
              <Toggle
                label="Preserve case"
                pressed={options.preserveCase}
                onChange={(value) => setOption("preserveCase", value)}
              >
                <span aria-hidden="true" className="find-bar__glyph">AB</span>
              </Toggle>
            </div>
            <Action
              label="Replace"
              disabled={!canReplace || scope !== "current"}
              onClick={() => void replace(current)}
            >
              <Replace aria-hidden="true" size={15} />
            </Action>
            <Action
              label={previews ? "Replace selected" : "Replace all"}
              disabled={!canReplace}
              onClick={() => void replace()}
            >
              <ReplaceAll aria-hidden="true" size={15} />
            </Action>
          </div>
        ) : null}

        {expanded ? (
          <div className="find-bar__options">
            <fieldset>
              <legend className="sr-only">Scope</legend>
              {([
                ["current", "Current file"],
                ["vault", "Entire vault"],
                ["files", "Files matching"],
              ] as const).map(([value, label]) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="find-scope"
                    checked={scope === value}
                    disabled={value === "current" && !file}
                    onChange={() => setOption("scope", value)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            {scope === "files" ? (
              <label className="find-bar__pattern">
                <span>File path pattern (regular expression)</span>
                <input
                  type="text"
                  spellCheck={false}
                  placeholder="^docs/.*\.md$"
                  value={options.pathPattern}
                  onChange={(event) => setOption("pathPattern", event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void preview();
                  }}
                />
              </label>
            ) : null}
            <button
              type="button"
              className="secondary-button"
              disabled={busy || !find}
              onClick={() => void preview()}
            >
              Preview changes
            </button>
          </div>
        ) : null}

        {busy || notice || readOnly || undoSteps.length > 0 ? (
          <div className="find-bar__notice">
            <span role="status" data-failed={!busy && notice?.failed}>
              {busy
                ? "Working…"
                : notice?.text ?? (readOnly ? "This file is in read mode" : "")}
            </span>
            {undoSteps.length > 0 ? (
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => void undo()}
              >
                <Undo2 aria-hidden="true" size={13} />
                Undo replace
              </button>
            ) : null}
          </div>
        ) : null}

        {previews && previews.length > 0 ? (
          <PreviewList previews={previews} selected={selectedPaths} onChange={setSelectedPaths} />
        ) : null}
      </div>
    </section>,
    host,
  );
}

function count(value: number, one: string, many = `${one}s`): string {
  return `${value.toLocaleString()} ${value === 1 ? one : many}`;
}

function failures({ failedFiles }: ReplaceApplySummary, verb: string): string {
  return failedFiles > 0 ? `. ${count(failedFiles, "file")} could not be ${verb}` : "";
}

function useMatches(active: boolean, content: string, query: FindQuery) {
  // A regular expression runs here only after a worker finished it in time.
  const [probe, setProbe] = useState<{ query: FindQuery; error: string | null } | null>(null);
  const probed = !query.regex || !query.find || probe?.query === query;
  const invalid = useMemo(() => {
    try {
      if (query.find) findPattern(query);
      return null;
    } catch (caught) {
      return errorMessage(caught);
    }
  }, [query]);

  useEffect(() => {
    if (!active || probed || invalid) return;
    const controller = new AbortController();
    probeRegex([content], query, controller.signal).then(
      () => setProbe({ query, error: null }),
      (caught: unknown) => {
        if (!controller.signal.aborted) setProbe({ query, error: errorMessage(caught) });
      },
    );
    return () => controller.abort();
  }, [active, content, invalid, probed, query]);

  const failure = invalid ?? (query.regex && probe?.query === query ? probe.error : null);
  const found = useMemo<{ matches: SearchMatch[]; error: string | null }>(() => {
    if (!active || !probed || failure) return { matches: [], error: failure };
    try {
      return { matches: findMatches(content, query), error: null };
    } catch (caught) {
      return { matches: [], error: errorMessage(caught) };
    }
  }, [active, content, failure, probed, query]);
  return { ...found, ready: probed };
}

function useMatchHighlights(
  active: boolean,
  pane: () => Element | null,
  host: HTMLElement,
  query: FindQuery,
) {
  useEffect(() => {
    const container = pane();
    if (!active || !container) return;
    let frame = 0;
    let timer = 0;
    let slow = false;
    const highlight = () => {
      const started = performance.now();
      try {
        highlightMatches(container, query);
      } catch (caught) {
        console.error("Unable to highlight matches", caught);
      }
      slow = performance.now() - started > SLOW_HIGHLIGHT_MS;
    };
    const refresh = () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      // In a large page the marks wait until typing pauses.
      if (slow) timer = window.setTimeout(highlight, TYPING_PAUSE_MS);
      else frame = window.requestAnimationFrame(highlight);
    };
    const observer = new MutationObserver((records) => {
      if (records.some(({ target }) => !host.contains(target))) refresh();
    });
    observer.observe(container, {
      // Another tab can show an editor that was only hidden.
      attributes: true, attributeFilter: ["hidden"],
      childList: true, characterData: true, subtree: true,
    });
    refresh();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      clearMatchHighlights();
    };
  }, [active, host, pane, query]);
}

interface ControlProps {
  label: string;
  children: ReactNode;
}

function Toggle({ label, pressed, onChange, children }: ControlProps & {
  pressed: boolean;
  onChange: (pressed: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={() => onChange(!pressed)}
    >
      {children}
    </button>
  );
}

function Action({ label, disabled = false, onClick, children }: ControlProps & {
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function PreviewList({ previews, selected, onChange }: {
  previews: ReplacePreview[];
  selected: Set<string>;
  onChange: (selected: Set<string>) => void;
}) {
  return (
    <>
      {previews.length > 1 ? (
        <div className="replace-preview-actions">
          <button type="button" onClick={() => onChange(new Set(previews.map(({ path }) => path)))}>
            Select all
          </button>
          <button type="button" onClick={() => onChange(new Set())}>Select none</button>
        </div>
      ) : null}
      <div className="replace-preview-list">
        {previews.map((item) => (
          <label className="replace-preview" key={item.path}>
            <input
              type="checkbox"
              checked={selected.has(item.path)}
              onChange={(event) => {
                const next = new Set(selected);
                if (event.currentTarget.checked) next.add(item.path);
                else next.delete(item.path);
                onChange(next);
              }}
            />
            <span>
              <strong>{item.path}</strong>
              <small>{count(item.occurrences, "match", "matches")}</small>
              <del>{item.beforeSnippet}</del>
              <ins>{item.afterSnippet}</ins>
            </span>
          </label>
        ))}
      </div>
    </>
  );
}
