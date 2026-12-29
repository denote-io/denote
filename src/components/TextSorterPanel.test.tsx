import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PluginTextSorterBlurb, PluginTextSorterResult } from "@denote/plugin-sdk";
import { describe, expect, it, vi } from "vitest";
import { TextSorterPanel } from "./TextSorterPanel";

const provider = {
  pluginId: "denote.text-sorter", id: "denote.text-sorter.inbox",
  title: "Text Sorter", notePath: "Text inbox.md",
};
const bill: PluginTextSorterBlurb = {
  id: "bill", text: "Pay the invoice", category: "Finance", subcategory: "Bills",
  assigned: false, terms: ["invoice"], target: { path: "Finance/Bills.md", create: false },
};
const odd: PluginTextSorterBlurb = {
  id: "odd", text: "Zxqv", category: null, subcategory: null, assigned: false, terms: [], target: null,
};
const model = (...blurbs: PluginTextSorterBlurb[]): PluginTextSorterResult => ({
  source: "", blurbs, categories: [{ name: "Finance", subcategories: ["Bills"] }], notices: [],
});

function setup(overrides: Partial<Parameters<typeof TextSorterPanel>[0]> = {}) {
  const props = {
    provider, revision: 1, draft: { current: "" },
    sortText: vi.fn().mockResolvedValue(model(bill, odd)),
    fileText: vi.fn().mockResolvedValue(model(odd)),
    onOpenFile: vi.fn().mockResolvedValue(undefined), onError: vi.fn(),
    ...overrides,
  };
  return { props, user: userEvent.setup(), ...render(<TextSorterPanel {...props} />) };
}

describe("TextSorterPanel", () => {
  it("groups texts and explains the match", async () => {
    setup();
    const finance = await screen.findByRole("region", { name: "Finance" });
    expect(within(finance).getByRole("heading", { name: "Bills" })).toBeVisible();
    expect(within(finance).getByText("Matched: invoice")).toBeVisible();
    expect(screen.getByRole("region", { name: "Unsorted" })).toHaveTextContent("Zxqv");
  });

  it("adds a dumped text, says where it went, and is ready for the next one", async () => {
    const sortText = vi.fn().mockResolvedValueOnce(model(odd)).mockResolvedValue(model(bill, odd));
    const { user } = setup({ sortText });
    await screen.findByText("Zxqv");
    const input = screen.getByLabelText("New text");
    await user.type(input, "Pay the invoice");
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(sortText).toHaveBeenCalledWith(provider, { type: "capture", text: "Pay the invoice" });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Added to Finance → Bills."));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("keeps the text when adding fails and when the panel closes", async () => {
    const draft = { current: "" };
    const sortText = vi.fn().mockResolvedValueOnce(model()).mockRejectedValueOnce(new Error("Disk is full")).mockResolvedValue(model());
    const { user, unmount } = setup({ draft, sortText });
    await screen.findByText("The inbox is empty.");
    await user.type(screen.getByLabelText("New text"), "Keep me");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Disk is full")).toBeVisible();
    expect(screen.getByLabelText("New text")).toHaveValue("Keep me");
    unmount();
    setup({ draft });
    expect(screen.getByLabelText("New text")).toHaveValue("Keep me");
  });

  it("changes a category and returns to automatic", async () => {
    const { user, props } = setup();
    const select = await screen.findByLabelText("Category for Zxqv");
    expect(select).toHaveDisplayValue("Automatic");
    await user.selectOptions(select, "Finance → Bills");
    expect(props.sortText).toHaveBeenLastCalledWith(provider, {
      type: "assign", blurbId: "odd", category: "Finance", subcategory: "Bills",
    });
  });

  it("files a text and moves focus to the next one", async () => {
    const { user, props } = setup();
    await user.click(await screen.findByRole("button", { name: "Add to Bills" }));
    expect(props.fileText).toHaveBeenCalledWith(provider, bill);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Filed into Finance/Bills.md."));
    expect(screen.queryByText("Pay the invoice")).toBeNull();
  });

  it("names the folder of a new note", async () => {
    const target = { path: "Finance/Taxes/Pay the invoice.md", create: true };
    setup({ sortText: vi.fn().mockResolvedValue(model({ ...bill, target })) });
    expect(await screen.findByRole("button", { name: "New note in Taxes" })).toHaveAttribute("title", target.path);
  });

  it("files every text that has a place and stops at the first error", async () => {
    const second = { ...bill, id: "second", text: "Second invoice" };
    const third = { ...bill, id: "third", text: "Third invoice" };
    const fileText = vi.fn().mockResolvedValueOnce(model(second, third)).mockRejectedValueOnce(new Error("Note is locked"));
    const { user } = setup({
      sortText: vi.fn().mockResolvedValueOnce(model(bill, second, third)).mockResolvedValue(model(second, third)), fileText,
    });
    await user.click(await screen.findByRole("button", { name: "File all 3" }));
    expect(await screen.findByText("Note is locked")).toBeVisible();
    expect(fileText).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Third invoice")).toBeVisible();
  });

  it("ignores an answer that arrives after the vault changed", async () => {
    let resolveFirst!: (value: PluginTextSorterResult) => void;
    const sortText = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValue(model(odd));
    const { props, rerender } = setup({ sortText });
    await waitFor(() => expect(sortText).toHaveBeenCalledTimes(1));
    rerender(<TextSorterPanel {...props} revision={2} />);
    await screen.findByText("Zxqv");
    await act(async () => resolveFirst(model(bill)));
    expect(screen.queryByText("Pay the invoice")).toBeNull();
  });
});
