import type { FindQuery } from "./replace";

const PROBE_TIMEOUT_MS = 3_000;

/**
 * Runs a regular expression in a worker first. Some patterns take exponential
 * time, and a running expression cannot be interrupted: on the main thread it
 * would freeze the window, with unsaved edits in it.
 */
export function probeRegex(
  contents: string[],
  query: FindQuery,
  signal?: AbortSignal,
): Promise<void> {
  if (!query.regex || !query.find) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("../workers/regexProbe.worker.ts", import.meta.url),
      { type: "module" },
    );
    const finish = (error?: Error) => {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
      if (error) reject(error);
      else resolve();
    };
    const abort = () => finish(new DOMException("Search replaced.", "AbortError"));
    const timeout = window.setTimeout(
      () => finish(new Error("This regular expression takes too long. Simplify it.")),
      PROBE_TIMEOUT_MS,
    );
    worker.onmessage = (event: MessageEvent<{ error?: string }>) =>
      finish(event.data.error ? new Error(event.data.error) : undefined);
    worker.onerror = (event) =>
      finish(new Error(event.message || "Unable to run the regular expression."));
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    else worker.postMessage({ contents, query });
  });
}
