import type { CodeBlockEditorProps } from "@mdxeditor/editor";
import { Code2, Copy, Download } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
  type ReactNode,
} from "react";
import { api, errorMessage } from "../lib/api";
import type {
  PluginDiagramRenderResult,
  PluginDiagramTheme,
} from "@denote/plugin-sdk";
import {
  currentDiagramTheme,
  type DiagramEditorBinding,
} from "../plugins/diagramRenderers";
import { DenoteCodeBlockEditor } from "./DenoteCodeBlockEditor";
import { FormulaDrawing, formulaSvg } from "./FormulaDrawing";

const DiagramBindingContext =
  createContext<DiagramEditorBinding | undefined>(undefined);

export function DiagramCodeBlockSettingsProvider({
  binding,
  children,
}: {
  binding?: DiagramEditorBinding;
  children: ReactNode;
}) {
  useEffect(
    () => () => {
      if (binding) {
        binding.releaseScope(binding.scopeId);
      }
    },
    [binding?.releaseScope, binding?.scopeId],
  );
  return (
    <DiagramBindingContext.Provider value={binding}>
      {children}
    </DiagramBindingContext.Provider>
  );
}

/** Draws source with the plugin for its language. Without source it waits. */
export function useDiagram(language: string, source: string | null, theme: PluginDiagramTheme) {
  const binding = useContext(DiagramBindingContext);
  const renderDiagram = binding?.renderDiagram;
  const scopeId = binding?.scopeId;
  const renderer = binding?.renderers.find((candidate) =>
    candidate.languages.includes(language.trim().toLocaleLowerCase()),
  );
  const [result, setResult] = useState<PluginDiagramRenderResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (source === null) return;
    if (!renderDiagram || !renderer || scopeId === undefined) {
      setResult(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    void renderDiagram(renderer, { source, theme }, scopeId, controller.signal)
      .then((next) => {
        if (active) setResult(next);
      })
      .catch((caught) => {
        if (!active || (caught instanceof Error && caught.name === "AbortError")) {
          return;
        }
        setResult({
          status: "error",
          error: {
            code: "RENDER_ERROR",
            message: errorMessage(caught),
          },
        });
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [source, renderDiagram, renderer, scopeId, theme]);
  return { binding, result, loading };
}

const MERMAID_LABELS = { name: "Mermaid diagram", noun: "diagram", file: "mermaid-diagram.svg" };
const MATH_LABELS = { name: "Formula", noun: "formula", file: "formula.svg" };

export function DiagramCodeBlockEditor(props: CodeBlockEditorProps) {
  const root = useRef<HTMLElement>(null);
  const theme = useDiagramTheme(root);
  const { binding, result, loading } = useDiagram(props.language, props.code, theme);
  const [showSource, setShowSource] = useState(false);
  const [focusLine, setFocusLine] = useState<number | undefined>();
  const [focusRequest, setFocusRequest] = useState(0);
  const [status, setStatus] = useState("");
  const labels = props.language.trim().toLocaleLowerCase() === "math" ? MATH_LABELS : MERMAID_LABELS;
  const { name, noun, file } = labels;
  const title = `${noun[0].toLocaleUpperCase()}${noun.slice(1)}`;

  useEffect(() => setStatus(""), [props.code, theme]);
  useEffect(() => {
    if (result?.status !== "error") return;
    setShowSource(true);
    setFocusLine(result.error.line);
  }, [result]);

  const success = result?.status === "success" ? result : null;
  const formula = useMemo(() => success && labels === MATH_LABELS ? formulaSvg(success.svg) : null, [success, labels]);
  const failure = result?.status === "error" ? result.error : null;
  const sourceLabel = showSource
    ? `Hide ${noun} source`
    : `Show ${noun} source`;

  const focusSource = (line?: number) => {
    setShowSource(true);
    setFocusLine(line);
    setFocusRequest((current) => current + 1);
  };

  const copySvg = async () => {
    if (!success) {
      return;
    }
    try {
      await api.copyFileContent(success.svg);
      setStatus(`${title} SVG copied.`);
    } catch (caught) {
      setStatus(`Unable to copy ${noun} SVG: ${errorMessage(caught)}`);
    }
  };

  const exportSvg = async () => {
    if (!success || !binding) {
      return;
    }
    try {
      const exported = await binding.exportSvg(file, success.svg);
      setStatus(exported ? `${title} SVG exported.` : `${title} export cancelled.`);
    } catch (caught) {
      setStatus(`Unable to export ${noun} SVG: ${errorMessage(caught)}`);
    }
  };

  return (
    <section ref={root} className="diagram-code-block" aria-label={`${name} block`}>
      <div className="diagram-code-block__toolbar" role="toolbar" aria-label={`${title} actions`}>
        <button
          type="button"
          aria-label={sourceLabel}
          title={sourceLabel}
          onClick={() => {
            if (showSource) {
              setShowSource(false);
            } else {
              focusSource(failure?.line);
            }
          }}
        >
          <Code2 aria-hidden="true" size={14} />
        </button>
        <button
          type="button"
          aria-label={`Copy ${noun} SVG`}
          title={`Copy ${noun} SVG`}
          disabled={!success}
          onClick={() => void copySvg()}
        >
          <Copy aria-hidden="true" size={14} />
        </button>
        <button
          type="button"
          aria-label={`Export ${noun} SVG`}
          title={`Export ${noun} SVG`}
          disabled={!success}
          onClick={() => void exportSvg()}
        >
          <Download aria-hidden="true" size={14} />
        </button>
      </div>
      {loading ? (
        <p className="diagram-code-block__status" role="status" aria-live="polite">
          {`Rendering ${labels === MATH_LABELS ? noun : name}…`}
        </p>
      ) : null}
      {formula ? (
        <div className="diagram-code-block__formula" role="img" aria-label={`Formula ${props.code}`}>
          <FormulaDrawing svg={formula} />
        </div>
      ) : success ? (
        <figure
          className="diagram-code-block__figure"
          aria-label={success.accessibleName}
        >
          <iframe
            className="diagram-code-block__frame"
            title={`Rendered ${labels === MATH_LABELS ? noun : name}`}
            aria-hidden="true"
            sandbox=""
            srcDoc={diagramDisplayDocument(success.svg)}
          />
          <figcaption>{success.accessibleName}</figcaption>
        </figure>
      ) : null}
      {failure ? (
        <div className="diagram-code-block__error" role="status" aria-live="polite">
          <strong>{`${name} error`}</strong>
          <span>{failure.message}</span>
          {failure.line ? (
            <button
              type="button"
              onClick={() => focusSource(failure.line)}
            >
              {locationLabel(failure.line, failure.column)}
            </button>
          ) : (
            <span>{`Check the ${noun} source below.`}</span>
          )}
        </div>
      ) : null}
      {showSource || failure ? (
        <DenoteCodeBlockEditor
          {...props}
          focusLine={focusLine}
          focusRequest={focusRequest}
        />
      ) : null}
      {status ? (
        <p className="sr-only" role="status" aria-live="polite">
          {status}
        </p>
      ) : null}
    </section>
  );
}

function useDiagramTheme(root: RefObject<HTMLElement | null>): PluginDiagramTheme {
  const [theme, setTheme] = useState(() => currentDiagramTheme());
  useEffect(() => {
    const update = () => setTheme(currentDiagramTheme(root.current));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    const scope = root.current?.closest("[data-slide-theme]");
    if (scope) observer.observe(scope, { attributes: true, attributeFilter: ["data-slide-theme"] });
    const media = [
      window.matchMedia?.("(forced-colors: active)"),
      window.matchMedia?.("(prefers-contrast: more)"),
    ].filter((query): query is MediaQueryList => query !== undefined);
    for (const query of media) {
      query.addEventListener("change", update);
    }
    return () => {
      observer.disconnect();
      for (const query of media) {
        query.removeEventListener("change", update);
      }
    };
  }, [root]);
  return theme;
}

function locationLabel(line: number, column?: number): string {
  return column ? `Line ${line}, column ${column}` : `Line ${line}`;
}

function diagramDisplayDocument(svg: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; font-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<style>
html, body { margin: 0; min-height: 100%; background: transparent; }
body { display: grid; place-items: center; padding: 8px; box-sizing: border-box; }
svg { display: block; max-width: 100%; height: auto; }
@media (forced-colors: active) { svg { forced-color-adjust: auto; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
</style>
</head>
<body>${svg}</body>
</html>`;
}
