import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  HighlightStyle,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import {
  EditorState,
  Prec,
  StateEffect,
  StateField,
  type Extension,
  type Range,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightSpecialChars,
  type DecorationSet,
  type ViewUpdate,
  WidgetType,
  highlightTrailingWhitespace,
  highlightWhitespace,
  lineNumbers,
  keymap,
  type Command,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { PluginEditorDecoration } from "@denote/plugin-sdk";
import type { FileLineEnding } from "../types";
import type { EditorDisplaySettings } from "./editorDisplay";
import type { MarkdownErrorLocation } from "./markdownErrors";
import { markdownLinkInsertion } from "./markdownLinkInsertion";

export const denoteCodeMirrorTheme: Extension = [
  Prec.highest(
    EditorView.theme({
      "&": {
        color: "var(--text-primary)",
        backgroundColor: "var(--code-bg)",
      },
      ".cm-content": {
        caretColor: "var(--accent-strong)",
      },
      ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: "var(--accent-strong)",
      },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection":
        {
          backgroundColor: "var(--code-selection) !important",
        },
      ".cm-gutters": {
        color: "var(--text-tertiary)",
        backgroundColor: "var(--code-gutter-bg)",
        borderRightColor: "var(--code-border)",
      },
      ".cm-activeLine, .cm-activeLineGutter": {
        backgroundColor: "var(--code-active-line)",
      },
      ".cm-matchingBracket": {
        color: "var(--text-primary)",
        backgroundColor: "var(--accent-muted)",
        outline: "1px solid var(--accent)",
      },
      ".cm-tooltip": {
        color: "var(--text-primary)",
        backgroundColor: "var(--editor-raised)",
        borderColor: "var(--border-strong)",
      },
    }),
  ),
  Prec.highest(
    syntaxHighlighting(
      HighlightStyle.define([
        {
          tag: [tags.keyword, tags.modifier, tags.operatorKeyword],
          color: "var(--syntax-keyword)",
          fontWeight: "650",
        },
        {
          tag: [tags.string, tags.special(tags.string), tags.regexp],
          color: "var(--syntax-string)",
        },
        {
          tag: [tags.comment, tags.meta, tags.docComment],
          color: "var(--syntax-comment)",
          fontStyle: "italic",
        },
        {
          tag: [tags.number, tags.bool, tags.null, tags.atom],
          color: "var(--syntax-number)",
        },
        {
          tag: [tags.typeName, tags.className, tags.namespace],
          color: "var(--syntax-type)",
        },
        {
          tag: [
            tags.function(tags.variableName),
            tags.definition(tags.variableName),
            tags.labelName,
          ],
          color: "var(--syntax-function)",
        },
        {
          tag: [tags.variableName, tags.propertyName, tags.attributeName],
          color: "var(--syntax-variable)",
        },
        {
          tag: [tags.heading, tags.link, tags.url],
          color: "var(--accent-strong)",
          textDecoration: "none",
        },
        {
          tag: tags.invalid,
          color: "var(--danger)",
          textDecoration: "underline wavy",
        },
      ]),
    ),
  ),
];

/**
 * CodeMirror hides the native selection with a `:focus ::selection` rule. It makes
 * Chromium restyle everything inside whatever gets or loses focus, which is the
 * whole note when that is the rich editor around a code block.
 */
const hiddenNativeSelection = Prec.highest(
  EditorView.theme({
    ".cm-line": {
      "& ::selection, &::selection": { backgroundColor: "transparent !important" },
      caretColor: "transparent !important",
    },
    ".cm-content": {
      caretColor: "transparent !important",
      "& :focus": {
        caretColor: "initial !important",
        "&::selection": { backgroundColor: "Highlight !important" },
      },
    },
  }),
);

function drawnSelection(): Extension[] {
  const parts = drawSelection() as readonly Extension[];
  // Its theme is the only part with a precedence.
  return [...parts.filter((part) => !("prec" in part)), hiddenNativeSelection];
}

export function createCodeMirrorBehaviorExtensions(): Extension[] {
  return [
    history(),
    drawnSelection(),
    dropCursor(),
    highlightActiveLine(),
    highlightSpecialChars(),
    EditorView.lineWrapping,
    keymap.of([...defaultKeymap, ...historyKeymap]),
  ];
}

export function createEditorDisplayExtensions(
  settings: EditorDisplaySettings,
  lineEnding: FileLineEnding,
  includeLineNumbers = true,
): Extension[] {
  const extensions: Extension[] = createEditorTabExtensions(settings);
  if (settings.showLineNumbers && includeLineNumbers) {
    extensions.push(lineNumbers());
  }
  if (settings.showWhitespace) {
    extensions.push(highlightWhitespace());
  }
  if (settings.highlightTrailingWhitespace) {
    extensions.push(highlightTrailingWhitespace());
  }
  if (settings.showLineEndings) {
    extensions.push(lineEndingMarkers(lineEnding.toUpperCase()));
  }
  return extensions;
}

export function createEditorTabExtensions(
  settings: EditorDisplaySettings,
): Extension[] {
  const indentation = " ".repeat(settings.tabSize);
  return [
    EditorState.tabSize.of(settings.tabSize),
    indentUnit.of(indentation),
    keymap.of([indentWithTab]),
  ];
}

export const setEditorDiagnostic =
  StateEffect.define<MarkdownErrorLocation | null>();

const editorDiagnosticField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    let next = decorations.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (effect.is(setEditorDiagnostic)) {
        next = diagnosticDecorations(transaction.state, effect.value);
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export function createEditorDiagnosticExtensions(): Extension[] {
  return [editorDiagnosticField];
}

export function createPluginDecorationExtensions(
  rules: readonly PluginEditorDecoration[],
): Extension[] {
  if (rules.length === 0) {
    return [];
  }
  return [
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;

        constructor(view: EditorView) {
          this.decorations = pluginDecorations(view, rules);
        }

        update(update: ViewUpdate) {
          if (update.docChanged || update.viewportChanged) {
            this.decorations = pluginDecorations(update.view, rules);
          }
        }
      },
      {
        decorations: (plugin) => plugin.decorations,
      },
    ),
  ];
}

function pluginDecorations(
  view: EditorView,
  rules: readonly PluginEditorDecoration[],
): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const text = view.state.doc.toString();
  for (const rule of rules) {
    if (!rule.pattern) {
      continue;
    }
    const pattern = new RegExp(
      escapeRegExp(rule.pattern),
      rule.caseSensitive ? "gu" : "giu",
    );
    let count = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) && count < 2_000) {
      ranges.push(
        Decoration.mark({
          class: `cm-plugin-decoration cm-plugin-decoration--${rule.style}`,
          attributes: { "data-plugin-decoration": rule.id },
        }).range(match.index, match.index + match[0].length),
      );
      count += 1;
    }
  }
  return Decoration.set(ranges, true);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function diagnosticDecorations(
  state: EditorState,
  location: MarkdownErrorLocation | null,
): DecorationSet {
  if (!location) {
    return Decoration.none;
  }
  const line = state.doc.line(
    Math.max(1, Math.min(location.line, state.doc.lines)),
  );
  const character = Math.min(
    line.to,
    line.from + Math.max(0, location.column - 1),
  );
  const decorations: Range<Decoration>[] = [
    Decoration.line({
      class: "cm-diagnostic-line",
      attributes: { "data-error-line": String(location.line) },
    }).range(line.from),
  ];
  if (character < line.to) {
    decorations.push(
      Decoration.mark({ class: "cm-diagnostic-character" }).range(
        character,
        character + 1,
      ),
    );
  }
  return Decoration.set(decorations, true);
}

export const insertMarkdownLink: Command = (view) => {
  if (view.state.readOnly) {
    return false;
  }
  const selection = view.state.selection.main;
  const { insert, cursorOffset } = markdownLinkInsertion(
    view.state.doc.sliceString(selection.from, selection.to),
  );
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: selection.from + cursorOffset },
    scrollIntoView: true,
  });
  return true;
};

export const markdownLinkKeymap: Extension = Prec.highest(
  keymap.of([{ key: "Mod-k", run: insertMarkdownLink }]),
);

class LineEndingWidget extends WidgetType {
  constructor(private readonly label: string) {
    super();
  }

  eq(other: LineEndingWidget): boolean {
    return other.label === this.label;
  }

  toDOM(): HTMLElement {
    const marker = document.createElement("span");
    marker.className = "cm-line-ending";
    marker.textContent = `↵ ${this.label}`;
    marker.title = `${this.label} line ending`;
    marker.setAttribute("aria-hidden", "true");
    return marker;
  }
}

function lineEndingMarkers(label: string): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations = Decoration.none;

      constructor(view: EditorView) {
        this.decorations = buildLineEndingMarkers(view, label);
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildLineEndingMarkers(update.view, label);
        }
      }
    },
    {
      decorations: (plugin) => plugin.decorations,
    },
  );
}

function buildLineEndingMarkers(
  view: EditorView,
  label: string,
): DecorationSet {
  const markers: Range<Decoration>[] = [];
  const seenLines = new Set<number>();
  for (const range of view.visibleRanges) {
    let line = view.state.doc.lineAt(range.from);
    while (line.from <= range.to) {
      if (line.number < view.state.doc.lines && !seenLines.has(line.number)) {
        seenLines.add(line.number);
        markers.push(
          Decoration.widget({
            widget: new LineEndingWidget(label),
            side: 1,
          }).range(line.to),
        );
      }
      if (line.number >= view.state.doc.lines) {
        break;
      }
      line = view.state.doc.line(line.number + 1);
    }
  }
  return Decoration.set(markers, true);
}
