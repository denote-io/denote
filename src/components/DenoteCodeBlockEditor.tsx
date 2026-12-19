import {
  type CodeBlockEditorProps,
  useCodeBlockEditorContext,
} from "@mdxeditor/editor";
import { Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { $setSelection } from "lexical";
import { Trash2 } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  createCodeMirrorBehaviorExtensions,
  denoteCodeMirrorTheme,
} from "../lib/editorExtensions";
import {
  AUTOMATIC_LANGUAGE,
  PLAIN_TEXT_LANGUAGE,
  fenceIdentifierForChoice,
  languageForFence,
  loadedSyntaxLanguage,
  loadSyntaxLanguage,
  type LanguageChoice,
} from "../lib/syntaxLanguages";
import { whenNearViewport } from "../lib/nearViewport";
import { LanguageCombobox } from "./LanguageCombobox";
import type { Extension } from "@codemirror/state";

interface DenoteCodeBlockEditorSettings {
  readOnly: boolean;
  tabExtensions: readonly Extension[];
  onError: (error: unknown) => void;
}

const DenoteCodeBlockEditorSettingsContext =
  createContext<DenoteCodeBlockEditorSettings | null>(null);

export function DenoteCodeBlockEditorSettingsProvider({
  readOnly,
  tabExtensions,
  onError,
  children,
}: DenoteCodeBlockEditorSettings & { children: ReactNode }) {
  return (
    <DenoteCodeBlockEditorSettingsContext.Provider
      value={{ readOnly, tabExtensions, onError }}
    >
      {children}
    </DenoteCodeBlockEditorSettingsContext.Provider>
  );
}

export function DenoteCodeBlockEditor({
  language,
  code,
  focusEmitter,
  focusLine,
  focusRequest = 0,
}: CodeBlockEditorProps & {
  focusLine?: number;
  focusRequest?: number;
}) {
  const settings = useContext(DenoteCodeBlockEditorSettingsContext);
  if (!settings) {
    throw new Error("Code block editor settings are unavailable.");
  }
  const { parentEditor, lexicalNode, setCode, setLanguage } =
    useCodeBlockEditorContext();
  const editorHostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorView | null>(null);
  const attachRef = useRef(() => {});
  const pendingTextRef = useRef<HTMLElement | null>(null);
  const settingsRef = useRef(settings);
  const languageRef = useRef(language);
  const currentCodeRef = useRef(code);
  const syncingCodeRef = useRef(false);
  const setCodeRef = useRef(setCode);
  const onErrorRef = useRef(settings.onError);
  const languageRequestRef = useRef(0);
  const attributesCompartment = useRef(new Compartment()).current;
  const languageCompartment = useRef(new Compartment()).current;
  const readOnlyCompartment = useRef(new Compartment()).current;
  const tabCompartment = useRef(new Compartment()).current;

  setCodeRef.current = setCode;
  onErrorRef.current = settings.onError;
  settingsRef.current = settings;
  languageRef.current = language;

  const createEditor = () =>
    new EditorView({
      state: EditorState.create({
        doc: currentCodeRef.current,
        extensions: [
          ...createCodeMirrorBehaviorExtensions(),
          denoteCodeMirrorTheme,
          attributesCompartment.of(codeBlockAttributes(settingsRef.current.readOnly)),
          EditorView.domEventHandlers({
            focus: () => {
              parentEditor.update(() => {
                $setSelection(null);
              });
              return false;
            },
            keydown: (event) => {
              event.stopPropagation();
              return false;
            },
          }),
          readOnlyCompartment.of(readOnlyExtensions(settingsRef.current.readOnly)),
          tabCompartment.of(settingsRef.current.tabExtensions),
          languageCompartment.of(initialLanguage(languageRef.current)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !syncingCodeRef.current) {
              const nextCode = update.state.doc.toString();
              currentCodeRef.current = nextCode;
              setCodeRef.current(nextCode);
            }
          }),
        ],
      }),
    });

  const configureLanguage = () => {
    const editor = editorRef.current;
    const request = ++languageRequestRef.current;
    if (!editor) {
      return;
    }
    const fence = languageRef.current;
    const initial = initialLanguage(fence);
    if (languageCompartment.get(editor.state) !== initial) {
      editor.dispatch({ effects: languageCompartment.reconfigure(initial) });
    }
    const syntaxLanguage = languageForFence(fence);
    if (initial !== NO_LANGUAGE || !syntaxLanguage || fence === PLAIN_TEXT_LANGUAGE) {
      return;
    }
    void loadSyntaxLanguage(syntaxLanguage.id)
      .then((support) => {
        if (request === languageRequestRef.current && editorRef.current) {
          editorRef.current.dispatch({
            effects: languageCompartment.reconfigure(support),
          });
        }
      })
      .catch((error) => {
        if (request === languageRequestRef.current) {
          onErrorRef.current(error);
        }
      });
  };

  useEffect(() => {
    const parent = editorHostRef.current;
    if (!parent) {
      return;
    }
    let attached = false;
    const attach = () => {
      const editor = editorRef.current;
      if (attached || !editor) return;
      attached = true;
      pendingTextRef.current = null;
      parent.replaceChildren(editor.dom);
    };
    const start = () => {
      if (editorRef.current) return;
      editorRef.current = createEditor();
      configureLanguage();
      // Starting an editor lays out the page when anything changed since the last
      // layout. Code blocks that start together also attach together, afterwards
      // but still before the next paint, instead of one layout for each.
      queueMicrotask(attach);
    };
    const text = document.createElement("div");
    text.className = "denote-code-block-editor__text";
    text.textContent = currentCodeRef.current;
    parent.replaceChildren(text);
    pendingTextRef.current = text;
    const stopWaiting = whenNearViewport(
      parent,
      parent.closest(".mdxeditor-root-contenteditable"),
      start,
    );
    attachRef.current = () => {
      stopWaiting();
      start();
      attach();
    };
    focusEmitter.subscribe(() => {
      attachRef.current();
      editorRef.current?.focus();
    });
    return () => {
      stopWaiting();
      attached = true;
      attachRef.current = () => {};
      pendingTextRef.current = null;
      editorRef.current?.destroy();
      editorRef.current = null;
    };
  }, [
    attributesCompartment,
    focusEmitter,
    languageCompartment,
    parentEditor,
    readOnlyCompartment,
    tabCompartment,
  ]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || editor.state.readOnly === settings.readOnly) return;
    editor.dispatch({
      effects: [
        readOnlyCompartment.reconfigure(readOnlyExtensions(settings.readOnly)),
        attributesCompartment.reconfigure(
          codeBlockAttributes(settings.readOnly),
        ),
      ],
    });
  }, [attributesCompartment, readOnlyCompartment, settings.readOnly]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || tabCompartment.get(editor.state) === settings.tabExtensions) return;
    editor.dispatch({
      effects: tabCompartment.reconfigure(settings.tabExtensions),
    });
  }, [settings.tabExtensions, tabCompartment]);

  useEffect(configureLanguage, [language, languageCompartment]);

  useEffect(() => {
    if (currentCodeRef.current === code) {
      return;
    }
    currentCodeRef.current = code;
    if (pendingTextRef.current) pendingTextRef.current.textContent = code;
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    syncingCodeRef.current = true;
    try {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: code },
        annotations: Transaction.addToHistory.of(false),
      });
    } finally {
      syncingCodeRef.current = false;
    }
  }, [code]);

  useEffect(() => {
    if (!focusLine || focusLine < 1) {
      return;
    }
    attachRef.current();
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const line = editor.state.doc.line(
      Math.min(focusLine, editor.state.doc.lines),
    );
    editor.dispatch({
      selection: { anchor: line.from },
      scrollIntoView: true,
    });
    editor.focus();
  }, [focusLine, focusRequest]);

  const syntaxLanguage = languageForFence(language);
  const choice: LanguageChoice | null = !language
    ? AUTOMATIC_LANGUAGE
    : language.toLocaleLowerCase() === PLAIN_TEXT_LANGUAGE
      ? PLAIN_TEXT_LANGUAGE
      : (syntaxLanguage?.id ?? null);
  const currentLabel = !language
    ? "Automatic"
    : language.toLocaleLowerCase() === PLAIN_TEXT_LANGUAGE
      ? "Plain text"
      : (syntaxLanguage?.name ?? `Unknown: ${language}`);

  return (
    <div
      className="denote-code-block-editor"
      data-denote-code-block-editor=""
    >
      <div className="denote-code-block-editor__toolbar">
        <LanguageCombobox
          label="Code block language"
          value={choice}
          currentLabel={currentLabel}
          disabled={settings.readOnly}
          onSelect={(nextChoice) => {
            setLanguage(fenceIdentifierForChoice(nextChoice));
            window.setTimeout(() => {
              attachRef.current();
              editorRef.current?.focus();
            }, 0);
          }}
        />
        <button
          type="button"
          className="denote-code-block-editor__delete"
          aria-label="Delete code block"
          title="Delete code block"
          disabled={settings.readOnly}
          onClick={() => {
            parentEditor.update(() => {
              lexicalNode.remove();
            });
          }}
        >
          <Trash2 aria-hidden="true" size={14} />
        </button>
      </div>
      <div ref={editorHostRef} className="denote-code-block-editor__surface" />
    </div>
  );
}

const NO_LANGUAGE: Extension = [];

function initialLanguage(language: string): Extension {
  const syntaxLanguage = language === PLAIN_TEXT_LANGUAGE ? null : languageForFence(language);
  return (syntaxLanguage && loadedSyntaxLanguage(syntaxLanguage.id)) ?? NO_LANGUAGE;
}

function readOnlyExtensions(readOnly: boolean): Extension[] {
  return [
    EditorState.readOnly.of(readOnly),
    EditorView.editable.of(!readOnly),
  ];
}

function codeBlockAttributes(readOnly: boolean): Extension {
  return EditorView.contentAttributes.of({
    "aria-label": readOnly ? "Read code block" : "Edit code block",
    spellcheck: "false",
  });
}
