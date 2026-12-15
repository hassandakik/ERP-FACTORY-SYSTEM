/** Real Chromium desktop/portrait/landscape coverage for stock filtering.
 * Run after npm run build. All API responses are synthetic, read-only and
 * served inside a disposable browser context. External requests are blocked. */
import assert from "node:assert/strict";
import puppeteer from "puppeteer";
import { preview } from "vite";
import { printLine } from "./cliOutput.mjs";

const inventory = [
  {
    inventoryId: 1,
    stockItemId: 11,
    stockItemName: "Cotton",
    stockItemCode: "C",
    quantity: "7",
    averageRate: "11",
    totalValue: "77",
    stockGroupId: 3,
    stockGroupName: "Bales",
  },
  {
    inventoryId: 2,
    stockItemId: 12,
    stockItemName: "Denim",
    stockItemCode: "D",
    quantity: "3",
    averageRate: "42",
    totalValue: "126",
    stockGroupId: 4,
    stockGroupName: "Fabric",
  },
];
const sizes = [
  { width: 1440, height: 900 },
  { width: 390, height: 844, isMobile: true, hasTouch: true },
  { width: 852, height: 393, isMobile: true, hasTouch: true },
];
const sel = (id) => '[data-testid="' + id + '"]';
const visible = async (page, id) =>
  page.waitForFunction(
    (selector) =>
      Array.from(document.querySelectorAll(selector)).some(
        (el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden"
      ),
    {},
    sel(id)
  );
async function clickVisible(page, id) {
  await visible(page, id);
  const handles = await page.$$(sel(id));
  for (const handle of handles) {
    if (await handle.isVisible()) {
      await handle.click();
      return;
    }
  }
  throw new Error("No visible " + id);
}
async function clickText(page, selector, text) {
  await page.waitForFunction(
    (selector, text) =>
      Array.from(document.querySelectorAll(selector)).some(
        (el) => el.getClientRects().length && el.textContent.trim() === text
      ),
    {},
    selector,
    text
  );
  const handles = await page.$$(selector);
  for (const el of handles) {
    if (await el.evaluate((e, text) => e.getClientRects().length > 0 && e.textContent.trim() === text, text)) {
      await el.click();
      return;
    }
  }
  throw new Error("Could not click " + text);
}
async function selectOnly(page, id, label, option) {
  await clickVisible(page, id);
  const dialog = '[role="dialog"][aria-label="' + label + ' column filter"]';
  await page.waitForSelector(dialog, { visible: true });
  await clickText(page, dialog + " button", "Deselect all");
  await page.waitForFunction(
    (d, o) =>
      Array.from(document.querySelectorAll(d + ' input[type="checkbox"]')).some(
        (el) => el.getAttribute("aria-label") === o || el.closest("label")?.textContent.trim() === o
      ),
    {},
    dialog,
    option
  );
  const boxes = await page.$$(dialog + ' input[type="checkbox"]');
  let found = false;
  for (const box of boxes) {
    if (
      await box.evaluate(
        (el, opt) => el.getAttribute("aria-label") === opt || el.closest("label")?.textContent.trim() === opt,
        option
      )
    ) {
      await box.click();
      found = true;
      break;
    }
  }
  assert.ok(found);
  await clickText(page, dialog + " button", "Apply");
  await page.waitForSelector(dialog, { hidden: true });
}
const factoryReport = {
  products: [
    {
      id: 7,
      name: "Shirts",
      code: "SH-1",
      categoryId: 1,
      categoryName: "Tops",
      bales: 8,
      kg: 360.5,
      soldBales: 0,
      soldKg: 0,
      salesValue: 0,
      locations: [
        { id: 11, name: "Main", bales: 6, kg: 270.5 },
        { id: null, name: "Unassigned", bales: 2, kg: 90 },
      ],
    },
  ],
  sales: [],
  locations: [{ id: 11, name: "Main" }],
  customers: [],
  categories: [{ id: 1, name: "Tops" }],
  containers: [],
};
function api(url, method, restricted, factory = false) {
  if (method !== "GET") return { status: 405, data: { message: "Read-only fixture" } };
  const role = restricted ? "Normal User" : "Admin";
  switch (url.pathname) {
    case "/api/auth/me":
      return { data: { id: 1, username: "fixture", role, currentRole: role, currentCompanyId: 1, active: true } };
    case "/api/user/companies":
      return {
        data: [{ companyId: 1, companyName: "Filter Fixture", companyType: factory ? "factory" : "erp", role }],
      };
    case "/api/auth/session-company":
      return { data: { companyId: 1 } };
    case "/api/my-erp-pages":
      return {
        data: {
          fullAccess: !restricted,
          pageKeys: ["stock_otw", "stock_items"],
          hiddenErpCostFields: restricted ? ["stock_rates"] : [],
        },
      };
    case "/api/company-settings":
    case "/api/factory/settings":
      return { data: { timezone: "UTC" } };
    case "/api/factory/my-access":
      return {
        data: {
          companyId: 1,
          companyName: "Filter Fixture",
          hasFactoryAccess: true,
          hasErpAccess: true,
          fullAccess: true,
          pageKeys: ["factory/stock-query"],
          hiddenCostFields: [],
        },
      };
    case "/api/factory/stock-query-report":
      return { data: factoryReport };
    case "/api/git/containers":
      return { data: { containers: [] } };
    case "/api/containers":
      return { data: [] };
    case "/api/containers/otw-items":
      return { data: { c: [], i: [] } };
    case "/api/inventory": {
      const page = Number(url.searchParams.get("page") || 1),
        pageSize = Number(url.searchParams.get("pageSize") || 100);
      return {
        data: {
          data: inventory.slice((page - 1) * pageSize, page * pageSize),
          total: inventory.length,
          page,
          pageSize,
          totalPages: 1,
        },
      };
    }
    default:
      return { data: [] };
  }
}
const server = await preview({
  configFile: false,
  build: { outDir: "dist/public" },
  preview: { host: "127.0.0.1", port: 0 },
});
try {
  const base = "http://127.0.0.1:" + server.httpServer.address().port;
  const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    let passed = 0;
    const cases = [
      ...sizes.flatMap((viewport) => [false, true].map((restricted) => ({ viewport, restricted, factory: false }))),
      ...sizes.map((viewport) => ({ viewport, restricted: false, factory: true })),
    ];
    for (const { viewport, restricted, factory } of cases) {
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      try {
        page.setDefaultTimeout(12000);
        await page.setViewport(viewport);
        await page.setBypassServiceWorker(true);
        await page.evaluateOnNewDocument(() => {
          localStorage.setItem("theme", "light");
          localStorage.setItem("selectedCompanyId", "1");
        });
        await page.setRequestInterception(true);
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("request", (request) => {
          const url = new URL(request.url());
          if (url.origin !== base) void request.abort().catch(() => undefined);
          else if (url.pathname.startsWith("/api/")) {
            const response = api(url, request.method(), restricted, factory);
            void request
              .respond({
                status: response.status ?? 200,
                contentType: "application/json",
                body: JSON.stringify(response.data),
              })
              .catch(() => undefined);
          } else void request.continue().catch(() => undefined);
        });
        if (factory) {
          await page.goto(base + "/factory/stock-query", { waitUntil: "domcontentloaded" });
          await clickVisible(page, "row-stock-item-7");
          const item = sel("factory-stock-selected-item");
          const surface = viewport.isMobile ? "mobile" : "desktop";
          for (const [field, label, value] of [
            ["location", "Location", "Main"],
            ["bales", "Bales", "6"],
            ["kg", "KG", "270.5"],
          ]) {
            await selectOnly(page, "excel-column-" + surface + "-" + field, label, value);
            await page.waitForFunction(
              (item) =>
                !document.querySelector(item)?.textContent.includes("Unassigned") &&
                document.querySelector(item)?.textContent.includes("Main"),
              {},
              item
            );
            await clickText(page, item + " button", "Clear all column filters");
            await page.waitForFunction(
              (item) => document.querySelector(item)?.textContent.includes("Unassigned"),
              {},
              item
            );
          }
          assert.deepEqual(errors, []);
          passed++;
          printLine("PASS shared ExcelDataTable pilot " + viewport.width + "x" + viewport.height);
          continue;
        }
        await page.goto(base + "/stock-otw", { waitUntil: "domcontentloaded" });
        await clickVisible(page, "button-toggle-combined");
        await visible(page, "row-group-3");
        await clickVisible(page, "button-view-all");
        await visible(page, "combined-items-desktop-name");
        if (!restricted) await visible(page, "combined-items-desktop-rate");
        else assert.equal(await page.$(sel("combined-items-desktop-rate")), null);
        await selectOnly(page, "combined-items-desktop-name", "Item Name", "Denim");
        assert.equal((await page.$$(sel("row-combined-11"))).length, 0);
        await visible(page, "row-combined-12");
        assert.equal(await page.$eval(sel("stat-total"), (el) => el.textContent.trim()), "10");
        if (restricted) assert.equal(await page.$(sel("combined-items-desktop-value")), null);
        assert.deepEqual(errors, []);
        passed++;
        printLine("PASS Combined Inventory " + viewport.width + "x" + viewport.height + " restricted=" + restricted);
      } finally {
        await context.close();
      }
    }
    assert.equal(passed, 9);
    printLine("CHROMIUM " + passed + "/9 passed");
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
