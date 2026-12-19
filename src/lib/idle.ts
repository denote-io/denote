/** Runs the callback once the app is idle. WebKit cannot tell, so it waits a moment there. */
export function whenIdle(callback: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(callback, { timeout: 1_500 });
    return () => window.cancelIdleCallback(handle);
  }
  const timer = window.setTimeout(callback, 500);
  return () => window.clearTimeout(timer);
}
