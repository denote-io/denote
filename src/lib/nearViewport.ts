interface Watcher {
  observer: IntersectionObserver;
  callbacks: Map<Element, () => void>;
  eager: number;
}

const EAGER_ELEMENTS = 4;
const MARGIN = "1000px 0px";
/** A jump through the page passes an element sooner than this. */
const STAY_MS = 100;
const watchers = new WeakMap<Element, Watcher>();

/**
 * Runs the callback once the element is about to scroll into view and stays
 * there, so a jump does not run those of everything it passes. The first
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
    const arrivals = new WeakMap<Element, object>();
    const observer = new IntersectionObserver((entries) => {
      const batch = {};
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) arrivals.delete(target);
        else if (!arrivals.has(target)) arrivals.set(target, batch);
      }
      window.setTimeout(() => {
        for (const { target } of entries) {
          // It may have left, and even come back, in the meantime.
          if (arrivals.get(target) !== batch) continue;
          arrivals.delete(target);
          const run = callbacks.get(target);
          callbacks.delete(target);
          observer.unobserve(target);
          run?.();
        }
      }, STAY_MS);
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
