import {
  addExportVisitor$,
  addImportVisitor$,
  addToMarkdownExtension$,
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  CodeToggle,
  type CodeBlockEditorDescriptor,
  ConditionalContents,
  DiffSourceToggleWrapper,
  HighlightToggle,
  InsertCodeBlock,
  InsertFrontmatter,
  InsertImage,
  InsertTable,
  InsertThematicBreak,
  ListsToggle,
  MDXEditor,
  type MdastImportVisitor,
  type MDXEditorMethods,
  Separator,
  StrikeThroughSupSubToggles,
  UndoRedo,
  codeBlockPlugin,
  diffSourcePlugin,
  directivesPlugin,
  frontmatterPlugin,
  headingsPlugin,
  imagePlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  markdownProcessingError$,
  openLinkEditDialog$,
  quotePlugin,
  realmPlugin,
  rootEditor$,
  syntaxExtensions$,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  viewMode$,
} from "@mdxeditor/editor";
import { usePublisher } from "@mdxeditor/gurx";
import { Compartment, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import {
  $createParagraphNode,
  $createTextNode,
  $isRootNode,
} from "lexical";
import { Link2 } from "lucide-react";
import type { Html } from "mdast";
import { defaultHandlers, type Unsafe } from "mdast-util-to-markdown";
import {
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { $isCallout, calloutDescriptor, calloutInputPlugin, ChangeCalloutType, InsertCallout } from "./Callouts";
import { githubMarkdownPlugin } from "./GitHubMarkdownNodes";
import { SafeRichHtmlRenderProvider } from "./SafeHtml";
import {
  DenoteCodeBlockEditor,
  DenoteCodeBlockEditorSettingsProvider,
} from "./DenoteCodeBlockEditor";
import {
  DiagramCodeBlockEditor,
  DiagramCodeBlockSettingsProvider,
} from "./DiagramCodeBlockEditor";
import type { DiagramEditorBinding } from "../plugins/diagramRenderers";
import { referenceMarkdownPlugin } from "./ReferenceMarkdownNode";
import { AttachmentHistory, attachmentHistoryPlugin } from "../lib/attachmentHistory";
import { linkTitlePlugin } from "../lib/linkTitlePlugin";
import { api, errorMessage } from "../lib/api";
import { BLOCKED_REMOTE_IMAGE, isRemoteImageSource, RemoteImagesAllowedContext } from "../lib/remoteImages";
import {
  createEditorDiagnosticExtensions,
  createEditorDisplayExtensions,
  createPluginDecorationExtensions,
  createEditorTabExtensions,
  denoteCodeMirrorTheme,
  markdownLinkKeymap,
  setEditorDiagnostic,
} from "../lib/editorExtensions";
import {
  hasEditorDisplayGuides,
  type EditorDisplaySettings,
} from "../lib/editorDisplay";
import type { PluginEditorDecoration } from "@denote/plugin-sdk";
import { denoteHashtagPlugin } from "../lib/hashtagPlugin";
import { shouldOpenLinkOnClick } from "../lib/links";
import {
  locateMarkdownError,
  type MarkdownErrorLocation,
} from "../lib/markdownErrors";
import { restoreStandardMarkdownAngles } from "../lib/mdxCompatibility";
import {
  captureThematicBreaks,
  captureMarkdownBoundaryWhitespace,
  directivesToCallouts,
  findGeneratedTocs,
  findRichMarkdownBlockers,
  markdownEditorSource,
  nextHeadingSlug,
  normalizeBareSpaceLinkDestinations,
  recoverMarkdownLinkTarget,
  restoreRichTextLiteralPunctuation,
  restoreRichTextBoundarySpaces,
  restoreMarkdownBoundaryWhitespace,
  restoreThematicBreaks,
  UNSUPPORTED_HTML,
  type GeneratedToc,
} from "../lib/markdown";
import type { MarkdownViewMode } from "../lib/markdownView";
import {
  captureReferenceMarkdown,
  type ReferenceMarkdownSnapshot,
} from "../lib/referenceMarkdown";
import { MarkdownBlockCache } from "../lib/markdownBlockCache";
import {
  createMarkdownParser,
  MarkdownParseHistory,
  parseMathMarkdown,
  type MarkdownParser,
} from "../lib/markdownParser";
import { findCaseInsensitiveMatches } from "../lib/textMatch";
import {
  normalizeTag,
  resolveTagColor,
  tagColorStyle,
  type TagColorMap,
} from "../lib/tagColors";
import { highlightCurrentMatch, locateInRichText, sourceRange } from "../lib/editorFind";
import type { EditorSearchNavigation, FileLineEnding } from "../types";
import type { EmojiEditorBinding } from "../lib/emojiHost";
import {
  EmojiSourceHistory,
  emojiSourcePatch,
  type EmojiContribution,
} from "../lib/emoji";
import { createEmojiSourceExtension, createEmojiSourceHistoryExtension } from "../lib/emojiSource";
import { EmojiRichContext, emojiRichPlugin, type EmojiRichBinding } from "../lib/emojiRich";
import {
  denotePlainTextPastePlugin,
  denoteTaskListShortcutPlugin,
  denoteThematicBreakShortcutPlugin,
} from "../lib/richTextInputPlugin";
import { EmojiToolbarActions } from "./EmojiPicker";
import { AuthoringRichContext, styledLiteralRanges, styledMarkdownPlugin } from "./StyledMarkdownNode";
import { AudioRenderContext, audioMarkdownPlugin } from "./AudioMarkdownNode";
import type { SpeechAudioBinding } from "../lib/speech";
import type { AuthoringEditorBinding } from "../lib/authoring";
import { preserveRichSourceFormatting } from "../lib/richSourceFormatting";
import { withPlainText } from "../lib/markdownPlainText";
import { markdownSourceMarkersPlugin, withOriginalListMarkers } from "../lib/markdownSourceMarkers";
import { nodeTransformBatchPlugin } from "../lib/nodeTransformBatch";
import { afterPaint, openingPart } from "../lib/openingPart";
import { richSourcePatchPlugin, type RichSourceView } from "../lib/richSourcePatch";
import { lineBreakOf, sourceChange, type RegisterSourceUpdate } from "../lib/sourceChange";
import { $isElementParent } from "../lib/importParent";

const viewModePreferencePlugin = realmPlugin<{
  mode: MarkdownViewMode;
  onChange: (mode: MarkdownViewMode) => void;
  onErrorCleared?: () => void;
  isSourceForced?: () => boolean;
  suppressPersistence?: () => boolean;
  onModeChange?: (mode: MarkdownViewMode) => void;
  onImported?: (error: string | null) => void;
}>({
  init(realm, params) {
    let ready = false;
    let forcingSource = false;
    let hadProcessingError = false;
    let previousMode = params?.mode ?? "rich-text";
    realm.sub(realm.pipe(viewMode$), (mode) => {
      if (mode !== "diff") {
        params?.onModeChange?.(mode);
      }
      if (!ready) {
        if (mode !== "diff") {
          previousMode = mode;
        }
        return;
      }
      if (mode !== "diff" && mode !== previousMode) {
        previousMode = mode;
        if (
          !forcingSource &&
          !params?.isSourceForced?.() &&
          !params?.suppressPersistence?.()
        ) {
          params?.onChange(mode);
        }
      }
    });

    realm.sub(realm.pipe(markdownProcessingError$), (error) => {
      if (!error) {
        if (hadProcessingError) {
          hadProcessingError = false;
          params?.onErrorCleared?.();
        }
        return;
      }
      hadProcessingError = true;
      forcingSource = true;
      realm.pub(viewMode$, "source");
      queueMicrotask(() => {
        forcingSource = false;
      });
    });
    queueMicrotask(() => {
      ready = true;
    });
  },
  postInit(realm, params) {
    const failure = realm.getValue(markdownProcessingError$);
    realm.pub(
      viewMode$,
      failure ? "source" : (params?.mode ?? "rich-text"),
    );
    params?.onImported?.(failure?.error ?? null);
  },
});

/** Shows text in angle brackets that is no HTML, such as `<placeholder>`. */
const literalAngleVisitor: MdastImportVisitor<Html> = {
  testNode: "html",
  visitNode({ mdastNode, actions, lexicalParent }) {
    const text = $createTextNode(mdastNode.value);
    text.setFormat(actions.getParentFormatting());
    const style = actions.getParentStyle();
    if (style) {
      text.setStyle(style);
    }
    if ($isElementParent(lexicalParent) && $isRootNode(lexicalParent)) {
      lexicalParent.append($createParagraphNode().append(text));
    } else {
      actions.addAndStepInto(text);
    }
  },
  priority: 100,
};

function withoutInlineDirectives<T extends {
  text?: Record<number, unknown>;
  flow?: Record<number, unknown>;
}>(extension: T): T {
  const colon = ":".charCodeAt(0);
  const flow = extension.flow?.[colon];
  // micromark-extension-directive registers [container, leaf] for flow.
  return extension.text?.[colon] && Array.isArray(flow)
    ? { ...extension, text: {}, flow: { [colon]: flow[0] } }
    : extension;
}

/**
 * Text such as `#:~:text=` or `key:value` matches inline directive syntax that
 * Denote has no editor for, and one match makes the whole note unreadable in
 * Rich mode. Keep only the ::: containers used for callouts.
 */
const containerDirectivesOnlyPlugin = realmPlugin({
  init(realm) {
    realm.pub(syntaxExtensions$, realm.getValue(syntaxExtensions$).map(withoutInlineDirectives));
  },
});

const standardMarkdownCompatibilityPlugin = realmPlugin({
  init(realm) {
    const blockCache = new MarkdownBlockCache();
    realm.pub(addExportVisitor$, blockCache.visitor(() => realm.getValue(rootEditor$)));
    realm.pub(addImportVisitor$, literalAngleVisitor);
    realm.pub(
      addToMarkdownExtension$,
      {
        handlers: {
          root(node, parent, state, info) {
            state.unsafe = state.unsafe.flatMap((rule): Unsafe | Unsafe[] => {
              // Rich mode reads only ::: containers, so an inline colon is plain text.
              // MDXEditor adds its own copy of the rule with a lookahead.
              if (
                rule.character === ":" &&
                rule.before === "[^:]" &&
                (rule.after === "[A-Za-z]" || rule.after === "(?=[A-Za-z])")
              ) {
                return [];
              }
              if (rule.character === "&" && rule.after === "[#A-Za-z]") {
                return {
                  character: "&",
                  after: "(?:#[0-9]{1,7}|#[xX][0-9A-Fa-f]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});",
                  inConstruct: rule.inConstruct,
                };
              }
              // Only a real heading needs the escape. A tag at the start of a line does not.
              if (rule.character === "#" && rule.atBreak) {
                return { ...rule, after: "#{0,5}(?:[ \\t\\r\\n]|$)" };
              }
              if (rule.character === "=" && rule.atBreak) {
                return {
                  character: "=",
                  before: "[^\\r\\n][\\r\\n][ \\t]{0,3}",
                  after: "=*[ \\t]*(?:[\\r\\n]|$)",
                };
              }
              if (rule.character === "=" && rule.inConstruct === "phrasing" && !rule.before && !rule.after) {
                return [
                  { character: "=", before: "=", inConstruct: rule.inConstruct, notInConstruct: rule.notInConstruct },
                  { character: "=", after: "=", inConstruct: rule.inConstruct, notInConstruct: rule.notInConstruct },
                ];
              }
              return rule;
            });
            return blockCache.render(node, state, () =>
              withPlainText(node, state, () =>
                withOriginalListMarkers(state, () => defaultHandlers.root(node, parent, state, info))));
          },
        },
      },
    );
  },
});

const denoteCodeBlockEditorDescriptor: CodeBlockEditorDescriptor = {
  priority: 100,
  match: () => true,
  Editor: DenoteCodeBlockEditor,
};

interface MarkdownEditorProps {
  notePath: string;
  markdown: string;
  lineEnding: FileLineEnding;
  displaySettings: EditorDisplaySettings;
  pluginDecorations?: PluginEditorDecoration[];
  emoji?: EmojiEditorBinding;
  emojiPickers?: EmojiContribution[];
  diagrams?: DiagramEditorBinding;
  authoring?: AuthoringEditorBinding;
  audio?: SpeechAudioBinding;
  preferredViewMode: MarkdownViewMode;
  projectSourceMode?: boolean;
  readOnly: boolean;
  errorLocation?: MarkdownErrorLocation;
  errorNavigationRequest?: number;
  searchNavigation?: EditorSearchNavigation;
  tagColors?: TagColorMap;
  onChange: (markdown: string) => void;
  onError: (message: string) => void;
  onMarkdownError?: (diagnostic: MarkdownEditorDiagnostic) => void;
  onMarkdownErrorCleared?: () => void;
  onLinkOpen: (href: string, text: string) => void;
  onViewModeChange: (mode: MarkdownViewMode) => void;
  onImageUpload: (notePath: string, file: File) => Promise<string>;
  /** Removes the file of an added image once undo takes the image out. */
  onImageDiscard?: (notePath: string, source: string, file: File) => Promise<unknown>;
  /** Puts that file back for redo. */
  onImageRestore?: (notePath: string, source: string, file: File) => Promise<unknown>;
  /** Cleans up source-only Markdown. Omit it to hide the button. */
  onSanitize?: () => void;
  /**
   * Hands out a way to show a changed source in this editor. It returns false
   * when only a new editor can show it.
   */
  registerSourceUpdate?: RegisterSourceUpdate;
  /** Reports whether Rich mode could read the Markdown this editor opened with. */
  onImported?: (error: string | null) => void;
}

export interface MarkdownEditorDiagnostic {
  message: string;
  source: string;
  location: MarkdownErrorLocation | null;
}

const EMPTY_DECORATIONS: PluginEditorDecoration[] = [];
const EMPTY_EMOJI_PICKERS: EmojiContribution[] = [];

export const MarkdownEditor = forwardRef<
  MDXEditorMethods,
  MarkdownEditorProps
>(function MarkdownEditor(
  {
    notePath,
    markdown,
    lineEnding,
    displaySettings,
    pluginDecorations = EMPTY_DECORATIONS,
    emoji,
    emojiPickers = EMPTY_EMOJI_PICKERS,
    diagrams,
    authoring,
    audio,
    preferredViewMode,
    projectSourceMode = false,
    readOnly,
    errorLocation,
    errorNavigationRequest = 0,
    searchNavigation,
    tagColors = EMPTY_TAG_COLORS,
    onChange,
    onError,
    onMarkdownError,
    onMarkdownErrorCleared,
    onLinkOpen,
    onViewModeChange,
    onImageUpload,
    onImageDiscard,
    onImageRestore,
    onSanitize,
    registerSourceUpdate,
    onImported,
  },
  ref,
) {
  const remoteImagesAllowed = useContext(RemoteImagesAllowedContext);
  const boundaryWhitespaceRef = useRef<
    ReturnType<typeof captureMarkdownBoundaryWhitespace> | null
  >(null);
  const generatedTocs = useRef<GeneratedToc[]>([]);
  const thematicBreaksRef = useRef<ReturnType<typeof captureThematicBreaks> | null>(null);
  const referenceSnapshotCache = useRef<ReferenceMarkdownSnapshot | null>(null);
  const math = diagrams?.renderers.some(({ languages }) => languages.includes("math")) ?? false;
  const parseHistory = useMemo(() => new MarkdownParseHistory(math ? parseMathMarkdown : undefined), [math]);
  const preparedAnalysis = useRef<{
    source: string;
    analysis: ReturnType<typeof analyzeEditorMarkdown>;
  } | null>(null);
  const { editorMarkdown, editorSource, richBlockers } =
    useMemo(() => {
      const prepared = preparedAnalysis.current;
      preparedAnalysis.current = null;
      const parse = createMarkdownParser(parseHistory);
      const analysis = prepared?.source === markdown
        ? prepared.analysis
        : analyzeEditorMarkdown(markdown, parse);
      if (boundaryWhitespaceRef.current === null) {
        boundaryWhitespaceRef.current = captureMarkdownBoundaryWhitespace(markdown);
        generatedTocs.current = findGeneratedTocs(markdown, parse);
        thematicBreaksRef.current = captureThematicBreaks(markdown, parse);
        referenceSnapshotCache.current = captureReferenceMarkdown(analysis.editorSource, parse);
      }
      return analysis;
    }, [markdown]);
  const sourceOnly = isSourceOnly(richBlockers);
  const blockerReason = richBlockers[0]?.reason;
  const blockerLine = richBlockers[0]?.line;
  const displayGuidesForceSource =
    hasEditorDisplayGuides(displaySettings);
  const initialSourceOnly = useRef(sourceOnly).current;
  const initialPreferredViewMode = useRef(preferredViewMode).current;
  const initialViewMode: MarkdownViewMode =
    projectSourceMode || initialSourceOnly || displayGuidesForceSource
      ? "source"
      : initialPreferredViewMode;
  // Until the rest of a long note is on the page, nothing may read or change it.
  const [opening] = useState(() => {
    const references = referenceSnapshotCache.current;
    return {
      references,
      part: initialViewMode === "rich-text" && !authoring && !searchNavigation && references?.root
        ? openingPart(editorSource, references.root)
        : null,
    };
  });
  const editorSourceRef = useRef(editorSource);
  editorSourceRef.current = opening.part?.source ?? editorSource;
  if (referenceSnapshotCache.current?.source !== editorSourceRef.current) {
    referenceSnapshotCache.current = null;
  }
  const referenceSnapshotRef = useMemo(
    () => ({
      get current(): ReferenceMarkdownSnapshot {
        if (!referenceSnapshotCache.current) {
          referenceSnapshotCache.current = captureReferenceMarkdown(
            editorSourceRef.current,
          );
        }
        return referenceSnapshotCache.current;
      },
    }),
    [],
  );
  const shellRef = useRef<HTMLDivElement>(null);
  const styledTagElements = useRef(new Set<HTMLElement>());
  const emojiRef = useRef(emoji);
  const emojiSourceRef = useRef(markdown);
  const [sourceLineBreak] = useState(() => lineBreakOf(markdown));
  emojiSourceRef.current = markdown;
  const publishMarkdownChange = (output: string, parse: MarkdownParser) => {
    if (output === emojiSourceRef.current) return;
    emojiSourceRef.current = output;
    parseHistory.noteChanged(output);
    // Only the small analysis result crosses the controlled-prop update.
    preparedAnalysis.current = {
      source: output,
      analysis: analyzeEditorMarkdown(output, parse),
    };
    onChange(output);
  };
  const [emojiSerialization] = useState(() => new EmojiSourceHistory());
  useEffect(() => {
    if (!authoring) return;
    const prepare = (source: string) => emojiSerialization.prepare(source);
    authoring.sourcePreparation.current = prepare;
    return () => {
      if (authoring.sourcePreparation.current === prepare) authoring.sourcePreparation.current = null;
    };
  }, [authoring, emojiSerialization]);
  const richSourceView = useRef<RichSourceView | null>(null);
  /** The source that the Rich page shows, also while the source view is open. */
  const richPageSource = useRef({ markdown, editorSource, references: referenceSnapshotCache.current });
  const keepRichPageSource = () => {
    richPageSource.current = {
      markdown: emojiSourceRef.current,
      editorSource: editorSourceRef.current,
      references: referenceSnapshotCache.current,
    };
  };
  const finishOpening = () => {
    const { part, references } = opening;
    if (!part || !richSourceView.current) return;
    opening.part = null;
    opening.references = null;
    editorSourceRef.current = editorSource;
    referenceSnapshotCache.current = references;
    const { markdown: serialized, error } = richSourceView.current.finish(editorSource, part.end);
    emojiSerialization.record(serialized, emojiSourceRef.current);
    keepRichPageSource();
    callbacksRef.current.onImported?.(error);
  };
  const finishOpeningRef = useRef(finishOpening);
  finishOpeningRef.current = finishOpening;
  const cancelOpening = useRef(() => {});
  const pageShown = useRef(false);
  const finishOpeningAfterPaint = useCallback(() => {
    pageShown.current = true;
    cancelOpening.current();
    cancelOpening.current = opening.part ? afterPaint(() => finishOpeningRef.current()) : () => {};
  }, [opening]);
  useEffect(() => {
    if (!opening.part) return;
    const finish = () => {
      finishOpeningRef.current();
      if (!opening.part) stop();
    };
    const events = ["beforeinput", "click", "compositionstart", "keydown", "paste", "pointerdown"];
    const stop = () => events.forEach((name) => window.removeEventListener(name, finish, true));
    events.forEach((name) => window.addEventListener(name, finish, true));
    if (pageShown.current) finishOpeningAfterPaint();
    return () => {
      stop();
      cancelOpening.current();
    };
  }, [finishOpeningAfterPaint, opening]);
  const updateSource = (next: string): boolean => {
    finishOpening();
    const previous = editorSourceRef.current;
    if (next === emojiSourceRef.current) return true;
    if (lineBreakOf(next) !== sourceLineBreak) return false;
    const parse = createMarkdownParser(parseHistory);
    const analysis = analyzeEditorMarkdown(next, parse);
    if (isSourceOnly(analysis.richBlockers) !== sourceOnly) return false;
    const adopt = () => {
      emojiSourceRef.current = next;
      editorSourceRef.current = analysis.editorSource;
      boundaryWhitespaceRef.current = captureMarkdownBoundaryWhitespace(next);
      generatedTocs.current = findGeneratedTocs(next, parse);
      thematicBreaksRef.current = captureThematicBreaks(next, parse);
      referenceSnapshotCache.current = captureReferenceMarkdown(analysis.editorSource, parse);
      preparedAnalysis.current = { source: next, analysis };
    };
    // The effect that keeps the source view up to date shows it there.
    if (activeViewModeRef.current === "source") {
      adopt();
      return true;
    }
    emojiSerialization.prepare(next);
    try {
      return richSourceView.current?.patch(previous, analysis.editorSource, adopt) ?? false;
    } finally {
      emojiSerialization.settle();
    }
  };
  /** Opens Rich mode by importing only what changed since it was left. */
  const switchToRich = (): boolean => {
    const source = {
      markdown: emojiSourceRef.current,
      editorSource: editorSourceRef.current,
      references: referenceSnapshotCache.current,
    };
    const baseline = emojiSerialization.current;
    const page = richPageSource.current;
    const serialized = richSourceView.current?.open() ?? null;
    if (serialized === null) {
      richSourceView.current?.openSource(editorSourceRef.current);
      return richSourceView.current !== null;
    }
    emojiSerialization.record(serialized, page.markdown);
    const use = ({ markdown, editorSource, references }: typeof source) => {
      emojiSourceRef.current = markdown;
      editorSourceRef.current = editorSource;
      referenceSnapshotCache.current = references;
    };
    use(page);
    if (!updateSource(source.markdown)) {
      use(source);
      if (baseline) emojiSerialization.record(baseline.serialized, baseline.source);
      richSourceView.current?.replace(source.editorSource);
    }
    return true;
  };
  const openRich = useCallback(() => richSourceView.current?.openSource(editorSourceRef.current), []);
  const updateSourceRef = useRef(updateSource);
  updateSourceRef.current = updateSource;
  useEffect(
    () => registerSourceUpdate?.(notePath, (next) => updateSourceRef.current(next)),
    [notePath, registerSourceUpdate],
  );
  const sourceChangePendingRef = useRef(false);
  const synchronizingSourceRef = useRef(false);
  const emojiCompartment = useRef(new Compartment()).current;
  const configuredEmojiSource = useRef<{ view: EditorView; binding: EmojiEditorBinding | undefined } | null>(null);
  emojiRef.current = emoji && /\.(md|markdown)$/i.test(notePath) ? {
    ...emoji,
    prepareSource: (document, from, to, unicode) => {
      const patch = emojiSourcePatch(emojiSourceRef.current, document, from, to, unicode);
      if (patch === null) return false;
      emojiSerialization.record(document, emojiSourceRef.current);
      emojiSerialization.prepare(patch);
      return true;
    },
  } : undefined;
  const emojiRichBinding = useMemo<EmojiRichBinding | undefined>(() => emoji ? ({
    host: emoji.host,
    scope: emoji.scope,
    source: () => emojiSourceRef.current,
    sourceSnapshot: () => referenceSnapshotRef.current,
    prepare: (source) => { emojiSerialization.prepare(source); },
  }) : undefined, [emoji?.host, emoji?.scope, emojiSerialization]);
  const emojiSourceExtensions = useMemo(() => [
    createEmojiSourceHistoryExtension((history) => {
      if (!synchronizingSourceRef.current) {
        sourceChangePendingRef.current = true;
        emojiSerialization.beforeChange(history);
      }
    }),
    emojiCompartment.of(emojiRef.current ? createEmojiSourceExtension(() => emojiRef.current) : []),
  ], [emojiCompartment, emojiSerialization]);
  const writtenAsSource = useRef<{ serialized: string; markdown: string } | null>(null);
  /** Writes what the Rich page holds the way the source does, so only an edit differs from it. */
  const withoutSerializerStyle = (serialized: string, parse: MarkdownParser): string => {
    const write = (value: string) => restoreRichTextLiteralPunctuation(
      restoreStandardMarkdownAngles(
        restoreThematicBreaks(directivesToCallouts(value), thematicBreaksRef.current!, parse),
        emojiSourceRef.current,
        parse,
      ),
      parse,
      authoring?.styles() ? styledLiteralRanges : undefined,
    );
    const output = write(serialized);
    const before = emojiSerialization.current;
    if (!before || before.serialized.trim() === before.source.trim()) {
      writtenAsSource.current = { serialized, markdown: output };
      return output;
    }
    const previous = writtenAsSource.current?.serialized === before.serialized
      ? writtenAsSource.current.markdown
      : write(before.serialized);
    writtenAsSource.current = { serialized, markdown: output };
    return preserveRichSourceFormatting(output, { serialized: previous, source: before.source });
  };
  const onLinkOpenRef = useRef(onLinkOpen);
  onLinkOpenRef.current = onLinkOpen;
  const callbacksRef = useRef({ onError, onImageUpload, onImageDiscard, onImageRestore, onViewModeChange, onMarkdownErrorCleared, onSanitize, onImported });
  callbacksRef.current = { onError, onImageUpload, onImageDiscard, onImageRestore, onViewModeChange, onMarkdownErrorCleared, onSanitize, onImported };
  const attachmentHistory = useMemo(
    () => new AttachmentHistory(
      async (source, file) => callbacksRef.current.onImageDiscard?.(notePath, source, file),
      async (source, file) => callbacksRef.current.onImageRestore?.(notePath, source, file),
    ),
    [notePath],
  );
  const onCodeBlockError = useCallback(
    (caught: unknown) => callbacksRef.current.onError(errorMessage(caught)),
    [],
  );
  const activeViewModeRef = useRef<MarkdownViewMode>(initialViewMode);
  const [activeViewMode, setActiveViewMode] =
    useState<MarkdownViewMode>(initialViewMode);
  const editorKey = `${diagrams?.renderers.map((renderer) => renderer.id).join(",") ?? "no-diagrams"}:${Boolean(audio)}`;
  const realmInitialViewModeRef = useRef({ editorKey, mode: initialViewMode });
  if (realmInitialViewModeRef.current.editorKey !== editorKey) {
    // A new key rebuilds the editor, which must open in the mode it was left in.
    realmInitialViewModeRef.current = { editorKey, mode: activeViewModeRef.current };
  }
  const realmInitialViewMode = realmInitialViewModeRef.current.mode;
  const forceSource =
    projectSourceMode || sourceOnly || displayGuidesForceSource;
  const canSanitize =
    (sourceOnly || richBlockers.some(({ reason }) => reason === UNSUPPORTED_HTML)) &&
    !projectSourceMode && !readOnly && onSanitize !== undefined;
  const previousCommittedForceSource = useRef(forceSource);
  const [restorePreferredViewMode, setRestorePreferredViewMode] = useState(false);
  const clearPreferredViewModeRestoration = useCallback(
    () => setRestorePreferredViewMode(false),
    [],
  );
  const sourceForcedRef = useRef(forceSource);
  sourceForcedRef.current = forceSource;
  const transientViewModeChangeRef = useRef(false);
  const searchForcedSourceRef = useRef(false);
  const handledSearchRequest = useRef(0);
  useEffect(() => {
    const shouldRestore =
      previousCommittedForceSource.current && !forceSource;
    previousCommittedForceSource.current = forceSource;
    if (shouldRestore) {
      setRestorePreferredViewMode(true);
    }
  }, [forceSource]);
  const sourceLock = useMemo(
    () =>
      projectSourceMode
        ? {
            guidance:
              "Rich text mode is unavailable because this file is inside a code workspace.",
            richLabel:
              "Rich text mode unavailable inside a code workspace",
            sourceLabel: "Source mode locked inside a code workspace",
            status: "Code workspace source mode",
          }
        : sourceOnly
        ? {
            guidance:
              `Rich text mode is unavailable because line ${blockerLine} contains ${blockerReason}. Change or remove it to use Rich text mode.`,
            richLabel:
              "Rich text mode unavailable for source-only Markdown syntax",
            sourceLabel: "Source mode locked for source-only Markdown syntax",
            status: `Source only: ${blockerReason} on line ${blockerLine}`,
          }
        : {
            guidance:
              "Disable line numbers and invisible-character guides to switch editor modes.",
            richLabel:
              "Rich text mode unavailable while display guides are enabled",
            sourceLabel: "Source mode locked while display guides are enabled",
            status: "Guides lock source mode",
          },
    [blockerLine, blockerReason, projectSourceMode, sourceOnly],
  );
  const displayExtensions = useMemo(
    () => [
      ...createEditorDisplayExtensions(displaySettings, lineEnding, false),
      ...createEditorDiagnosticExtensions(),
    ],
    [displaySettings, lineEnding],
  );
  const tabExtensions = useMemo(
    () => createEditorTabExtensions(displaySettings),
    [displaySettings],
  );
  const pluginDecorationExtensions = useMemo(
    () => createPluginDecorationExtensions(pluginDecorations),
    [pluginDecorations],
  );
  const diagramRenderers = diagrams?.renderers;
  const codeBlockEditorDescriptors = useMemo<CodeBlockEditorDescriptor[]>(
    () => [
      ...(diagramRenderers
        ? [
            {
              priority: 200,
              match: (language: string | null | undefined) =>
                typeof language === "string" &&
                diagramRenderers.some((renderer) =>
                  renderer.languages.includes(
                    language.trim().toLocaleLowerCase(),
                  ),
                ),
              Editor: DiagramCodeBlockEditor,
            },
          ]
        : []),
      denoteCodeBlockEditorDescriptor,
    ],
    [diagramRenderers],
  );
  const plugins = useMemo(
    () => [
      nodeTransformBatchPlugin(),
      headingsPlugin({ allowedHeadingLevels: [1, 2, 3, 4, 5, 6] }),
      listsPlugin(),
      quotePlugin(),
      thematicBreakPlugin(),
      denotePlainTextPastePlugin({
        readClipboardText: api.readClipboardText,
        writeClipboardText: api.copyFileContent,
        onError: (caught) =>
          callbacksRef.current.onError(errorMessage(caught)),
      }),
      denoteThematicBreakShortcutPlugin({
        onInsert: (index) => {
          thematicBreaksRef.current?.delimiters.splice(index, 0, "---");
        },
      }),
      denoteTaskListShortcutPlugin(),
      denoteHashtagPlugin(),
      ...(authoring ? [styledMarkdownPlugin({ binding: authoring, source: () => editorSourceRef.current })] : []),
      ...(audio ? [audioMarkdownPlugin({ source: () => emojiSourceRef.current })] : []),
      emojiRichPlugin({ beforeChange: (history) => emojiSerialization.beforeChange(history) }),
      markdownShortcutPlugin(),
      linkPlugin({ disableAutoLink: false }),
      linkDialogPlugin({
        showLinkTitleField: true,
        onClickLinkCallback: (url) => onLinkOpenRef.current(url, ""),
        onReadOnlyClickLinkCallback: (event, _node, url) => {
          event.preventDefault();
          event.stopPropagation();
          onLinkOpenRef.current(url, "");
        },
      }),
      linkTitlePlugin(),
      attachmentHistoryPlugin({ history: attachmentHistory }),
      imagePlugin({
        imageUploadHandler: async (file) => {
          const source = await callbacksRef.current.onImageUpload(notePath, file);
          attachmentHistory.add(source, file);
          return source;
        },
        imagePreviewHandler: async (source) => {
          if (isRemoteImageSource(source)) {
            return remoteImagesAllowed ? source : BLOCKED_REMOTE_IMAGE;
          }
          if (
            source.startsWith("data:")
          ) {
            return source;
          }
          // A failed restore is reported by its owner.
          await attachmentHistory.ready(source).catch(() => {});
          try {
            return await api.readImageDataUrl(source, notePath);
          } catch (caught) {
            callbacksRef.current.onError(errorMessage(caught));
            throw caught;
          }
        },
        allowSetImageDimensions: true,
      }),
      tablePlugin(),
      codeBlockPlugin({
        defaultCodeBlockLanguage: "",
        codeBlockEditorDescriptors,
      }),
      frontmatterPlugin(),
      directivesPlugin({
        directiveDescriptors: [calloutDescriptor],
      }),
      containerDirectivesOnlyPlugin(),
      calloutInputPlugin(),
      diffSourcePlugin({
        viewMode: realmInitialViewMode,
        diffMarkdown: "",
        readOnlyDiff: false,
        codeMirrorExtensions: [
          denoteCodeMirrorTheme,
          markdownLinkKeymap,
          ...displayExtensions,
          ...pluginDecorationExtensions,
          emojiSourceExtensions,
        ],
      }),
      githubMarkdownPlugin({ snapshot: referenceSnapshotRef, math }),
      referenceMarkdownPlugin({ snapshot: referenceSnapshotRef }),
      standardMarkdownCompatibilityPlugin(),
      markdownSourceMarkersPlugin({ source: () => editorSourceRef.current }),
      richSourcePatchPlugin({ view: richSourceView, onPage: finishOpeningAfterPaint }),
      viewModePreferencePlugin({
        mode: realmInitialViewMode,
        isSourceForced: () => sourceForcedRef.current,
        suppressPersistence: () =>
          searchForcedSourceRef.current ||
          transientViewModeChangeRef.current,
        onChange: (mode) => callbacksRef.current.onViewModeChange(mode),
        onImported: (error) => {
          if (opening.part) {
            if (error) queueMicrotask(() => finishOpeningRef.current());
            return;
          }
          keepRichPageSource();
          callbacksRef.current.onImported?.(error);
        },
        onErrorCleared: () => callbacksRef.current.onMarkdownErrorCleared?.(),
        onModeChange: (mode) => {
          sourceChangePendingRef.current = false;
          if (mode === "source" && activeViewModeRef.current === "rich-text") keepRichPageSource();
          activeViewModeRef.current = mode;
          setActiveViewMode(mode);
          if (mode === "source" && searchForcedSourceRef.current) {
            queueMicrotask(() => {
              searchForcedSourceRef.current = false;
            });
          }
        },
      }),
      toolbarPlugin({
        toolbarPosition: "top",
        toolbarContents: () =>
          forceSource ? (
            <>
              <EnforceSourceMode />
              <UndoRedo />
              <Separator />
              <DisabledViewModeControls
                guidance={sourceLock.guidance}
                richLabel={sourceLock.richLabel}
                sourceLabel={sourceLock.sourceLabel}
              />
              <Separator />
              <span className="editor-source-mode-label">
                {sourceLock.status}
              </span>
              {canSanitize ? <SanitizeButton onClick={() => callbacksRef.current.onSanitize?.()} /> : null}
              {emoji && emojiPickers.length > 0 ? (
                <>
                  <Separator />
                  <EmojiToolbarActions
                    host={emoji.host}
                    pickers={emojiPickers}
                    disabled={readOnly}
                    scope={emoji.scope}
                  />
                </>
              ) : null}
            </>
          ) : (
            <>
              {restorePreferredViewMode ? (
                <RestorePreferredViewMode
                  mode={preferredViewMode}
                  openRich={openRich}
                  onRestored={clearPreferredViewModeRestoration}
                  suppressPersistence={transientViewModeChangeRef}
                />
              ) : null}
              <DiffSourceToggleWrapper
                options={["rich-text", "source"]}
                SourceToolbar={
                  <>
                    <UndoRedo />
                    {canSanitize ? <SanitizeButton onClick={() => callbacksRef.current.onSanitize?.()} /> : null}
                    {emoji && emojiPickers.length > 0 ? (
                      <>
                        <Separator />
                        <EmojiToolbarActions
                          host={emoji.host}
                          pickers={emojiPickers}
                          disabled={readOnly}
                          scope={emoji.scope}
                        />
                      </>
                    ) : null}
                  </>
                }
              >
                <UndoRedo />
                <Separator />
                <ConditionalContents
                  options={[
                    {
                      when: (editor) => $isCallout(editor?.rootNode),
                      contents: () => <ChangeCalloutType />,
                    },
                    { fallback: () => <BlockTypeSelect /> },
                  ]}
                />
                <BoldItalicUnderlineToggles />
                <CodeToggle />
                <StrikeThroughSupSubToggles options={["Strikethrough", "Sub", "Sup"]} />
                <HighlightToggle />
                <Separator />
                <ListsToggle options={["bullet", "number", "check"]} />
                <CreateLinkPreservingSelection />
                <InsertImage />
                <Separator />
                <InsertCodeBlock />
                <InsertTable />
                <InsertThematicBreak />
                <InsertCallout />
                <InsertFrontmatter />
                {canSanitize ? <SanitizeButton onClick={() => callbacksRef.current.onSanitize?.()} /> : null}
                {emoji && emojiPickers.length > 0 ? (
                  <>
                    <Separator />
                    <EmojiToolbarActions
                      host={emoji.host}
                      pickers={emojiPickers}
                      disabled={readOnly}
                      scope={emoji.scope}
                    />
                  </>
                ) : null}
              </DiffSourceToggleWrapper>
            </>
          ),
      }),
    ],
    [
      canSanitize,
      displayExtensions,
      codeBlockEditorDescriptors,
      clearPreferredViewModeRestoration,
      sourceLock,
      forceSource,
      initialViewMode,
      realmInitialViewMode,
      notePath,
      attachmentHistory,
      math,
      pluginDecorationExtensions,
      emoji?.host,
      emoji?.scope,
      emojiPickers,
      emojiSourceExtensions,
      emojiSerialization,
      authoring,
      Boolean(audio),
      preferredViewMode,
      projectSourceMode,
      readOnly,
      remoteImagesAllowed,
      restorePreferredViewMode,
      sourceOnly,
    ],
  );

  useEffect(() => {
    if (activeViewMode !== "source") {
      return;
    }
    const shell = shellRef.current;
    if (!shell) {
      return;
    }
    let attempt = 0;
    let timer = 0;
    const sync = () => {
      const view = sourceEditorView(shell);
      if (!view) {
        if (attempt < 20) {
          attempt += 1;
          timer = window.setTimeout(sync, 20);
        }
        return;
      }
      const previous = configuredEmojiSource.current;
      if (previous?.view !== view || previous.binding?.host !== emojiRef.current?.host || previous.binding?.scope !== emojiRef.current?.scope) {
        configuredEmojiSource.current = { view, binding: emojiRef.current };
        view.dispatch({
          effects: emojiCompartment.reconfigure(emojiRef.current ? createEmojiSourceExtension(() => emojiRef.current) : []),
        });
      }
      const changes = sourceChange(view, editorMarkdown);
      if (changes) {
        synchronizingSourceRef.current = true;
        try {
          view.dispatch({
            changes,
            annotations: Transaction.addToHistory.of(false),
          });
        } finally {
          synchronizingSourceRef.current = false;
        }
      }
    };
    timer = window.setTimeout(sync, 0);
    return () => window.clearTimeout(timer);
  }, [activeViewMode, editorKey, emoji?.host, emoji?.scope, emojiCompartment, editorMarkdown, notePath]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) {
      return;
    }
    applyTagPills(shell, tagColors, styledTagElements.current);
    applyHeadingAnchors(shell);
    applyGeneratedTocPresentation(shell, generatedTocs.current);
    normalizeRenderedImageDimensions(shell);
    const observer = new MutationObserver((records) => {
      let headingsChanged = false;
      let listsChanged = false;
      for (const record of records) {
        const target = record.target instanceof Element
          ? record.target
          : record.target.parentElement;
        headingsChanged ||= Boolean(target?.closest("h1, h2, h3, h4, h5, h6"));
        listsChanged ||= Boolean(target?.closest("[data-denote-generated-toc]"));
        if (record.type === "attributes") {
          if (target instanceof HTMLImageElement) normalizeRenderedImageDimensions(target);
          continue;
        }
        if (record.type === "childList") {
          for (const node of [...record.addedNodes, ...record.removedNodes]) {
            headingsChanged ||= matchesOrContains(node, "h1, h2, h3, h4, h5, h6");
            listsChanged ||= matchesOrContains(node, "ul, ol");
            if (node instanceof HTMLElement && node.isConnected) {
              normalizeRenderedImageDimensions(node);
            }
          }
        }
      }
      applyTagPills(shell, tagColors, styledTagElements.current);
      if (headingsChanged) applyHeadingAnchors(shell);
      if (listsChanged) applyGeneratedTocPresentation(shell, generatedTocs.current);
    });

    observer.observe(shell, {
      attributes: true,
      attributeFilter: ["alt", "height", "width"],
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [tagColors]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) {
      return;
    }
    if (!errorLocation) {
      sourceEditorView(shell)?.dispatch({
        effects: setEditorDiagnostic.of(null),
      });
      return;
    }
    let attempt = 0;
    let timer = 0;
    const reveal = () => {
      if (
        revealSourceLocation(
          shell,
          errorLocation,
          errorNavigationRequest > 0,
        ) ||
        attempt >= 20
      ) {
        return;
      }
      attempt += 1;
      timer = window.setTimeout(reveal, 30);
    };
    timer = window.setTimeout(reveal, 0);
    return () => window.clearTimeout(timer);
  }, [
    errorLocation?.column,
    errorLocation?.line,
    errorNavigationRequest,
    notePath,
  ]);

  useEffect(() => {
    const shell = shellRef.current;
    if (
      !shell ||
      !searchNavigation ||
      searchNavigation.request <= 0 ||
      handledSearchRequest.current === searchNavigation.request
    ) {
      return;
    }
    finishOpeningRef.current();
    let attempt = 0;
    let timer = 0;
    const reveal = () => {
      if (activeViewMode !== "source") {
        const result = revealRichTextSearch(shell, markdown, searchNavigation);
        if (result === "source-required" && searchNavigation.find?.explicit === false) {
          handledSearchRequest.current = searchNavigation.request;
          return;
        }
        if (result === "source-required") {
          searchForcedSourceRef.current = true;
          if (switchToSourceMode(shell)) {
            return;
          }
          searchForcedSourceRef.current = false;
        } else if (result === "revealed") {
          handledSearchRequest.current = searchNavigation.request;
          return;
        }
      }
      const revealed =
        activeViewMode === "source" &&
        revealSourceSearch(shell, searchNavigation);
      if (revealed || attempt >= 20) {
        handledSearchRequest.current = searchNavigation.request;
        return;
      }
      attempt += 1;
      timer = window.setTimeout(reveal, 30);
    };
    timer = window.setTimeout(reveal, 0);
    return () => window.clearTimeout(timer);
  }, [activeViewMode, markdown, notePath, searchNavigation]);

  return (
    <div
      ref={shellRef}
      className={`markdown-editor-shell${
        displaySettings.showLineNumbers
          ? " editor-display--line-numbers"
          : ""
      }`}
      onKeyDownCapture={(event) => {
        if (event.key !== "Enter") {
          return;
        }
        if (followFootnote(event.target)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const link = renderedLink(event.target, editorMarkdown);
        if (!link) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        onLinkOpen(link.href, link.text);
      }}
      onClickCapture={(event) => {
        const target =
          event.target instanceof Element ? event.target : null;
        const requestedRichMode =
          target?.closest<HTMLButtonElement>(
            'button[aria-label="Rich text"]',
          ) ?? null;
        if (requestedRichMode && activeViewMode === "source" && switchToRich()) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (followFootnote(event.target)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const link = renderedLink(event.target, editorMarkdown);
        if (!link) {
          return;
        }
        event.preventDefault();
        if (
          !shouldOpenLinkOnClick(
            link.href,
            event.metaKey || event.ctrlKey,
          )
        ) {
          return;
        }
        event.stopPropagation();
        onLinkOpen(link.href, link.text);
      }}
      onAuxClickCapture={(event) => {
        if (event.button !== 1) {
          return;
        }
        const link = renderedLink(event.target, editorMarkdown);
        if (!link) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        onLinkOpen(link.href, link.text);
      }}
    >
      <AuthoringRichContext.Provider value={authoring ? {
        binding: authoring, source: () => emojiSourceRef.current,
        snapshot: () => referenceSnapshotRef.current,
        prepare: (source) => emojiSerialization.prepare(source),
      } : null}>
      <EmojiRichContext.Provider value={emojiRichBinding}>
      <SafeRichHtmlRenderProvider notePath={notePath} onError={onError}>
        <AudioRenderContext.Provider value={audio}>
        <DiagramCodeBlockSettingsProvider binding={diagrams}>
        <DenoteCodeBlockEditorSettingsProvider
          readOnly={readOnly}
          tabExtensions={tabExtensions}
          onError={onCodeBlockError}
        >
          <MDXEditor
            key={editorKey}
            ref={ref}
            markdown={opening.part?.source ?? editorSource}
            plugins={plugins}
            className="denote-editor-root mdxeditor-full-height"
            contentEditableClassName="denote-editor-content"
            placeholder="Start writing…"
            readOnly={readOnly}
            suppressHtmlProcessing
            trim={false}
            spellCheck
            onChange={(value, initialNormalize) => {
              if (opening.part) return;
              const serialization = emojiSerialization;
              if (initialNormalize) serialization.record(value, emojiSourceRef.current);
              if (!initialNormalize) {
                if (activeViewModeRef.current === "source") {
                  // The upstream source view also publishes lifecycle and selection updates.
                  if (!sourceChangePendingRef.current) return;
                  sourceChangePendingRef.current = false;
                }
                const parse = createMarkdownParser(parseHistory);
                const exactSource = serialization.restore(value);
                if (exactSource !== undefined) {
                  const output = sourceLineBreak !== "\n" && activeViewModeRef.current === "source"
                    ? exactSource.replace(/\r\n?/g, "\n").replace(/\n/g, sourceLineBreak)
                    : exactSource;
                  generatedTocs.current = findGeneratedTocs(output, parse);
                  thematicBreaksRef.current = captureThematicBreaks(output, parse);
                  if (activeViewModeRef.current === "source") {
                    boundaryWhitespaceRef.current = captureMarkdownBoundaryWhitespace(output);
                  }
                  serialization.record(value, output);
                  publishMarkdownChange(output, parse);
                  return;
                }
                const edited = activeViewModeRef.current === "source"
                  ? value
                  : withoutSerializerStyle(value, parse);
                generatedTocs.current = findGeneratedTocs(edited, parse);
                thematicBreaksRef.current = captureThematicBreaks(edited, parse);
                let output = activeViewModeRef.current === "source"
                  ? edited
                  : restoreMarkdownBoundaryWhitespace(edited, boundaryWhitespaceRef.current!);
                if (activeViewModeRef.current === "rich-text") {
                  output = restoreRichTextBoundarySpaces(output, parse);
                }
                if (sourceLineBreak !== "\n") output = output.replace(/\r\n?/g, "\n").replace(/\n/g, sourceLineBreak);
                if (activeViewModeRef.current === "source") {
                  boundaryWhitespaceRef.current = captureMarkdownBoundaryWhitespace(output);
                }
                serialization.record(value, output);
                publishMarkdownChange(output, parse);
              }
            }}
            onError={({ error, source }) => {
              const diagnostic = {
                message: error,
                source,
                location: locateMarkdownError(directivesToCallouts(source), error),
              };
              if (onMarkdownError) {
                onMarkdownError(diagnostic);
              } else {
                onError(error);
              }
            }}
          />
        </DenoteCodeBlockEditorSettingsProvider>
        </DiagramCodeBlockSettingsProvider>
        </AudioRenderContext.Provider>
      </SafeRichHtmlRenderProvider>
      </EmojiRichContext.Provider>
      </AuthoringRichContext.Provider>
      <RichCodeBlockCopyButtons rootRef={shellRef} onError={onError} />
    </div>
  );
});

function CreateLinkPreservingSelection() {
  const openLinkDialog = usePublisher(openLinkEditDialog$);
  return (
    <button
      type="button"
      className="editor-toolbar-button"
      aria-label="Create link"
      title="Create link (Command-K / Ctrl-K)"
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => openLinkDialog()}
    >
      <Link2 aria-hidden="true" size={16} />
    </button>
  );
}

function EnforceSourceMode() {
  const setViewMode = usePublisher(viewMode$);
  useEffect(() => {
    setViewMode("source");
  }, [setViewMode]);
  return null;
}

function RestorePreferredViewMode({
  mode,
  openRich,
  onRestored,
  suppressPersistence,
}: {
  mode: MarkdownViewMode;
  openRich: () => void;
  onRestored: () => void;
  suppressPersistence: RefObject<boolean>;
}) {
  const setViewMode = usePublisher(viewMode$);
  useEffect(() => {
    suppressPersistence.current = true;
    try {
      if (mode === "rich-text") openRich();
      else setViewMode(mode);
      onRestored();
    } finally {
      suppressPersistence.current = false;
    }
  }, [mode, onRestored, openRich, setViewMode, suppressPersistence]);
  return null;
}

const EMPTY_TAG_COLORS: TagColorMap = {};

function analyzeEditorMarkdown(markdown: string, parse: MarkdownParser) {
  return {
    editorMarkdown: normalizeBareSpaceLinkDestinations(markdown, parse),
    editorSource: markdownEditorSource(markdown, parse),
    richBlockers: findRichMarkdownBlockers(markdown, parse),
  };
}

function isSourceOnly([first]: ReturnType<typeof findRichMarkdownBlockers>): boolean {
  return first?.sourceOnly === true;
}

function SanitizeButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="secondary-button editor-sanitize-button"
      title="Remove stray backslashes and unsupported HTML tags"
      onClick={onClick}
    >
      Sanitize
    </button>
  );
}

/** Goes from a footnote number to its text, or back. */
function followFootnote(target: EventTarget | null): boolean {
  const link = target instanceof Element
    ? target.closest<HTMLElement>("[data-denote-footnote], [data-denote-footnote-back]")
    : null;
  const page = link?.closest(".denote-editor-content");
  if (!link || !page) return false;
  const { denoteFootnote, denoteFootnoteBack } = link.dataset;
  const destination = denoteFootnote === undefined
    ? [...page.querySelectorAll<HTMLElement>("[data-denote-footnote]")]
        .find(({ dataset }) => dataset.denoteFootnote === denoteFootnoteBack)
    : [...page.querySelectorAll<HTMLElement>("[data-denote-footnote-back]")]
        .find(({ dataset }) => dataset.denoteFootnoteBack === denoteFootnote);
  destination?.scrollIntoView({ block: "center" });
  destination?.focus({ preventScroll: true });
  return true;
}

function applyHeadingAnchors(root: HTMLElement) {
  const usedSlugs = new Set<string>();
  const headings = [...root.querySelectorAll<HTMLElement>(
    ".denote-editor-content h1, .denote-editor-content h2, .denote-editor-content h3, .denote-editor-content h4, .denote-editor-content h5, .denote-editor-content h6",
  )];
  // Links in notes count Markdown headings only, so those get their names first.
  const isHtml = (heading: HTMLElement) => heading.closest(".safe-rich-html") !== null;
  for (const heading of [...headings.filter((item) => !isHtml(item)), ...headings.filter(isHtml)]) {
    heading.id = nextHeadingSlug(renderedHeadingText(heading), usedSlugs);
  }
}

function matchesOrContains(node: Node, selector: string): boolean {
  return node instanceof Element &&
    (node.matches(selector) || node.querySelector(selector) !== null);
}

function normalizeRenderedImageDimensions(root: HTMLElement) {
  const images = root instanceof HTMLImageElement
    ? [root]
    : root.querySelectorAll<HTMLImageElement>('img[width="inherit"], img[height="inherit"]');
  for (const image of images) {
    if (image.getAttribute("width") !== "inherit" &&
        image.getAttribute("height") !== "inherit") continue;
    image
      .closest<HTMLElement>('[data-editor-block-type="image"]')
      ?.classList.add("denote-image-block");
    if (image.getAttribute("width") === "inherit") {
      image.removeAttribute("width");
    }
    if (image.getAttribute("height") === "inherit") {
      image.removeAttribute("height");
    }
  }
}

function applyGeneratedTocPresentation(
  root: HTMLElement,
  tocs: readonly GeneratedToc[],
) {
  const editor = root.querySelector<HTMLElement>(".denote-editor-content");
  if (!editor) {
    return;
  }
  for (const list of editor.querySelectorAll<HTMLElement>(
    "[data-denote-generated-toc]",
  )) {
    list.classList.remove("denote-generated-toc");
    list.removeAttribute("data-denote-generated-toc");
    list.removeAttribute("aria-label");
  }
  const lists = [...editor.children].filter(
    (
      child,
    ): child is HTMLUListElement | HTMLOListElement =>
      child instanceof HTMLUListElement || child instanceof HTMLOListElement,
  );
  const claimed = new Set<HTMLElement>();
  for (const { listIndex, itemCount, links } of tocs) {
    const matches = (list: HTMLElement | undefined) =>
      list !== undefined && !claimed.has(list) && sameRenderedToc(list, itemCount, links);
    const list = matches(lists[listIndex]) ? lists[listIndex] : lists.find(matches);
    if (!list) {
      continue;
    }
    claimed.add(list);
    list.classList.add("denote-generated-toc");
    list.setAttribute("data-denote-generated-toc", "");
    list.setAttribute("aria-label", "Table of contents");
  }
}

function sameRenderedToc(
  list: HTMLElement,
  expectedItemCount: number,
  expectedLinks: string[],
): boolean {
  const itemCount = [...list.children].filter(
    (child) => child instanceof HTMLLIElement,
  ).length;
  const links = [...list.querySelectorAll<HTMLAnchorElement>("a[href]")].map(
    (anchor) => anchor.getAttribute("href") ?? "",
  );
  return (
    itemCount === expectedItemCount &&
    links.length === expectedLinks.length &&
    links.every((link, index) => link === expectedLinks[index])
  );
}

function renderedHeadingText(heading: HTMLElement): string {
  return [...heading.childNodes].map(renderedNodeText).join("");
}

function renderedNodeText(node: Node): string {
  if (node instanceof Text) {
    return node.data;
  }
  if (node instanceof HTMLImageElement) {
    return node.alt;
  }
  if (node instanceof HTMLElement && node.dataset.denoteFootnote !== undefined) return "";
  return [...node.childNodes].map(renderedNodeText).join("");
}

function revealSourceLocation(
  shell: HTMLElement,
  location: MarkdownErrorLocation,
  focus: boolean,
): boolean {
  const editorElement = shell.querySelector<HTMLElement>(
    ".mdxeditor-source-editor .cm-editor",
  );
  const view = editorElement ? EditorView.findFromDOM(editorElement) : null;
  if (!view) {
    return false;
  }
  const line = view.state.doc.line(
    Math.max(1, Math.min(location.line, view.state.doc.lines)),
  );
  const anchor = Math.min(
    line.to,
    line.from + Math.max(0, location.column - 1),
  );
  view.dispatch({
    selection: { anchor },
    effects: [
      setEditorDiagnostic.of(location),
      EditorView.scrollIntoView(anchor, { y: "center" }),
    ],
  });
  if (focus) {
    view.focus();
  }
  return true;
}

function sourceEditorView(shell: HTMLElement): EditorView | null {
  const editorElement = shell.querySelector<HTMLElement>(
    ".mdxeditor-source-editor .cm-editor",
  );
  return editorElement ? EditorView.findFromDOM(editorElement) : null;
}

function revealSourceSearch(
  shell: HTMLElement,
  navigation: EditorSearchNavigation,
): boolean {
  const view = sourceEditorView(shell);
  if (!view) {
    return false;
  }
  if (navigation.find) {
    const range = sourceRange(view, navigation);
    if (!range) {
      return false;
    }
    view.dispatch({
      selection: { anchor: range.from, head: range.to },
      effects: EditorView.scrollIntoView(range.from, { y: "center" }),
    });
    return true;
  }
  const source = view.state.doc.toString();
  const from = Math.max(0, Math.min(navigation.from, source.length));
  const to = Math.max(from, Math.min(navigation.to, source.length));
  const exact =
    source.slice(from, to).toLocaleLowerCase() ===
    navigation.text.toLocaleLowerCase();
  const fallback = exact
    ? { from, to }
    : findCaseInsensitiveMatches(source, navigation.text)[0];
  if (!fallback) {
    return false;
  }
  view.dispatch({
    selection: { anchor: fallback.from, head: fallback.to },
    effects: EditorView.scrollIntoView(fallback.from, { y: "center" }),
  });
  view.focus();
  return true;
}

function switchToSourceMode(shell: HTMLElement): boolean {
  const sourceToggle = shell.querySelector<HTMLButtonElement>(
    'button[aria-label="Source mode"]',
  );
  if (!sourceToggle) {
    return false;
  }
  sourceToggle.click();
  return true;
}

function revealRichTextSearch(
  shell: HTMLElement,
  markdown: string,
  navigation: EditorSearchNavigation,
): "revealed" | "not-ready" | "source-required" {
  const root = shell.querySelector<HTMLElement>(".denote-editor-content");
  if (!root || !navigation.text) {
    return "not-ready";
  }
  if (navigation.find) {
    if (!root.textContent && markdown) {
      return "not-ready";
    }
    const range = locateInRichText(root, markdown, navigation, navigation.find.query);
    if (!range) {
      return "source-required";
    }
    highlightCurrentMatch(range);
    range.startContainer.parentElement?.scrollIntoView?.({ block: "center" });
    return "revealed";
  }
  const entries: Array<{ node: Text; start: number; end: number }> = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let combined = "";
  let node = walker.nextNode();
  while (node) {
    const textNode = node as Text;
    const start = combined.length;
    combined += textNode.data;
    entries.push({ node: textNode, start, end: combined.length });
    node = walker.nextNode();
  }
  if (!combined && markdown) {
    return "not-ready";
  }
  const sourceMatches = findCaseInsensitiveMatches(markdown, navigation.text);
  const exactTarget = sourceMatches.findIndex(
    (match) => match.from === navigation.from && match.to === navigation.to,
  );
  const targetIndex =
    exactTarget >= 0
      ? exactTarget
      : sourceMatches.reduce(
          (closest, match, index) =>
            closest < 0 ||
            Math.abs(match.from - navigation.from) <
              Math.abs(sourceMatches[closest].from - navigation.from)
              ? index
              : closest,
          -1,
        );
  const renderedMatches = findCaseInsensitiveMatches(
    combined,
    navigation.text,
  );
  if (
    targetIndex < 0 ||
    renderedMatches.length !== sourceMatches.length ||
    !renderedMatches[targetIndex]
  ) {
    return "source-required";
  }
  const { from: matchStart, to: matchEnd } = renderedMatches[targetIndex];
  const startEntry = entries.find(
    (entry) => matchStart >= entry.start && matchStart < entry.end,
  );
  const endEntry = entries.find(
    (entry) => matchEnd > entry.start && matchEnd <= entry.end,
  );
  if (!startEntry || !endEntry) {
    return "not-ready";
  }
  root.focus();
  const range = document.createRange();
  range.setStart(startEntry.node, matchStart - startEntry.start);
  range.setEnd(endEntry.node, matchEnd - endEntry.start);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  startEntry.node.parentElement?.scrollIntoView?.({
    behavior: "smooth",
    block: "center",
  });
  return "revealed";
}

const TAG_ONLY_LINE =
  /^\s*#[\p{L}\p{N}\p{M}_/-]+(?:[ \t]+#[\p{L}\p{N}\p{M}_/-]+)*\s*$/u;

function applyTagPills(
  root: HTMLElement,
  colors: TagColorMap,
  styledElements: Set<HTMLElement>,
) {
  for (const element of styledElements) {
    element.classList.remove("denote-inline-tag");
    delete element.dataset.tag;
    element.style.removeProperty("--tag-color");
  }
  styledElements.clear();
  const editor = root.querySelector<HTMLElement>(".denote-editor-content");
  const finalBlock = editor ? lastContentBlock(editor) : null;
  if (!(finalBlock instanceof HTMLParagraphElement)) {
    return;
  }
  const lines = renderedLineText(finalBlock).split("\n");
  const lineText = lines[lines.length - 1] ?? "";
  if (!TAG_ONLY_LINE.test(lineText)) {
    return;
  }
  const breaks = [...finalBlock.querySelectorAll("br")];
  const lastBreak = breaks[breaks.length - 1];
  for (const element of finalBlock.querySelectorAll<HTMLElement>(
    ".denote-hashtag",
  )) {
    if (
      lastBreak &&
      !(
        lastBreak.compareDocumentPosition(element) &
        Node.DOCUMENT_POSITION_FOLLOWING
      )
    ) {
      continue;
    }
    element.classList.add("denote-inline-tag");
    applyInlineTagColor(element, colors);
    styledElements.add(element);
  }
}

function lastContentBlock(editor: HTMLElement): HTMLElement | null {
  let child = editor.lastElementChild;
  while (child) {
    if (child instanceof HTMLElement &&
        (renderedLineText(child).trim() !== "" ||
         child.matches("hr, pre, table, ul, ol, blockquote"))) return child;
    child = child.previousElementSibling;
  }
  return null;
}

function renderedLineText(node: Node): string {
  if (node instanceof Text) {
    return node.data;
  }
  if (node instanceof HTMLBRElement) {
    return "\n";
  }
  return [...node.childNodes].map(renderedLineText).join("");
}

function applyInlineTagColor(
  element: HTMLElement | null,
  colors: TagColorMap,
) {
  if (!element?.matches(".denote-inline-tag")) {
    return;
  }
  const tag = normalizeTag(element.textContent ?? "");
  if (!tag) {
    return;
  }
  const style = tagColorStyle(resolveTagColor(tag, colors));
  element.dataset.tag = tag;
  element.style.setProperty("--tag-color", style["--tag-color"]);
}

function DisabledViewModeControls({
  guidance,
  richLabel,
  sourceLabel,
}: {
  guidance: string;
  richLabel: string;
  sourceLabel: string;
}) {
  const guidanceId = useId();
  return (
    <span
      className="editor-disabled-modes"
      title={guidance}
      role="note"
      tabIndex={0}
      aria-label={guidance}
    >
      <button
        type="button"
        disabled
        aria-label={richLabel}
        aria-describedby={guidanceId}
      >
        Rich
      </button>
      <button
        type="button"
        disabled
        aria-label={sourceLabel}
        aria-describedby={guidanceId}
        aria-pressed="true"
      >
        Source
      </button>
      <span id={guidanceId} className="sr-only">
        {guidance}
      </span>
    </span>
  );
}

function RichCodeBlockCopyButtons({
  rootRef,
  onError,
}: {
  rootRef: RefObject<HTMLDivElement | null>;
  onError: (message: string) => void;
}) {
  const [targets, setTargets] = useState<HTMLElement[]>([]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const markedTargets = new Set<HTMLElement>();
    const scan = () => {
      const next = [
        ...root.querySelectorAll<HTMLElement>(".denote-editor-content pre"),
        ...root.querySelectorAll<HTMLElement>(
          ".denote-editor-content [data-denote-code-block-editor]",
        ),
      ]
        .filter(
          (target, index, values) =>
            values.indexOf(target) === index && target.isConnected,
        );
      for (const target of markedTargets) {
        if (!next.includes(target)) {
          target.classList.remove(
            "rich-code-block",
            "rich-code-block--editor",
          );
          markedTargets.delete(target);
        }
      }
      for (const target of next) {
        target.classList.add("rich-code-block");
        if (target.querySelector(".cm-editor")) {
          target.classList.add("rich-code-block--editor");
        } else {
          target.classList.remove("rich-code-block--editor");
        }
        markedTargets.add(target);
      }
      setTargets((current) =>
        current.length === next.length &&
        current.every((target, index) => target === next[index])
          ? current
          : next,
      );
    };
    scan();
    const observer = new MutationObserver((records) => {
      if (records.some((record) =>
        [...record.addedNodes, ...record.removedNodes].some((node) =>
          matchesOrContains(node, "pre, [data-denote-code-block-editor], .cm-editor"),
        ),
      )) scan();
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const target of markedTargets) {
        target.classList.remove(
          "rich-code-block",
          "rich-code-block--editor",
        );
      }
    };
  }, [rootRef]);

  return targets.map((target, index) =>
    createPortal(
      <CodeBlockCopyButton
        key={index}
        target={target}
        onError={onError}
      />,
      target,
    ),
  );
}

function CodeBlockCopyButton({
  target,
  onError,
}: {
  target: HTMLElement;
  onError: (message: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="rich-code-block__copy"
      contentEditable={false}
      aria-label="Copy code block"
      title="Copy code block"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        void api
          .copyFileContent(codeBlockText(target))
          .then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1_500);
          })
          .catch((caught) => onError(errorMessage(caught)));
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function codeBlockText(target: HTMLElement): string {
  const editor = target.querySelector<HTMLElement>(".cm-editor");
  const view = editor ? EditorView.findFromDOM(editor) : null;
  if (view) {
    return view.state.doc.toString();
  }
  return target.querySelector("code, .denote-code-block-editor__text")?.textContent ?? "";
}

function renderedLink(
  target: EventTarget | null,
  markdown: string,
): { href: string; text: string } | null {
  if (!(target instanceof Element)) {
    return null;
  }
  const link = target.closest<HTMLAnchorElement>("a[href]");
  if (!link) {
    return null;
  }
  const href = link.getAttribute("href") ?? "";
  const text = link.textContent ?? "";
  const referenceTarget = link.dataset.denoteReferenceTarget;
  if (referenceTarget !== undefined) {
    return { href: referenceTarget, text };
  }
  if (link.hasAttribute("data-denote-safe-rich-html-link")) {
    return { href, text };
  }
  return {
    href: recoverMarkdownLinkTarget(markdown, text, href) ?? href,
    text,
  };
}
