import { expect, test, type Locator, type Page } from "@playwright/test";
import { build } from "vite";
import { painted } from "./browser";

let fixture = "";
let pageErrors: string[] = [];

test.beforeAll(async () => {
  const bundle = await build({
    configFile: false,
    logLevel: "error",
    build: {
      write: false,
      lib: {
        entry: "benchmarks/nativeFixture.ts",
        name: "syntheticNativeFixture",
        formats: ["iife"],
      },
    },
  });
  const bundles = Array.isArray(bundle) ? bundle : [bundle];
  if (bundles.length !== 1 || !("output" in bundles[0])) {
    throw new Error("Expected a single synthetic fixture bundle.");
  }
  const entry = bundles[0].output.find((output) => output.type === "chunk");
  if (!entry || entry.type !== "chunk") throw new Error("Missing synthetic fixture entrypoint.");
  fixture = entry.code;
});

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript({ content: fixture });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Small.md", exact: true })).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect(pageErrors).toEqual([]);
  expect(await page.evaluate(() => window.__DENOTE_BENCHMARK__.unexpectedCommands)).toEqual([]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

async function openPage(page: Page, name: string, expectedText: string): Promise<number> {
  const button = page.getByRole("button", { name, exact: true });
  await button.evaluate((element, readyText) => {
    window.__DENOTE_BENCHMARK__.openingLatency = null;
    element.addEventListener("click", (event) => {
      const started = event.timeStamp;
      const observer = new MutationObserver(() => {
        const editor = document.querySelector<HTMLElement>(
          ".pane-surface:not([hidden]) .denote-editor-content",
        );
        if (!editor?.textContent?.includes(readyText)) return;
        observer.disconnect();
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (!editor.isConnected || editor.getClientRects().length === 0) {
            throw new Error("Synthetic page became hidden before its ready paint");
          }
          window.__DENOTE_BENCHMARK__.openingLatency = performance.now() - started;
        }));
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }, { once: true, capture: true });
  }, expectedText);
  await button.click();
  await expect.poll(() => page.evaluate(() =>
    window.__DENOTE_BENCHMARK__.openingLatency,
  )).not.toBeNull();
  await expect(page.getByRole("textbox", { name: "editable markdown", exact: true }))
    .toContainText(expectedText);
  const elapsed = await page.evaluate(() => window.__DENOTE_BENCHMARK__.openingLatency);
  if (elapsed === null) throw new Error("Missing synthetic page-opening measurement");
  return elapsed;
}

async function typeSample(page: Page, editor: Locator, target?: Locator): Promise<number[]> {
  if (target) {
    await target.click();
    await target.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      range.collapse(false);
      const selection = window.getSelection();
      if (!selection) throw new Error("Missing synthetic typing selection");
      selection.removeAllRanges();
      selection.addRange(range);
    });
  } else {
    await editor.focus();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
  }
  await painted(page);
  await page.evaluate(() => { window.__DENOTE_BENCHMARK__.inputLatencies = []; });
  for (let index = 0; index < 20; index += 1) {
    await page.keyboard.type("x");
    await expect.poll(() => page.evaluate(() =>
      window.__DENOTE_BENCHMARK__.inputLatencies.length,
    )).toBe(index + 1);
  }
  return page.evaluate(() => window.__DENOTE_BENCHMARK__.inputLatencies);
}

function percentile95(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.ceil(sorted.length * 0.95) - 1];
}

for (const mode of ["rich", "markdown-source"] as const) {
  test(`${mode} typing reaches the next paint without long input stalls`, async ({ page }, info) => {
    const opening = await openPage(page, "Typing.md", "Typing target");
    if (mode === "markdown-source") {
      await page.getByRole("radio", { name: "Source mode", exact: true }).click();
    }
    const editor = mode === "rich"
      ? page.getByRole("textbox", { name: "editable markdown", exact: true })
      : page.locator(".markdown-editor-shell").getByRole("textbox");
    await expect(editor).toHaveCount(1);
    const latencies = await typeSample(
      page,
      editor,
      mode === "rich" ? page.getByText("Typing target", { exact: true }) : undefined,
    );
    const p95 = percentile95(latencies);
    const maximum = Math.max(...latencies);
    const budget = mode === "rich" ? 250 : 150;
    await info.attach(`${mode}-interaction-latencies`, {
      body: JSON.stringify({ opening, p95, maximum, budget, samples: latencies }),
      contentType: "application/json",
    });
    console.log(JSON.stringify({ benchmark: `${mode}-typing`, opening, p95, maximum, budget }));
    expect(p95, "95th-percentile key-to-paint latency").toBeLessThan(budget);
    expect(maximum, "worst key-to-paint latency").toBeLessThan(500);
    await expect.poll(() => page.evaluate(() =>
      window.__DENOTE_BENCHMARK__.documents["Typing.md"],
    )).toContain(`Typing target${"x".repeat(20)}`);
  });
}

test("large Markdown pages become visibly ready within the render budget", async ({ page }, info) => {
  const cold = await openPage(page, "Reading.md", "Synthetic section 499");
  await openPage(page, "Small.md", "Ready.");
  const warm = await openPage(page, "Reading.md", "Synthetic section 499");
  await info.attach("page-opening-latencies", {
    body: JSON.stringify({ cold, warm, coldBudget: 2500, warmBudget: 1500 }),
    contentType: "application/json",
  });
  console.log(JSON.stringify({
    benchmark: "page-opening", cold, warm, coldBudget: 2500, warmBudget: 1500,
  }));
  expect(cold, "cold large-page opening").toBeLessThan(2500);
  expect(warm, "warm large-page opening").toBeLessThan(1500);
});

test("find keeps up with typing in a 30,000-word note", async ({ page }, info) => {
  await openPage(page, "Huge.md", "Synthetic section 1099");
  await page.keyboard.press("ControlOrMeta+f");
  const find = page.getByRole("textbox", { name: "Find", exact: true });
  await expect(find).toBeFocused();
  await page.evaluate(() => {
    const latencies: number[] = [];
    Reflect.set(window, "__findLatencies", latencies);
    document.addEventListener("input", (event) => {
      requestAnimationFrame(() => requestAnimationFrame(() =>
        latencies.push(performance.now() - event.timeStamp)));
    }, true);
  });
  const text = "synthetic";
  for (const [index, letter] of [...text].entries()) {
    await page.keyboard.type(letter);
    await expect.poll(() => page.evaluate(() => Reflect.get(window, "__findLatencies").length)).toBe(index + 1);
  }
  await expect(page.locator(".find-bar__count")).toHaveText(/^1 of [\d,]+$/);
  const latencies: number[] = await page.evaluate(() => Reflect.get(window, "__findLatencies"));
  const maximum = Math.max(...latencies);
  await info.attach("find-latencies", {
    body: JSON.stringify({ maximum, samples: latencies }),
    contentType: "application/json",
  });
  console.log(JSON.stringify({ benchmark: "huge-find", maximum, samples: latencies }));
  expect(maximum, "worst find key-to-paint latency").toBeLessThan(250);
});

// Longest time between two frames from the click until the result is painted.
async function longestFrame(page: Page, button: Locator, done: () => Promise<void>): Promise<number> {
  await page.evaluate(() => {
    let last = performance.now();
    let longest = 0;
    const tick = () => {
      const now = performance.now();
      longest = Math.max(longest, now - last);
      last = now;
      Reflect.set(window, "__longestFrame", longest);
      Reflect.set(window, "__frames", requestAnimationFrame(tick));
    };
    tick();
  });
  await button.click();
  await done();
  await painted(page);
  return page.evaluate(() => {
    cancelAnimationFrame(Reflect.get(window, "__frames"));
    return Reflect.get(window, "__longestFrame") as number;
  });
}

test("a 30,000-word note shows its first screen early and returns from Source in place", async ({ page }, info) => {
  // The editor code is loaded, so only the note itself counts.
  await openPage(page, "Small.md", "Ready.");
  await page.getByRole("button", { name: "Huge.md", exact: true }).evaluate((element) => {
    element.addEventListener("click", ({ timeStamp }) => {
      const tick = () => {
        const shown = [...document.querySelectorAll<HTMLElement>(".pane-surface:not([hidden]) .denote-editor-content")]
          .some((content) => content.offsetHeight > 0 && content.textContent?.includes("Synthetic section 1"));
        // This frame paints the text. The next one may have to wait for the rest of the note.
        if (shown) Reflect.set(window, "__firstScreen", performance.now() - timeStamp);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, { once: true, capture: true });
  });
  await page.getByRole("button", { name: "Huge.md", exact: true }).click();
  await page.waitForFunction(() => Reflect.has(window, "__firstScreen"));
  const firstScreen = await page.evaluate(() => Reflect.get(window, "__firstScreen") as number);
  const editor = page.getByRole("textbox", { name: "editable markdown", exact: true });
  await expect(editor).toContainText("Synthetic section 1099");
  const block = await page.getByText("Typing target", { exact: true }).elementHandle();

  await page.getByRole("radio", { name: "Source mode", exact: true }).click();
  await expect(editor).toBeHidden();
  const toRich = await longestFrame(page, page.getByRole("radio", { name: "Rich text", exact: true }), () =>
    expect(editor).toBeVisible());
  expect(await block?.evaluate((element) => element.isConnected), "an unchanged block must stay").toBe(true);

  const outlineItem = page.locator("button", { hasText: /^Synthetic section 700$/ });
  await outlineItem.scrollIntoViewIfNeeded();
  const jump = await longestFrame(page, outlineItem, () =>
    expect(page.locator("#synthetic-section-700")).toBeInViewport());

  const result = { firstScreen, toRich, jump };
  await info.attach("huge-first-screen", { body: JSON.stringify(result), contentType: "application/json" });
  console.log(JSON.stringify({ benchmark: "huge-first-screen", ...result }));
  expect(firstScreen, "first screen of a huge note").toBeLessThan(1000);
  expect(toRich, "longest frame of returning to Rich").toBeLessThan(1000);
  expect(jump, "longest frame of an outline jump").toBeLessThan(500);
});

test("replacing and switching tabs keep the editor of a 30,000-word note", async ({ page }, info) => {
  await openPage(page, "Huge.md", "Synthetic section 1099");
  const editor = page.getByRole("textbox", { name: "editable markdown", exact: true });
  const original = await editor.elementHandle();
  const isKept = () => editor.evaluate((element, first) => element === first, original);
  const saved = (word: string) => page.evaluate((text) =>
    window.__DENOTE_BENCHMARK__.documents["Huge.md"].split(text).length - 1, word);
  await page.keyboard.press("ControlOrMeta+h");
  await page.getByRole("textbox", { name: "Find", exact: true }).fill("invented");
  await page.getByRole("textbox", { name: "Replace with", exact: true }).fill("made");
  await expect(page.locator(".find-bar__count")).toHaveText("1 of 1,100");
  const one = await longestFrame(page, page.getByRole("button", { name: "Replace", exact: true }), () =>
    expect(page.locator(".find-bar__count")).toHaveText("1 of 1,099"));
  const all = await longestFrame(page, page.getByRole("button", { name: "Replace all", exact: true }), () =>
    expect(page.locator(".find-bar__count")).toHaveText("No results"));
  expect(await saved("document is made")).toBe(1100);
  await expect(editor).not.toContainText("invented");
  const undo = await longestFrame(page, page.getByRole("button", { name: "Undo replace", exact: true }), () =>
    expect(page.locator(".find-bar__count")).toHaveText("1 of 1,099"));
  expect(await saved("document is invented")).toBe(1099);
  expect(await isKept(), "replacing must not open a new editor").toBe(true);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "New tab", exact: true }).click();
  await openPage(page, "Small.md", "Ready.");
  const tab = page.getByRole("tab", { name: /Huge/ });
  const switching = await longestFrame(page, tab, () => expect(editor).toContainText("Synthetic section 1099"));
  expect(await isKept(), "a recent tab must return to its editor").toBe(true);

  const result = { one, all, undo, switching };
  await info.attach("huge-replace-and-switch", { body: JSON.stringify(result), contentType: "application/json" });
  console.log(JSON.stringify({ benchmark: "huge-replace-and-switch", ...result }));
  expect(one, "longest frame of one replacement").toBeLessThan(750);
  expect(all, "longest frame of replacing 1,099 matches").toBeLessThan(2500);
  expect(undo, "longest frame of undoing them").toBeLessThan(2500);
  expect(switching, "longest frame of returning to a tab").toBeLessThan(750);
});

test("the placeholder of an empty page lines up with the caret at any pane width", async ({ page }) => {
  await page.addInitScript(() => { window.__DENOTE_REMOTE_IMAGE_NOTE__ = ""; });
  await page.addInitScript({ content: fixture });
  await page.reload();
  await page.getByRole("button", { name: "Small.md", exact: true }).click();
  const placeholder = page.getByText("Start writing…", { exact: true });
  const line = page.getByRole("textbox", { name: "editable markdown", exact: true }).locator("p");
  // Below and above the 820px text column, which is centred in a wider pane.
  for (const width of [1000, 1440, 2000]) {
    await page.setViewportSize({ width, height: 900 });
    await painted(page);
    const [shown, caret] = await Promise.all([placeholder.boundingBox(), line.boundingBox()]);
    expect(caret, `empty line at ${width}px`).not.toBeNull();
    expect(shown?.x, `placeholder at ${width}px`).toBeCloseTo(caret!.x, 0);
    expect(shown?.y, `placeholder at ${width}px`).toBeCloseTo(caret!.y, 0);
  }
});

test("formatting buttons never show beside or through the view mode switch", async ({ page }) => {
  await page.getByRole("button", { name: "Small.md", exact: true }).click();
  const toolbar = page.locator(".mdxeditor-toolbar:visible");
  const sourceMode = toolbar.getByRole("radio", { name: "Source mode" });
  await expect(sourceMode).toBeVisible();
  // The outline overlays the toolbar below 1100px by design.
  await page.getByRole("button", { name: "Hide outline", exact: true }).click();
  for (const width of [920, 1100, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await painted(page);
    const covered = await toolbar.evaluate((element) => {
      const modes = element.lastElementChild!;
      const start = modes.getBoundingClientRect().left;
      const box = element.getBoundingClientRect();
      const leaks: string[] = [];
      for (let scroll = 0; scroll <= element.scrollWidth - element.clientWidth; scroll += 8) {
        element.scrollLeft = scroll;
        for (let x = Math.ceil(start) + 1; x < box.right - 1; x += 2) {
          const hit = document.elementFromPoint(x, box.top + box.height / 2);
          if (hit !== element && !modes.contains(hit)) leaks.push(`${scroll}:${x}`);
        }
      }
      element.scrollLeft = 0;
      const style = getComputedStyle(modes);
      return {
        leaks,
        edge: box.right - modes.getBoundingClientRect().right,
        opaque: style.backgroundColor === getComputedStyle(element).backgroundColor,
        overflows: element.scrollWidth > element.clientWidth,
      };
    });
    expect(covered.leaks, `buttons over the switch at ${width}px`).toEqual([]);
    expect(covered.edge, `gap after the switch at ${width}px`).toBeCloseTo(0, 0);
    expect(covered.opaque, `switch background at ${width}px`).toBe(true);
    if (width === 920) expect(covered.overflows).toBe(true);
  }

  await page.setViewportSize({ width: 920, height: 900 });
  const last = toolbar.getByRole("button", { name: "Insert frontmatter" });
  await last.focus();
  await painted(page);
  const [button, modes] = await Promise.all([
    last.boundingBox(),
    toolbar.locator(":scope > :last-child").boundingBox(),
  ]);
  expect(button!.x + button!.width).toBeLessThanOrEqual(modes!.x);
});

test("plain source typing remains responsive in a large synthetic document", async ({ page }, info) => {
  await page.getByRole("button", { name: "Source.txt", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Edit Source.txt", exact: true });
  await expect(editor).toBeVisible();
  const latencies = await typeSample(page, editor);
  const p95 = percentile95(latencies);
  await info.attach("source-interaction-latencies", {
    body: JSON.stringify({ p95, samples: latencies }),
    contentType: "application/json",
  });
  console.log(JSON.stringify({ benchmark: "source-typing", p95 }));
  expect(p95, "source key-to-paint latency").toBeLessThan(150);
  expect(Math.max(...latencies)).toBeLessThan(500);
  await expect.poll(() => page.evaluate(() =>
    window.__DENOTE_BENCHMARK__.documents["Source.txt"],
  )).toContain("x".repeat(20));
});

for (const mode of ["rich", "markdown-source"] as const) {
  test(`${mode} editing stays responsive in a 30,000-word note`, async ({ page }, info) => {
    const size = await page.evaluate(() => {
      const source = window.__DENOTE_BENCHMARK__.documents["Huge.md"];
      return { characters: source.length, words: source.split(/\s+/u).length };
    });
    expect(size.characters).toBeGreaterThan(200_000);
    expect(size.words).toBeGreaterThan(30_000);
    const opening = await openPage(page, "Huge.md", "Synthetic section 1099");
    if (mode === "markdown-source") {
      await page.getByRole("radio", { name: "Source mode", exact: true }).click();
    }
    const editor = mode === "rich"
      ? page.getByRole("textbox", { name: "editable markdown", exact: true })
      : page.locator(".markdown-editor-shell").getByRole("textbox");
    await expect(editor).toHaveCount(1);
    const latencies = await typeSample(
      page,
      editor,
      mode === "rich" ? page.getByText("Typing target", { exact: true }) : undefined,
    );
    const p95 = percentile95(latencies);
    const maximum = Math.max(...latencies);
    await info.attach(`huge-${mode}-latencies`, {
      body: JSON.stringify({ ...size, opening, p95, maximum, samples: latencies }),
      contentType: "application/json",
    });
    console.log(JSON.stringify({ benchmark: `huge-${mode}`, ...size, opening, p95, maximum }));
    expect(opening, "huge note opening").toBeLessThan(5000);
    expect(p95, "95th-percentile key-to-paint latency").toBeLessThan(250);
    expect(maximum, "worst key-to-paint latency").toBeLessThan(500);
    await expect.poll(() => page.evaluate(() =>
      window.__DENOTE_BENCHMARK__.documents["Huge.md"],
    )).toContain(`Typing target${"x".repeat(20)}`);
  });
}
