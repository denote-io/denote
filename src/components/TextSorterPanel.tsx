import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
} from "react";
import {
  MAX_PLUGIN_TEXT_SORTER_CAPTURE_BYTES,
  type PluginTextSorterBlurb,
  type PluginTextSorterCategory,
  type PluginTextSorterEdit,
  type PluginTextSorterResult,
  type PluginTextSorterTarget,
} from "@denote/plugin-sdk";
import { errorMessage } from "../lib/api";
import type { PluginTextSorterContribution } from "../plugins/workerRuntime";

interface TextSorterPanelProps {
  provider: PluginTextSorterContribution;
  /** Changes when the inbox, the notes, or the folders may have changed. */
  revision: unknown;
  /** Keeps unsent text while the panel is closed. */
  draft: MutableRefObject<string>;
  sortText: (
    provider: PluginTextSorterContribution,
    edit: PluginTextSorterEdit | null,
  ) => Promise<PluginTextSorterResult>;
  fileText: (
    provider: PluginTextSorterContribution,
    blurb: PluginTextSorterBlurb,
  ) => Promise<PluginTextSorterResult>;
  onOpenFile: (path: string) => Promise<void>;
  onError: (error: unknown) => void;
}

const REFRESH_DELAY_MS = 150;
const UNSORTED = "Unsorted";
const isMac = /Mac|iPhone|iPad/i.test(navigator.platform);

export function TextSorterPanel({
  provider,
  revision,
  draft,
  sortText,
  fileText,
  onOpenFile,
  onError,
}: TextSorterPanelProps) {
  const headingId = useId();
  const [text, setText] = useState(draft.current);
  const [result, setResult] = useState<PluginTextSorterResult | null>(null);
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState("Sorting…");
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const workingRef = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const items = useRef(new Map<string, HTMLLIElement>());
  const pendingFocus = useRef<string | "input" | null>(null);
  const tooLong = new TextEncoder().encode(text).byteLength > MAX_PLUGIN_TEXT_SORTER_CAPTURE_BYTES;
  const groups = useMemo(() => groupBlurbs(result?.blurbs ?? []), [result]);
  const fileable = result?.blurbs.filter((blurb) => blurb.target !== null) ?? [];
  const count = result?.blurbs.length ?? 0;

  useEffect(() => {
    const request = ++generation.current;
    const timer = window.setTimeout(() => {
      if (workingRef.current) return;
      void sortText(provider, null).then(
        (next) => {
          if (generation.current !== request) return;
          setResult(next);
          setStatus((current) => (current === "Sorting…" ? "" : current));
        },
        (error) => {
          if (generation.current !== request) return;
          setResult(null);
          setStatus(errorMessage(error));
          onError(error);
        },
      );
    }, REFRESH_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      generation.current += 1;
    };
  }, [onError, provider, retry, revision, sortText, working]);

  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (target === null || working) return;
    pendingFocus.current = null;
    const control =
      target === "input"
        ? input.current
        : items.current.get(target)?.querySelector<HTMLElement>("button, select");
    (control ?? input.current)?.focus();
  }, [result, working]);

  const run = async (
    action: () => Promise<PluginTextSorterResult>,
    done: (next: PluginTextSorterResult) => string,
  ) => {
    if (workingRef.current) return;
    workingRef.current = true;
    generation.current += 1;
    setWorking(true);
    try {
      const next = await action();
      setResult(next);
      setStatus(done(next));
    } catch (error) {
      setStatus(errorMessage(error));
      onError(error);
    } finally {
      workingRef.current = false;
      setWorking(false);
    }
  };

  const updateText = (value: string) => {
    draft.current = value;
    setText(value);
  };

  const capture = () => {
    if (text.trim() === "" || tooLong) return;
    pendingFocus.current = "input";
    const known = new Set(result?.blurbs.map((blurb) => blurb.id));
    void run(
      async () => {
        const next = await sortText(provider, { type: "capture", text });
        updateText("");
        return next;
      },
      (next) => {
        const added = next.blurbs.filter((blurb) => !known.has(blurb.id));
        return added.length === 1
          ? `Added to ${label(added[0].category ?? UNSORTED, added[0].subcategory)}.`
          : `Added ${added.length} texts.`;
      },
    );
  };

  const assign = (blurb: PluginTextSorterBlurb, value: string) => {
    const [category, subcategory] = JSON.parse(value) as [string | null, string | null];
    pendingFocus.current = null;
    void run(
      () => sortText(provider, { type: "assign", blurbId: blurb.id, category, subcategory }),
      () => (category === null ? "Sorted automatically." : `Moved to ${label(category, subcategory)}.`),
    );
  };

  const file = (blurb: PluginTextSorterBlurb) => {
    const index = result?.blurbs.indexOf(blurb) ?? -1;
    pendingFocus.current =
      result?.blurbs[index + 1]?.id ?? result?.blurbs[index - 1]?.id ?? "input";
    void run(
      () => fileText(provider, blurb),
      () => `Filed into ${blurb.target!.path}.`,
    );
  };

  const fileAll = () => {
    pendingFocus.current = "input";
    let filed = 0;
    void run(
      async () => {
        let next = result!;
        for (const blurb of fileable) {
          next = await fileText(provider, blurb);
          setResult(next);
          filed += 1;
          setStatus(`Filed ${filed} of ${fileable.length} texts…`);
        }
        return next;
      },
      () => `Filed ${filed} text${filed === 1 ? "" : "s"}.`,
    );
  };

  return (
    <section
      className="sidebar-view text-sorter-panel"
      aria-labelledby={headingId}
      aria-busy={working}
    >
      <div className="sidebar-view__title">
        <h2 id={headingId}>{provider.title}</h2>
        {result ? <span>{count} text{count === 1 ? "" : "s"}</span> : null}
      </div>
      <form
        className="text-sorter-panel__capture"
        onSubmit={(event) => {
          event.preventDefault();
          capture();
        }}
      >
        <label>
          New text
          <textarea
            ref={input}
            rows={4}
            value={text}
            placeholder="Type or paste anything"
            aria-invalid={tooLong}
            onChange={(event) => updateText(event.currentTarget.value)}
            onKeyDown={(event: KeyboardEvent) => {
              const primary = isMac ? event.metaKey : event.ctrlKey;
              if (event.key === "Enter" && primary && !event.nativeEvent.isComposing) {
                event.preventDefault();
                capture();
              }
            }}
          />
        </label>
        <div>
          <small>{tooLong ? "Use up to 64 KiB at a time." : isMac ? "⌘↩ to add" : "Ctrl+Enter to add"}</small>
          <button
            type="submit"
            className="primary-button"
            disabled={working || tooLong || text.trim() === ""}
          >
            Add
          </button>
        </div>
      </form>
      <p className="text-sorter-panel__status" role="status" aria-live="polite">
        {status}
      </p>
      {result?.notices.map((notice) => (
        <p className="text-sorter-panel__notice" key={notice}>{notice}</p>
      ))}
      {count > 0 ? (
        <div className="text-sorter-panel__actions">
          <button type="button" className="secondary-button" onClick={() => void onOpenFile(provider.notePath).catch(onError)}>
            Open note
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={working || count < 2}
            title="Rewrite the inbox note in this order"
            onClick={() => void run(() => sortText(provider, { type: "arrange" }), () => `Arranged ${provider.notePath}.`)}
          >
            Arrange note
          </button>
          {fileable.length > 1 ? (
            <button type="button" className="secondary-button" disabled={working} onClick={fileAll}>
              File all {fileable.length}
            </button>
          ) : null}
        </div>
      ) : null}
      {groups.map((category) => (
        <section className="text-sorter-group" key={category.name} aria-label={category.name}>
          <h3>
            {category.name} <span>{category.count}</span>
          </h3>
          {category.groups.map((group) => (
            <div key={group.name ?? ""}>
              {group.name ? <h4>{group.name}</h4> : null}
              <ul>
                {group.blurbs.map((blurb) => (
                  <li
                    key={blurb.id}
                    ref={(element) => {
                      if (element) items.current.set(blurb.id, element);
                      else items.current.delete(blurb.id);
                    }}
                  >
                    <p>{blurb.text}</p>
                    {blurb.assigned ? (
                      <small>Chosen by you</small>
                    ) : blurb.terms.length > 0 ? (
                      <small>Matched: {blurb.terms.join(", ")}</small>
                    ) : null}
                    <div className="text-sorter-item__actions">
                      <CategorySelect
                        blurb={blurb}
                        categories={result?.categories ?? []}
                        disabled={working}
                        onChange={(value) => assign(blurb, value)}
                      />
                      {blurb.target ? (
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={working}
                          title={blurb.target.path}
                          onClick={() => file(blurb)}
                        >
                          {destinationLabel(blurb.target)}
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
      {result && count === 0 ? (
        <div className="text-sorter-panel__empty">
          <p>The inbox is empty.</p>
          <p>Add a text above. Denote keeps it in {provider.notePath}.</p>
        </div>
      ) : null}
      {!result && !working && status !== "Sorting…" ? (
        <button type="button" className="secondary-button" onClick={() => setRetry((value) => value + 1)}>
          Try again
        </button>
      ) : null}
    </section>
  );
}

function CategorySelect({
  blurb,
  categories,
  disabled,
  onChange,
}: {
  blurb: PluginTextSorterBlurb;
  categories: PluginTextSorterCategory[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const automatic = JSON.stringify([null, null]);
  return (
    <select
      aria-label={`Category for ${blurb.text.slice(0, 60)}`}
      value={blurb.assigned ? JSON.stringify([blurb.category, blurb.subcategory]) : automatic}
      disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.value)}
    >
      <option value={automatic}>Automatic</option>
      {categories.map((category) => (
        <optgroup label={category.name} key={category.name}>
          <option value={JSON.stringify([category.name, null])}>{category.name}</option>
          {category.subcategories.map((subcategory) => (
            <option value={JSON.stringify([category.name, subcategory])} key={subcategory}>
              {label(category.name, subcategory)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

interface CategoryGroup {
  name: string;
  count: number;
  groups: { name: string | null; blurbs: PluginTextSorterBlurb[] }[];
}

function groupBlurbs(blurbs: readonly PluginTextSorterBlurb[]): CategoryGroup[] {
  const categories: CategoryGroup[] = [];
  for (const blurb of blurbs) {
    const name = blurb.category ?? UNSORTED;
    let category = categories.find((candidate) => candidate.name === name);
    if (!category) {
      category = { name, count: 0, groups: [] };
      categories.push(category);
    }
    category.count += 1;
    const group = category.groups.find((candidate) => candidate.name === blurb.subcategory);
    if (group) group.blurbs.push(blurb);
    else category.groups.push({ name: blurb.subcategory, blurbs: [blurb] });
  }
  return categories;
}

function label(category: string, subcategory: string | null): string {
  return subcategory ? `${category} → ${subcategory}` : category;
}

function destinationLabel({ path, create }: PluginTextSorterTarget): string {
  const segments = path.split("/");
  const name = segments.pop()!.replace(/\.(?:md|markdown)$/i, "");
  return create ? `New note in ${segments.pop() ?? "vault"}` : `Add to ${name}`;
}
