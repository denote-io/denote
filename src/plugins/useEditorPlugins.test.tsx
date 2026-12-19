import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useEditorPlugins } from "./useEditorPlugins";

const mermaid = { pluginId: "example.diagram", id: "example.diagram.renderer" };
const math = { pluginId: "example.math", id: "example.math.renderer" };
const speech = { pluginId: "example.speech", id: "example.speech.tool" };

function mount(diagrams = [mermaid]) {
  return renderHook(
    ({ diagrams, tools }) => useEditorPlugins({ diagrams, tools }),
    { initialProps: { diagrams, tools: [] as typeof speech[] } },
  );
}

function focusEditor() {
  document.body.innerHTML = `<button>Outside</button><div class="markdown-editor-shell"><button>Bold</button><input></div>`;
  document.querySelector("input")?.focus();
}

describe("useEditorPlugins", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("adds a new plugin at once when nobody is in an editor", () => {
    const { result, rerender } = mount();
    rerender({ diagrams: [mermaid, math], tools: [speech] });
    expect(result.current).toEqual({ diagrams: [mermaid, math], tools: [speech] });
  });

  it("keeps new plugins waiting until the focus leaves the editor", async () => {
    const { result, rerender } = mount();
    focusEditor();
    const tools = [speech];
    rerender({ diagrams: [mermaid, math], tools });
    expect(result.current).toEqual({ diagrams: [mermaid], tools: [] });

    act(() => document.querySelectorAll("button")[1].focus());
    await new Promise((resolve) => window.setTimeout(resolve, 5));
    expect(result.current.tools).toEqual([]);

    act(() => document.querySelectorAll("button")[0].focus());
    await waitFor(() => expect(result.current).toEqual({ diagrams: [mermaid, math], tools }));
  });

  it("removes a plugin at once, and lets it wait when it returns", () => {
    const { result, rerender } = mount([mermaid, math]);
    focusEditor();
    rerender({ diagrams: [mermaid], tools: [] });
    expect(result.current.diagrams).toEqual([mermaid]);
    rerender({ diagrams: [mermaid, math], tools: [] });
    expect(result.current.diagrams).toEqual([mermaid]);
  });

  it("removes a plugin at once while another one waits", () => {
    const { result, rerender } = mount();
    focusEditor();
    rerender({ diagrams: [mermaid, math], tools: [] });
    rerender({ diagrams: [math], tools: [] });
    expect(result.current.diagrams).toEqual([]);
  });
});
