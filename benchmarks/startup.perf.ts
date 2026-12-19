import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";

const EDITOR_CHUNK = /\/assets\/MarkdownEditor-[^/]+\.js$/;
let native = "";

test.beforeAll(async () => {
  const bundle = await build({
    configFile: false, logLevel: "error",
    build: { write: false, lib: { entry: "benchmarks/nativeFixture.ts", name: "syntheticNativeFixture", formats: ["iife"] } },
  });
  const output = Array.isArray(bundle) ? bundle[0] : bundle;
  const chunk = "output" in output ? output.output.find((item) => item.type === "chunk") : null;
  if (!chunk || chunk.type !== "chunk") throw new Error("Missing synthetic fixture entry.");
  native = chunk.code;
});

/** Time from a click on a note until the frame that paints its text. */
async function openNote(page: Page, name: string, text: string): Promise<number> {
  const button = page.getByRole("button", { name, exact: true });
  await button.evaluate((element, ready) => {
    Reflect.deleteProperty(window, "__opened");
    element.addEventListener("click", ({ timeStamp }) => {
      const tick = () => {
        const shown = [...document.querySelectorAll<HTMLElement>(".pane-surface:not([hidden]) .denote-editor-content")]
          .some((content) => content.offsetHeight > 0 && content.textContent?.includes(ready));
        if (shown) Reflect.set(window, "__opened", performance.now() - timeStamp);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, { once: true, capture: true });
  }, text);
  await button.click();
  await page.waitForFunction(() => Reflect.has(window, "__opened"));
  return page.evaluate(() => Reflect.get(window, "__opened") as number);
}

test("the first note after launch opens without a loading pause", async ({ page }, info) => {
  await page.addInitScript({ content: native });
  await page.goto("/");
  const first = page.getByRole("button", { name: "Small.md", exact: true });
  await expect(first).toBeVisible();
  const launch = await page.evaluate(() => performance.now());
  // Someone needs a moment to pick a note.
  await page.waitForTimeout(2500);
  const cold = await openNote(page, "Small.md", "Ready.");
  const result = { launch, cold };
  console.log(JSON.stringify({ benchmark: "first-open", ...result }));
  await info.attach("first-open", { body: JSON.stringify(result), contentType: "application/json" });
  expect(cold, "first note after launch").toBeLessThan(250);
});

test("a note opens after the editor failed to load once", async ({ page }) => {
  await page.addInitScript({ content: native });
  let failing = true;
  await page.route(EDITOR_CHUNK, (route) => failing ? route.abort() : route.continue());
  await page.goto("/");
  await page.getByRole("button", { name: "Small.md", exact: true }).click();
  await expect(page.getByText("Unable to load this editor.")).toBeVisible();
  failing = false;
  await openNote(page, "Typing.md", "Typing target");
});
