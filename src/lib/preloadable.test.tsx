import { act, cleanup, render, screen } from "@testing-library/react";
import { Suspense, useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { preloadable } from "./preloadable";

const mounted = vi.fn();
function Synthetic({ text }: { text: string }) {
  useEffect(() => { mounted(); }, []);
  return <p>{text}</p>;
}
const show = (Part: ReturnType<typeof preloadable<{ text: string }>>, text = "Invented") => (
  <ErrorBoundary onError={Part.retry} fallback={(error) => <p role="alert">{error.message}</p>}>
    <Suspense fallback={<p>Loading</p>}><Part text={text} /></Suspense>
  </ErrorBoundary>
);

afterEach(() => { cleanup(); vi.restoreAllMocks(); mounted.mockClear(); });

describe("preloadable", () => {
  it("shows a preloaded component at once and loads it only once", async () => {
    const load = vi.fn(async () => Synthetic);
    const Part = preloadable(load);
    await Promise.all([Part.preload(), Part.preload()]);
    render(show(Part));
    expect(screen.getByText("Invented")).toBeVisible();
    expect(load).toHaveBeenCalledOnce();
  });

  it("shows the loading message without a preload and keeps the component when it renders again", async () => {
    const Part = preloadable(async () => Synthetic);
    const { rerender } = render(show(Part));
    expect(screen.getByText("Loading")).toBeVisible();
    expect(await screen.findByText("Invented")).toBeVisible();
    rerender(show(Part, "Changed"));
    expect(screen.getByText("Changed")).toBeVisible();
    expect(mounted).toHaveBeenCalledOnce();
  });

  it("shows why loading failed and loads again when it opens the next time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const load = vi.fn(async () => Synthetic).mockRejectedValueOnce(new Error("synthetic failure"));
    const Part = preloadable(load);
    render(show(Part));
    expect(await screen.findByRole("alert")).toHaveTextContent("synthetic failure");
    expect(load).toHaveBeenCalledOnce();
    cleanup();
    render(show(Part));
    expect(await screen.findByText("Invented")).toBeVisible();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("only logs a failed preload", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const Part = preloadable(vi.fn(async () => Synthetic).mockRejectedValueOnce(new Error("synthetic failure")));
    await Part.preload();
    expect(warn).toHaveBeenCalledOnce();
    await act(async () => { render(show(Part)); });
    expect(screen.getByText("Invented")).toBeVisible();
  });
});
