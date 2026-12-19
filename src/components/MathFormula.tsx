import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useLexicalEditable } from "@lexical/react/useLexicalEditable";
import { $getNodeByKey, $isNodeSelection, $getSelection, COMMAND_PRIORITY_LOW, KEY_ENTER_COMMAND, type LexicalEditor, type NodeKey } from "lexical";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { mathTex, withMathTex } from "../lib/mathMarkdown";
import { useDiagram } from "./DiagramCodeBlockEditor";
import { FormulaDrawing, formulaSvg } from "./FormulaDrawing";

const NEAR = "600px";

/** Formulas close to the visible part of the note. Others wait, because a note can have thousands. */
const waiting = new Map<Element, () => void>();
let observer: IntersectionObserver | null = null;

function whenNear(element: Element, show: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    show();
    return () => {};
  }
  observer ??= new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) if (isIntersecting) waiting.get(target)?.();
  }, { rootMargin: NEAR });
  waiting.set(element, show);
  observer.observe(element);
  return () => {
    waiting.delete(element);
    observer?.unobserve(element);
  };
}

interface MathFormulaProps {
  nodeKey: NodeKey;
  value: string;
  display: boolean;
  onChange: (editor: LexicalEditor, value: string | null) => void;
}

export function MathFormula({ nodeKey, value, display, onChange }: MathFormulaProps) {
  const [editor] = useLexicalComposerContext();
  const editable = useLexicalEditable();
  const root = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  const [editing, setEditing] = useState(false);
  const tex = mathTex(value);
  // The formula takes the color of its text, so the theme makes no difference.
  const { result } = useDiagram("math", near ? (display ? tex : `\\textstyle ${tex}`) : null, "light");
  const svg = useMemo(() => result?.status === "success" ? formulaSvg(result.svg) : null, [result]);
  const problem = result?.status === "error" ? result.error.message : result && !svg ? "The formula has no size." : null;

  useEffect(() => near || !root.current ? undefined : whenNear(root.current, () => setNear(true)), [near]);

  if (editing && editable) {
    return (
      <MathSource
        tex={tex}
        display={display}
        onClose={(next, restoreFocus) => {
          setEditing(false);
          const changed = next !== null && next !== tex;
          editor.update(() => {
            const node = $getNodeByKey(nodeKey);
            if (restoreFocus) node?.selectNext(0, 0);
          });
          if (changed) onChange(editor, next === "" ? null : withMathTex(value, next));
          if (restoreFocus) editor.focus();
        }}
      />
    );
  }
  const content = svg
    ? <FormulaDrawing svg={svg} />
    : <code className="markdown-math__source">{value}</code>;
  const label = problem ? `Formula ${tex}. ${problem}` : `Formula ${tex}`;
  const className = `markdown-math${display ? " markdown-math--display" : ""}${problem ? " markdown-math--error" : ""}`;
  return editable ? (
    <button
      ref={root as RefObject<HTMLButtonElement>}
      type="button"
      className={className}
      aria-label={label}
      title={problem ?? "Edit formula"}
      onClick={() => setEditing(true)}
    >
      {content}
    </button>
  ) : (
    <span ref={root} className={className} role="img" aria-label={label} title={problem ?? undefined}>{content}</span>
  );
}

const EDITOR_EVENTS = ["beforeinput", "input", "keyup", "paste", "cut", "copy", "dragstart", "drop", "compositionstart", "compositionend"];

function MathSource({ tex, display, onClose }: {
  tex: string;
  display: boolean;
  onClose: (tex: string | null, restoreFocus: boolean) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const input = field.current!;
    let open = true;
    const finish = (next: string | null, restoreFocus: boolean) => {
      if (!open) return;
      open = false;
      close.current(next, restoreFocus);
    };
    const save = (restoreFocus: boolean) => finish(input.value.trim(), restoreFocus);
    // The note around this field would handle these events as if they were its own.
    const keep = (event: Event) => event.stopPropagation();
    const blur = () => save(false);
    const keydown = (event: KeyboardEvent) => {
      const command = event.metaKey || event.ctrlKey;
      if (command && /^[^acvxyz]$/i.test(event.key)) {
        save(true);
        return;
      }
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        finish(null, true);
      } else if (event.key === "Enter" && (!display || command)) {
        event.preventDefault();
        save(true);
      }
    };
    for (const name of EDITOR_EVENTS) input.addEventListener(name, keep);
    input.addEventListener("keydown", keydown);
    input.addEventListener("blur", blur);
    input.focus();
    input.select();
    return () => {
      for (const name of EDITOR_EVENTS) input.removeEventListener(name, keep);
      input.removeEventListener("keydown", keydown);
      input.removeEventListener("blur", blur);
    };
  }, [display]);
  return (
    <textarea
      ref={field}
      className={`markdown-math__input${display ? " markdown-math__input--display" : ""}`}
      aria-label="TeX source"
      title={display ? "Press Command-Return or Ctrl-Enter to finish" : undefined}
      defaultValue={tex}
      rows={display ? tex.split("\n").length : 1}
      cols={display ? undefined : Math.max(4, tex.length)}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
    />
  );
}

/** Return on a selected formula edits it, as a click does. */
export function registerMathKeys(editor: LexicalEditor): () => void {
  return editor.registerCommand(KEY_ENTER_COMMAND, (event) => {
    const selection = $getSelection();
    const [node, ...others] = $isNodeSelection(selection) ? selection.getNodes() : [];
    if (!node || others.length > 0) return false;
    const button = editor.getElementByKey(node.getKey())?.querySelector<HTMLButtonElement>("button.markdown-math");
    if (!button) return false;
    event?.preventDefault();
    button.click();
    return true;
  }, COMMAND_PRIORITY_LOW);
}
