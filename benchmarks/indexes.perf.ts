import { expect, test } from "@playwright/test";
import { build } from "vite";

async function fixture(entry: string): Promise<string> {
  const bundle = await build({
    configFile: false, logLevel: "error",
    build: { write: false, lib: { entry, name: "syntheticIndexFixture", formats: ["iife"] } },
  });
  const output = Array.isArray(bundle) ? bundle[0] : bundle;
  if (!("output" in output)) throw new Error("Missing index benchmark output.");
  const chunk = output.output.find((item) => item.type === "chunk");
  if (!chunk || chunk.type !== "chunk") throw new Error("Missing index benchmark entry.");
  return chunk.code;
}

let native = "";
let projections = "";
test.beforeAll(async () => {
  native = await fixture("benchmarks/nativeFixture.ts");
  projections = await fixture("benchmarks/indexProjectionFixture.ts");
});

test("twenty thousand notes index off-thread while edits remain responsive and update only the changed file", async ({ page }, info) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  let searchWorkers = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("worker", (worker) => { if (worker.url().includes("search.worker")) searchWorkers += 1; });
  await page.addInitScript({ content: `window.__DENOTE_LARGE_INDEX__ = true;\n${native}` });
  await page.goto("/");
  await page.getByRole("button", { name: "Small.md", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "editable markdown", exact: true });
  await expect(editor).toContainText("Ready.");
  await expect.poll(() => searchWorkers).toBe(1);
  const initialReads = await page.evaluate(() => window.__DENOTE_BENCHMARK__.indexReads.length);
  const initialPaths = await page.evaluate(() => window.__DENOTE_BENCHMARK__.indexReads.flat());
  expect(new Set(initialPaths).size).toBe(20_005);
  expect(await page.evaluate(() => window.__DENOTE_BENCHMARK__.indexReads.every((paths) => paths.length <= 128))).toBe(true);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByText("Ready.", { exact: true }).click();
  await page.getByText("Ready.", { exact: true }).evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    const selection = window.getSelection();
    if (!selection) throw new Error("Missing synthetic index selection");
    selection.removeAllRanges();
    selection.addRange(range);
    window.__DENOTE_BENCHMARK__.inputLatencies = [];
  });
  for (let index = 0; index < 20; index += 1) {
    await page.keyboard.type("x");
    await expect.poll(() => page.evaluate(() => window.__DENOTE_BENCHMARK__.inputLatencies.length)).toBe(index + 1);
  }
  const samples = await page.evaluate(() => window.__DENOTE_BENCHMARK__.inputLatencies);
  const sorted = [...samples].sort((left, right) => left - right);
  const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
  const maximum = Math.max(...samples);
  expect(p95).toBeLessThan(250);
  expect(maximum).toBeLessThan(500);
  await expect.poll(() => page.evaluate(() => window.__DENOTE_BENCHMARK__.indexReads.length), { timeout: 20_000 })
    .toBeGreaterThan(initialReads);
  await expect.poll(() => page.evaluate(() => window.__DENOTE_BENCHMARK__.documents["Small.md"]))
    .toContain(`Ready.${"x".repeat(20)}`);
  const updates = await page.evaluate((start) => window.__DENOTE_BENCHMARK__.indexReads.slice(start), initialReads);
  expect(updates.flat()).toEqual(["Small.md"]);
  await page.getByRole("textbox", { name: "Search text", exact: true }).fill("x".repeat(20));
  await expect(page.locator(".search-result").first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole("textbox", { name: "Search text", exact: true }).fill("19999");
  await expect(page.locator(".search-result").filter({ hasText: "Synthetic-19999.md" })).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => window.__DENOTE_BENCHMARK__.unexpectedCommands)).toEqual([]);
  expect(errors).toEqual([]);
  await expect(page.getByRole("alert")).toHaveCount(0);
  console.log(JSON.stringify({ benchmark: "large-vault-indexing", documents: 20_005, p95, maximum, updatedPaths: updates.flat() }));
  await info.attach("large-vault-indexing", {
    body: JSON.stringify({ documents: 20_005, p95, maximum, samples, updates }), contentType: "application/json",
  });
});

for (const text of ["similar", "varied"] as const) {
  test(`searching twenty thousand ${text} notes stays quick`, async ({ page }, info) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript({ content: `window.__DENOTE_LARGE_INDEX__ = ${text === "varied" ? '"varied"' : "true"};\n${native}` });
    await page.addInitScript(() => {
      const log = { pending: 0, updates: [] as number[], queries: {} as Record<string, number>, cancelled: 0 };
      Reflect.set(window, "__searchLog", log);
      const Original = window.Worker;
      window.Worker = class extends Original {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          if (!String(url).includes("search.worker")) return;
          Reflect.set(window, "__searchWorker", this);
          const sent = new Map<number, { type: string; query: string; at: number }>();
          const post = this.postMessage.bind(this);
          this.postMessage = (request: { id: number; type: string; request?: { query: string } }) => {
            sent.set(request.id, { type: request.type, query: request.request?.query ?? "", at: performance.now() });
            log.pending += 1;
            post(request);
          };
          this.addEventListener("message", ({ data }) => {
            const request = sent.get(data.id);
            if (!request) return;
            log.pending -= 1;
            const elapsed = performance.now() - request.at;
            if (data.cancelled) log.cancelled += 1;
            else if (request.type === "update") log.updates.push(elapsed);
            else if (request.type === "query") log.queries[request.query] = elapsed;
          });
        }
      };
    });
    await page.goto("/");
    const log = () => page.evaluate(() => Reflect.get(window, "__searchLog") as {
      pending: number; updates: number[]; queries: Record<string, number>; cancelled: number;
    });
    await page.getByRole("button", { name: "Search", exact: true }).click();
    // The app queries once the whole index is built.
    await expect.poll(async () => Object.keys((await log()).queries).length, { timeout: 40_000 }).toBeGreaterThan(0);
    const field = page.getByRole("textbox", { name: "Search text", exact: true });
    const words = text === "varied" ? ["commonword", "rareword", "absentword"] : ["invented", "19999", "absentword"];
    for (const word of words) {
      await field.fill(word);
      await expect.poll(async () => word in (await log()).queries, { timeout: 20_000 }).toBe(true);
      if (word === "absentword") await expect(page.locator(".search-result")).toHaveCount(0);
      else await expect(page.locator(".search-result").first()).toBeVisible();
    }
    // Both reach the worker together, so the first must notice the second while it runs.
    const superseded = await page.evaluate((word) => new Promise<boolean>((resolve) => {
      const worker = Reflect.get(window, "__searchWorker") as Worker;
      worker.addEventListener("message", ({ data }) => { if (data.id === -1) resolve(data.cancelled === true); });
      for (const id of [-1, -2]) worker.postMessage({ id, type: "query", request: word });
    }), words[0]);
    expect(superseded, "a newer query must stop the older one").toBe(true);
    const { updates, queries } = await log();
    const result = {
      text, build: updates.reduce((total, value) => total + value, 0),
      queries: Object.fromEntries(words.map((word) => [word, queries[word]])),
    };
    console.log(JSON.stringify({ benchmark: "large-vault-search", ...result }));
    await info.attach(`large-vault-search-${text}`, { body: JSON.stringify(result), contentType: "application/json" });
    expect(Math.max(...Object.values(result.queries)), "slowest query").toBeLessThan(750);
    expect(errors).toEqual([]);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}

test("large-vault graph, task and calendar snapshots reuse every unchanged note", async ({ page }, info) => {
  await page.goto("about:blank");
  await page.addScriptTag({ content: projections });
  const result = await page.evaluate(() => window.__DENOTE_INDEX_PROJECTIONS__());
  expect(result.documents).toBe(20_000);
  expect(result.graphChanges).toBe(1);
  expect(result.taskChanges).toBe(1);
  expect(result.reusedGraph).toBe(result.graphCount - 1);
  expect(result.reusedTasks).toBe(result.taskCount - 1);
  expect(result.reusedCalendar).toBe(result.calendarCount - 1);
  expect(result.elapsed).toBeLessThan(200);
  console.log(JSON.stringify({ benchmark: "incremental-projections", ...result }));
  await info.attach("incremental-projections", { body: JSON.stringify(result), contentType: "application/json" });
});
