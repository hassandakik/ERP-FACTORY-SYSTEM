/** Render the built app in Chromium with synthetic API responses. Run after npm run build. */
import assert from "node:assert/strict";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer";
import { preview } from "vite";
import { printLine } from "./cliOutput.mjs";

const output = path.resolve(
  process.env.UI_UNIFICATION_BROWSER_OUTPUT ?? "artifacts/ux-regression-browser/ui-unification"
);
const viewports = [
  { width: 1440, height: 900 },
  { width: 390, height: 844, isMobile: true, hasTouch: true },
];
const testId = (id) => `[data-testid="${id}"]`;

async function expectText(page, selector, text) {
  await page.waitForFunction(
    (selector, text) => {
      const element = document.querySelector(selector);
      return element?.getClientRects().length && element.textContent.trim() === text;
    },
    {},
    selector,
    text
  );
}

async function expectTabs(page, name, labels) {
  const list = `[role="tablist"][aria-label="${name}"]`;
  await page.waitForSelector(list, { visible: true });
  const tabs = await page.$$eval(`${list} [role="tab"]`, (nodes) => nodes.map((node) => node.textContent.trim()));
  assert.deepEqual(tabs, labels);
}

async function expectActiveTab(page, id) {
  await page.waitForSelector(`${testId(id)}[aria-selected="true"]`, { visible: true });
}

async function expectSearchRemoved(page) {
  const search = `#main-content input${testId("input-search")}`;
  await page.waitForSelector(search, { visible: true });
  await page.type(search, "fixture");
  const chip = `button${testId("chip-search")}[aria-label^="Remove "]`;
  await page.waitForSelector(chip, { visible: true });
  await page.focus(chip);
  await page.keyboard.press("Enter");
  await page.waitForSelector(chip, { hidden: true });
  assert.equal(await page.$eval(search, (node) => node.value), "");
}

const scenarios = [
  {
    id: "erp-parties",
    shell: "erp",
    route: "/parties?tab=customers",
    heading: "Parties",
    async verify(page) {
      await expectTabs(page, "Parties sections", ["Suppliers", "Customers", "Profit Check"]);
      await expectText(page, '[aria-label="Parties sections"] [role="tab"][aria-selected="true"]', "Customers");
      await expectText(page, testId("button-create-customer"), "Add Customer");
    },
  },
  {
    id: "erp-daybook",
    shell: "erp",
    route: "/daybook",
    heading: "Daybook",
    async verify(page) {
      const condensed = testId("button-view-condensed");
      await page.waitForSelector(condensed, { visible: true });
      await page.focus(condensed);
      await page.keyboard.press("Space");
      await page.waitForSelector(`${condensed}[aria-pressed="true"]`, { visible: true });
      await page.waitForSelector(`${testId("button-view-detailed")}[aria-pressed="false"]`, { visible: true });
      await expectSearchRemoved(page);
      await page.click(testId("button-daybook-export"));
      await expectText(page, testId("export-option-daybook-summary"), "Summary");
      await expectText(page, testId("export-option-daybook-detail"), "Detailed");
      await page.keyboard.press("Escape");
      await page.waitForSelector(testId("export-option-daybook-summary"), { hidden: true });
    },
  },
  {
    id: "erp-nested-tracking",
    shell: "erp",
    route: "/tracking?section=git-tracking&tab=trucks",
    heading: "Tracking",
    async verify(page) {
      await expectActiveTab(page, "tab-tracking-git");
      await expectActiveTab(page, "tab-git-trucks");
      await page.focus(testId("tab-git-trucks"));
      await page.keyboard.press("ArrowLeft");
      await expectActiveTab(page, "tab-git-detail");
      const params = new URL(page.url()).searchParams;
      assert.equal(params.get("section"), "git-tracking");
      assert.equal(params.get("tab"), "detail");
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectActiveTab(page, "tab-tracking-git");
      await expectActiveTab(page, "tab-git-detail");
    },
  },
  {
    id: "factory-parties-retry",
    shell: "factory",
    route: "/factory/parties?section=customers",
    heading: "Parties",
    async verify(page, fixture) {
      await expectTabs(page, "Factory parties sections", ["Suppliers", "Customers"]);
      await expectActiveTab(page, "tab-parties-customers");
      const retry = '#main-content [role="alert"] button:enabled';
      await expectText(page, '#main-content [role="alert"] h3', "Customers could not be loaded");
      await expectText(page, retry, "Retry");
      assert.equal(new URL(page.url()).searchParams.get("section"), "customers");
      assert.equal(await page.$(testId("factory-customers-directory")), null);
      fixture.allowCustomerRead = true;
      await page.click(retry);
      await page.waitForSelector(testId("factory-customers-directory"), { visible: true });
      await expectText(page, testId("button-add-customer"), "Add Customer");
      assert.match(
        await page.$eval(testId("factory-customers-directory"), (node) => node.innerText),
        /0 total customers/
      );
    },
  },
  {
    id: "factory-parties-restricted",
    shell: "factory",
    route: "/factory/parties?section=customers",
    restricted: true,
    async verify(page, fixture) {
      await page.waitForSelector(testId("restricted-tabs-state"), { visible: true });
      assert.equal(await page.$('[aria-label="Factory parties sections"]'), null);
      assert.equal(fixture.customerReads, 0);
    },
  },
  {
    // POS shares the ERP blue design: the POS shell must resolve the same brand tokens as ERP.
    id: "pos-orders-erp-theme",
    shell: "pos",
    role: "POS",
    companyType: "erp",
    route: "/pos-transfer-orders",
    async verify(page) {
      await page.waitForSelector("[data-pos-transfer-orders]", { visible: true });
      const tokens = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        return {
          dark: document.documentElement.classList.contains("dark"),
          hue: root.getPropertyValue("--erp-hue").trim(),
          primary: root.getPropertyValue("--primary").trim(),
          modulePos: root.getPropertyValue("--module-pos").trim(),
        };
      });
      assert.equal(tokens.hue, "217");
      assert.equal(tokens.primary, tokens.dark ? "217 80% 49%" : "217 78% 45%");
      assert.equal(tokens.modulePos, tokens.dark ? "217 88% 70%" : "217 78% 45%");
    },
  },
  {
    id: "factory-master-bales",
    shell: "factory",
    route: "/factory/bales-hub?tab=master-bales",
    heading: "Bales",
    async verify(page) {
      await expectActiveTab(page, "tab-master-bales");
      const list = testId("factory-master-bales");
      const next = `${list} button[aria-label="Next page"]:enabled`;
      await page.waitForSelector(next, { visible: true });
      await page.click(next);
      await page.waitForSelector(`${list} button[aria-label="Previous page"]:enabled`, { visible: true });
      const matched = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          response.ok() &&
          url.pathname === "/api/factory/master-bales" &&
          url.searchParams.get("expectedCompanyId") === "1" &&
          url.searchParams.get("page") === "1" &&
          url.searchParams.get("search") === "fixture"
        );
      });
      const search = `${list} input[aria-label="Search"]`;
      const clear = `${list} button[aria-label="Clear search"]`;
      await Promise.all([matched, page.type(search, "fixture")]);
      await page.waitForFunction(
        (list) => document.querySelector(list)?.innerText.includes("No master bales found."),
        {},
        list
      );
      await page.waitForSelector(clear, { visible: true });
      const geometry = await page.$eval(
        search,
        (input, clearSelector) => {
          const field = input.getBoundingClientRect();
          const wrapper = input.parentElement.getBoundingClientRect();
          const magnifier = input.parentElement.querySelector(":scope > svg").getBoundingClientRect();
          const button = document.querySelector(clearSelector).getBoundingClientRect();
          return {
            extraHeight: wrapper.height - field.height,
            verticalOffset: Math.abs((button.top + button.bottom - field.top - field.bottom) / 2),
            iconGap: button.left - magnifier.right,
            trailingInset: field.right - button.right,
          };
        },
        clear
      );
      assert.ok(geometry.extraHeight <= 1, `Clear search adds ${geometry.extraHeight}px to its input row`);
      assert.ok(geometry.verticalOffset <= 1, `Clear search is vertically offset by ${geometry.verticalOffset}px`);
      assert.ok(
        geometry.iconGap > 0 && geometry.trailingInset >= -1 && geometry.trailingInset <= 12,
        `Clear search overlaps the search icon or leaves the input's trailing edge: ${JSON.stringify(geometry)}`
      );
      await page.focus(clear);
      await page.keyboard.press("Enter");
      await page.waitForSelector(clear, { hidden: true });
      assert.deepEqual(await page.$eval(search, (input) => [input.value, document.activeElement === input]), [
        "",
        true,
      ]);
    },
  },
];

function apiFixture(url, request, scenario, fixture) {
  const role = scenario.role ?? (scenario.restricted ? "Normal User" : "Admin");
  const companyType = scenario.companyType ?? scenario.shell;
  const companyName = `${companyType.toUpperCase()} UI Fixture`;
  if (request.method() !== "GET") {
    return { status: 405, data: { message: "Fixture accepts read requests only" } };
  }
  switch (url.pathname) {
    case "/api/auth/me":
      return { data: { id: 1, username: "ui-fixture", role, currentRole: role, currentCompanyId: 1, active: true } };
    case "/api/user/companies":
      return { data: [{ companyId: 1, companyName, companyType, role }] };
    case "/api/auth/session-company":
      return { data: { companyId: 1 } };
    case "/api/my-erp-pages":
      return { data: { fullAccess: true, pageKeys: [] } };
    case "/api/git/containers":
      return { data: { containers: [] } };
    case "/api/factory/my-access":
      return {
        data: {
          companyId: 1,
          companyName,
          hasFactoryAccess: true,
          hasErpAccess: !scenario.restricted,
          fullAccess: !scenario.restricted,
          pageKeys: ["factory/parties"],
          hiddenCostFields: scenario.restricted ? ["hide_tab_parties_customers", "hide_tab_parties_suppliers"] : [],
        },
      };
    case "/api/factory/customers":
      fixture.customerReads += 1;
      return fixture.allowCustomerRead ? { data: [] } : { status: 503, data: { message: "Fixture read failed" } };
    case "/api/factory/master-bales/options":
      return { data: { canManage: false, products: [], locations: [] } };
    case "/api/factory/master-bales": {
      const page = Number(url.searchParams.get("page"));
      const filtered = url.searchParams.has("search");
      const bale = {
        id: page,
        referenceNumber: `MB-${page}`,
        productName: "Cotton",
        locationName: "Fixture location",
        businessDate: "2026-07-01",
        originalWeightKg: "50.500",
        allocatedWeightKg: "0.000",
        remainingWeightKg: "50.500",
        sackCount: 0,
      };
      return { data: { page, rows: filtered ? [] : [bale], hasMore: page === 1 && !filtered } };
    }
    case "/api/factory/settings":
    case "/api/company-settings":
      return { data: { timezone: "UTC" } };
    default:
      return { data: [] };
  }
}

async function runScenario(browser, baseUrl, scenario, viewport, theme) {
  const key = `${scenario.id}-${viewport.width}-${theme}`;
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const fixture = { allowCustomerRead: false, customerReads: 0 };
  const errors = [];
  const screenshot = `${key}.png`;
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewport(viewport);
  await page.setBypassServiceWorker(true);
  await page.evaluateOnNewDocument((theme) => {
    localStorage.setItem("theme", theme);
    localStorage.setItem("selectedCompanyId", "1");
  }, theme);
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== baseUrl) {
      void request.abort().catch(() => undefined);
    } else if (url.pathname.startsWith("/api/")) {
      const { status = 200, data } = apiFixture(url, request, scenario, fixture);
      void request
        .respond({ status, contentType: "application/json", body: JSON.stringify(data) })
        .catch(() => undefined);
    } else {
      void request.continue().catch(() => undefined);
    }
  });

  try {
    const response = await page.goto(baseUrl + scenario.route, { waitUntil: "domcontentloaded" });
    assert.ok(response?.ok(), `Could not open ${scenario.route}`);
    await page.waitForSelector(`html.${theme}[data-app-shell="${scenario.shell}"] #main-content`, { visible: true });
    if (scenario.heading) await expectText(page, `#main-content h1${testId("text-page-title")}`, scenario.heading);
    await scenario.verify(page, fixture);
    const headings = await page.$$eval("#main-content h1", (nodes) =>
      nodes.filter((node) => node.getClientRects().length).map((node) => node.textContent.trim())
    );
    if (scenario.heading) assert.deepEqual(headings, [scenario.heading]);
    assert.equal(new URL(page.url()).pathname, new URL(scenario.route, baseUrl).pathname);
    const { width, overflow } = await page.evaluate(() => ({
      width: innerWidth,
      overflow: document.documentElement.scrollWidth - innerWidth,
    }));
    assert.equal(width, viewport.width);
    assert.ok(overflow <= 1, `${overflow}px root horizontal overflow`);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: path.join(output, screenshot) });
    return { key, passed: true, screenshot };
  } catch (error) {
    const captured = await page.screenshot({ path: path.join(output, screenshot) }).then(
      () => screenshot,
      () => null
    );
    return { key, passed: false, error: error.message, pageErrors: errors, screenshot: captured };
  } finally {
    await context.close();
  }
}

await access("dist/public/index.html");
await mkdir(output, { recursive: true });
const server = await preview({
  configFile: false,
  build: { outDir: "dist/public" },
  preview: { host: "127.0.0.1", port: 0 },
});
try {
  const baseUrl = `http://127.0.0.1:${server.httpServer.address().port}`;
  const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    const results = [];
    for (const viewport of viewports) {
      for (const theme of ["light", "dark"]) {
        for (const scenario of scenarios) {
          const result = await runScenario(browser, baseUrl, scenario, viewport, theme);
          results.push(result);
          printLine(JSON.stringify(result));
        }
      }
    }
    await writeFile(path.join(output, "report.json"), JSON.stringify(results, null, 2) + "\n");
    const passed = results.filter((result) => result.passed).length;
    assert.equal(passed, results.length, `Chromium UX matrix passed ${passed} of ${results.length} cases`);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
