import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// These are deadlines for a stuck test, not performance budgets: a query returns
// as soon as it matches. Testing Library's default of one second is shorter than
// a cold App render on the slowest CI runner.
configure({ asyncUtilTimeout: 10_000 });

afterEach(() => {
  if (typeof document !== "undefined") {
    cleanup();
  }
});

if (typeof HTMLDialogElement !== "undefined") {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };

  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
}

if (typeof Range !== "undefined") {
  Range.prototype.getClientRects = function getClientRects() {
    return [] as unknown as DOMRectList;
  };

  Range.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return new DOMRect();
  };
}

class ResizeObserverStub implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = ResizeObserverStub;
}

class WorkerStub extends EventTarget {
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;

  postMessage() {}
  terminate() {}
}

if (typeof globalThis.Worker === "undefined") {
  vi.stubGlobal("Worker", WorkerStub);
}
