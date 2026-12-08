import { useEffect, useMemo, useRef, useState } from "react";
import {
  isPluginAuthoringResultFor, MAX_AUTHORING_SOURCE_BYTES, textStyleDelimiter,
  type PluginAuthoringRequest, type PluginAuthoringResult, type PluginTextStyle,
} from "@denote/plugin-sdk";
import { errorMessage } from "../lib/api";
import type { DocumentBatch, SearchDocument } from "../types";
import type { HighlightSearchMatches } from "../lib/search";
import type { PluginAuthoringContribution } from "./workerRuntime";
import { searchDocumentBytes } from "../lib/searchDocuments";

interface HighlightIndexState {
  key: string;
  matches: HighlightSearchMatches[];
  loading: boolean;
  notice: string;
  error: string;
}
const STYLE_DELIMITER = /=(?:yellow|red|green|blue|purple)=/;
const UNSUPPORTED_TEXT = /[\u0000\u202a-\u202e\u2066-\u2069]/u;
const EMPTY: HighlightIndexState = { key: "", matches: [], loading: false, notice: "", error: "" };
const LOADING: HighlightIndexState = { ...EMPTY, loading: true };

export function useHighlightIndex(
  workspace: string | null,
  provider: PluginAuthoringContribution | null,
  request: (pluginId: string, providerId: string, request: PluginAuthoringRequest) => Promise<PluginAuthoringResult>,
  batch: DocumentBatch | null,
) {
  const key = workspace && provider ? `${workspace}\u0000${provider.pluginId}\u0000${provider.id}` : "";
  const snapshot = useMemo(() => key && batch ? highlightDocuments(batch) : null, [key, batch]);
  const cache = useRef(new Map<string, { source: string; spans: PluginTextStyle[] }>());
  const cacheKey = useRef("");
  const requester = useRef(request);
  requester.current = request;
  const [state, setState] = useState(EMPTY);
  useEffect(() => {
    if (cacheKey.current !== key) { cache.current.clear(); cacheKey.current = key; }
    if (!key || !provider || !snapshot || !batch) { setState(EMPTY); return; }
    let cancelled = false;
    const currentCache = cache.current;
    const paths = new Set(snapshot.documents.map((document) => document.path));
    for (const path of currentCache.keys()) if (!paths.has(path)) currentCache.delete(path);
    setState((current) => ({ ...current, key, loading: true, error: "" }));
    void (async () => {
      const matches: HighlightSearchMatches[] = [];
      let total = 0;
      let bounded = false;
      for (const document of snapshot.documents) {
        if (cancelled) return;
        let parsed = currentCache.get(document.path);
        if (!parsed || parsed.source !== document.content) {
          const input: PluginAuthoringRequest = { feature: "text-styling", action: "parse", source: document.content };
          const result = await requester.current(provider.pluginId, provider.id, input);
          if (cancelled) return;
          if (!isPluginAuthoringResultFor(input, result) || result.feature !== "text-styling" || result.action !== "parse") {
            throw new Error("The highlight index returned invalid excerpts.");
          }
          parsed = { source: document.content, spans: result.spans.filter((span) => span.style === "highlight") };
          currentCache.set(document.path, parsed);
        }
        const available = parsed.spans.slice(0, Math.max(0, Math.min(128, 10_000 - total)));
        bounded ||= available.length < parsed.spans.length;
        total += available.length;
        if (available.length) matches.push({
          path: document.path, contentHash: document.contentHash,
          matches: available.map((span) => {
            const delimiter = textStyleDelimiter(span.style, span.color);
            return { from: span.from + delimiter.length, to: span.to - delimiter.length };
          }),
        });
      }
      if (!cancelled) setState({
        key, matches, loading: false, error: "",
        notice: [
          snapshot.skippedCount ? `Highlight search skipped ${snapshot.skippedCount} ${snapshot.skippedCount === 1 ? "note" : "notes"} larger than 4 MiB or with unsupported control characters.` : "",
          bounded ? "Highlight search shows at most 128 excerpts per note and 10,000 in total." : "",
        ].filter(Boolean).join(" "),
      });
    })().catch((caught) => {
      if (!cancelled) setState({ ...EMPTY, key, error: errorMessage(caught) });
    });
    return () => { cancelled = true; };
  }, [key, snapshot, batch]);
  return !key ? EMPTY : state.key === key ? state : LOADING;
}

function highlightDocuments(batch: DocumentBatch): { documents: SearchDocument[]; skippedCount: number } {
  const documents: SearchDocument[] = [];
  let skippedCount = 0;
  for (const document of batch.documents) {
    if (document.kind !== "markdown" || document.encoding !== "utf8" || !/\.(?:md|markdown)$/i.test(document.path) ||
      !STYLE_DELIMITER.test(document.content)) continue;
    if (searchDocumentBytes(document) > MAX_AUTHORING_SOURCE_BYTES || UNSUPPORTED_TEXT.test(document.content)) skippedCount += 1;
    else documents.push(document);
  }
  return { documents, skippedCount };
}
