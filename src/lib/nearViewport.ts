interface Watcher {
  observer: IntersectionObserver;
  callbacks: Map<Element, () => void>;
  eager: number;
}

const EAGER_ELEMENTS = 4;
const MARGIN = "1000px 0px";
const watchers = new WeakMap<Element, Watcher>();

/**
 * Runs the callback once the element is about to scroll into view. The first
 * few elements of a page run right away, so the part a note opens at never
 * changes after it was painted. Returns a function that stops waiting.
 */
export function whenNearViewport(
  element: Element,
  scroller: Element | null,
  callback: () => void,
): () => void {
  if (!scroller || typeof IntersectionObserver === "undefined") {
    callback();
    return () => {};
  }
  let watcher = watchers.get(scroller);
  if (!watcher) {
    const callbacks: Watcher["callbacks"] = new Map();
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        const run = callbacks.get(target);
        callbacks.delete(target);
        observer.unobserve(target);
        run?.();
      }
    }, { root: scroller, rootMargin: MARGIN });
    watcher = { observer, callbacks, eager: EAGER_ELEMENTS };
    watchers.set(scroller, watcher);
  }
  if (watcher.eager > 0) {
    watcher.eager -= 1;
    callback();
    return () => {};
  }
  const { observer, callbacks } = watcher;
  callbacks.set(element, callback);
  observer.observe(element);
  return () => {
    callbacks.delete(element);
    observer.unobserve(element);
  };
}
