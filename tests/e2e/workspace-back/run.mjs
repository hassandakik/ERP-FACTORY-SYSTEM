// Run from the repository root with node tests/e2e/workspace-back/run.mjs.
// Uses the production navigation components with deterministic local records.
import assert from "node:assert/strict";
import { build } from "esbuild";
import puppeteer from "puppeteer";
import { printLine } from "../cliOutput.mjs";

const { outputFiles } = await build({
  entryPoints: ["tests/e2e/workspace-back/fixture.tsx"],
  outdir: "out",
  write: false,
  bundle: true,
  minify: true,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "import.meta.env.DEV": "false", "import.meta.env.PROD": "true" },
});
const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
${outputFiles.find((f) => f.path.endsWith(".css"))?.text ?? ""}
main{height:400px;overflow:auto;overflow-anchor:none}
[data-table-scroll-region],[data-horizontal-scroll-region]{overflow:auto;overflow-anchor:none}
table{border-collapse:collapse} td{height:30px;padding:0} .sr-only{position:absolute;clip-path:inset(100%)}
</style><div id="app"></div>`;
const script = outputFiles.find((f) => f.path.endsWith(".js")).text;
const paths = [
  "/stock",
  "/ledger",
  "/voucher-detail/42",
  "/tracking",
  "/factory/production-report",
  "/sales-report",
  "/properties/units",
  "/retail/inventory",
  "/sp/reports",
  "/pos-containers",
  "/pos",
];

function snapshot() {
  const grid = document.querySelector("[data-table-scroll-region]");
  const top = grid.getBoundingClientRect().top;
  const row = [...grid.querySelectorAll("[data-row-id]")].find((item) => item.getBoundingClientRect().bottom > top);
  return {
    url: location.href,
    filter: document.querySelector("#filter").value,
    page: document.querySelector("#page").textContent,
    group: document.querySelector("#group").ariaExpanded,
    main: document.querySelector("main").scrollTop,
    top: grid.scrollTop,
    left: grid.scrollLeft,
    periods: document.querySelector("[data-horizontal-scroll-region]").scrollLeft,
    row: row.dataset.rowId,
    offset: row.getBoundingClientRect().top - top,
    reads: document.querySelector("#reads").textContent,
  };
}

async function run(page, path, evict) {
  const session = await page.createCDPSession();
  const offline = (value) =>
    session.send("Network.emulateNetworkConditions", {
      offline: value,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  await page.goto("https://workspace.test" + path + "?group=EG#items");
  await page.addScriptTag({ content: script });
  await page.waitForSelector("#filter");
  await page.type("#filter", "EG");
  await page.click("#page");
  await page.click("#group");
  await page.evaluate(() => {
    const grid = document.querySelector("[data-table-scroll-region]");
    window.originalGrid = grid;
    document.querySelector("main").scrollTop = 137;
    document.querySelector("[data-horizontal-scroll-region]").scrollLeft = 281;
    grid.scrollTo(354, grid.querySelectorAll("tr").length > 1000 ? 38213 : 1207);
  });
  const before = await page.evaluate(snapshot);
  assert.ok(before.top > 1000 && before.left === 354 && before.periods === 281);
  assert.equal(before.main, 137);
  assert.equal(before.reads, "1");
  assert.equal(before.filter, "EG");
  assert.equal(before.page, "2");
  assert.equal(before.group, "true");
  await page.click("#open");
  await page.waitForSelector("[data-page-back-owner]");
  if (evict) await page.evaluate(() => window.dispatchEvent(new Event("memorypressure")));
  await offline(true);
  await page.waitForFunction(() => !navigator.onLine);
  // Start sampling before the key press, so a jump on the first visible frame fails the test.
  await page.addScriptTag({
    content: `
    window.framesAfterReturn = [];
    requestAnimationFrame(function sample() {
      if (document.querySelector("#filter")) window.framesAfterReturn.push((${snapshot.toString()})());
      if (window.framesAfterReturn.length < 5) requestAnimationFrame(sample);
    });
  `,
  });
  if (path === "/ledger") await page.goBack();
  else if (path === "/pos") await page.click("[data-page-back-owner]");
  else await page.keyboard.press("Escape");
  await page.waitForSelector("#filter");
  const same = await page.evaluate(() => window.originalGrid === document.querySelector("[data-table-scroll-region]"));
  assert.equal(same, !evict, path);
  await page.waitForFunction(() => window.framesAfterReturn.length === 5);
  for (const frame of await page.evaluate(() => window.framesAfterReturn)) assert.deepEqual(frame, before, path);
  await offline(false);
  await session.detach();
}

const browser = await puppeteer.launch({ headless: true });
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    await page.setViewport({ width: mobile ? 390 : 1366, height: 820, isMobile: mobile, hasTouch: mobile });
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.setRequestInterception(true);
    page.on("request", (req) =>
      req.isNavigationRequest() ? req.respond({ contentType: "text/html", body: html }) : req.abort()
    );
    for (const path of paths) await run(page, path, false);
    await run(page, "/stock", true);
    assert.deepEqual(errors, []);
    printLine(mobile ? "Mobile" : "Desktop", "passed all offline returns and eviction recovery");
    await page.close();
  }
} finally {
  await browser.close();
}
