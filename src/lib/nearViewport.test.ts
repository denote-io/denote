import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { whenNearViewport } from "./nearViewport";

const observers: FakeObserver[] = [];

class FakeObserver {
  observed = new Set<Element>();
  constructor(
    private callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit,
  ) {
    observers.push(this);
  }
  observe(element: Element) { this.observed.add(element); }
  unobserve(element: Element) { this.observed.delete(element); }
  report(target: Element, isIntersecting: boolean) {
    this.callback(
      [{ target, isIntersecting } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.useRealTimers();
  observers.length = 0;
  vi.unstubAllGlobals();
});

function wait(scroller: Element | null) {
  const element = document.createElement("div");
  const callback = vi.fn();
  return { element, callback, stop: whenNearViewport(element, scroller, callback) };
}

describe("whenNearViewport", () => {
  it("runs right away without a scroller or an observer", () => {
    expect(wait(null).callback).toHaveBeenCalledOnce();
    vi.stubGlobal("IntersectionObserver", undefined);
    expect(wait(document.createElement("div")).callback).toHaveBeenCalledOnce();
  });

  it("runs the first few of a page right away and the others once they come near", () => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    const scroller = document.createElement("div");
    const items = Array.from({ length: 6 }, () => wait(scroller));
    expect(items.map(({ callback }) => callback.mock.calls.length)).toEqual([1, 1, 1, 1, 0, 0]);
    expect(observers).toHaveLength(1);
    expect(observers[0].options.root).toBe(scroller);

    observers[0].report(items[4].element, false);
    expect(items[4].callback).not.toHaveBeenCalled();
    observers[0].report(items[4].element, true);
    observers[0].report(items[4].element, true);
    expect(items[4].callback).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(items[4].callback).toHaveBeenCalledOnce();
    expect(observers[0].observed).toEqual(new Set([items[5].element]));

    items[5].stop();
    observers[0].report(items[5].element, true);
    vi.runAllTimers();
    expect(items[5].callback).not.toHaveBeenCalled();
    expect(observers[0].observed.size).toBe(0);
  });

  it("skips what a jump only passes, until it comes near again", () => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    const scroller = document.createElement("div");
    const passed = Array.from({ length: 5 }, () => wait(scroller))[4];
    observers[0].report(passed.element, true);
    vi.advanceTimersByTime(60);
    observers[0].report(passed.element, false);
    vi.advanceTimersByTime(20);
    observers[0].report(passed.element, true);
    vi.advanceTimersByTime(60);
    expect(passed.callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40);
    expect(passed.callback).toHaveBeenCalledOnce();
  });
});
