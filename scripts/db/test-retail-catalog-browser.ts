// Run only against the disposable retail_order_test database seeded by test-retail-orders.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import express from "express";
import puppeteer, { type Page } from "puppeteer";

const database = new URL(process.env.DATABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(database.hostname) && database.pathname === "/retail_order_test");
process.env.NODE_ENV = "test";
const catalogSecret = "retail-browser-disposable-test-secret";
process.env.SESSION_SECRET = catalogSecret;
process.env.RETAIL_ONLINE_ORDERING_ENABLED = "true";
process.env.RETAIL_ONLINE_ORDER_COMPANIES = "801";
process.env.RETAIL_ONLINE_OTP_ENABLED = "true";
process.env.RETAIL_ONLINE_OTP_SECRET = "disposable-secret-".repeat(3);
process.env.RETAIL_ONLINE_OTP_INSTANCE_ID = "1234567890";

const { pool } = await import("../../server/db");
const { registerSharedRetailCatalog } = await import("../../server/routes/sharedRetailCatalog");
const { createCatalogLink } = await import("../../server/services/retail/catalogLink");

async function openCart(page: Page) {
  await page.waitForSelector(".add-cart");
  await page.click('.add-cart[data-cart-variant="1"]');
  await page.click('.add-cart[data-cart-variant="2"]');
  await page.click("#cart-open");
  await page.waitForSelector("#checkout:not([hidden])");
  assert.equal(await page.$eval("#cart-total", (el) => el.textContent), "2 pieces");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await page.$eval("#cart-dialog", (el) => el.scrollWidth <= el.clientWidth + 1), true);
}

async function fillCustomer(page: Page, phone: string) {
  await page.type('input[name="name"]', "Synthetic Buyer");
  await page.type('input[name="phone"]', phone);
  await page.type('input[name="area"]', "Test Area");
}

test("real Chromium catalog checkout on desktop and mobile with the migrated database", async (t) => {
  const app = express();
  app.use(express.json());
  const codes = new Map<string,string>();
  registerSharedRetailCatalog(app, async (phone, code) => { codes.set(phone, code); return true; });
  app.use("/catalog", express.static("client/public/catalog"));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    await pool.end();
  });
  const port = (server.address() as AddressInfo).port;
  const base = "http://127.0.0.1:" + port + "/catalog/#";
  const link = base + createCatalogLink(801, catalogSecret);
  const browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(link);
  await openCart(page);
  await fillCustomer(page, "+96170876543");
  await page.click("#send-code");
  await page.waitForFunction(() => document.getElementById("phone-verification-status")?.textContent?.includes("Check WhatsApp"));
  await page.type('input[name="otp"]', codes.get("+96170876543")!);
  // Lose the first response after a successful POST. The reservation must
  // exist exactly once and the retry must return the same reference.
  await page.evaluate(() => {
    const realFetch = window.fetch.bind(window);
    let lost = false;
    window.fetch = async (input, init) => {
      const response = await realFetch(input, init);
      if (!lost && init?.method === "POST") {
        lost = true;
        throw new Error("Synthetic lost response");
      }
      return response;
    };
  });
  await page.click("#place-order");
  await page.waitForFunction(() => document.getElementById("place-order")?.textContent === "Retry order");
  await page.click("#place-order");
  await page.waitForSelector("#receipt:not([hidden])");
  assert.match(await page.$eval("#receipt", (el) => el.textContent ?? ""), /Awaiting store approval/);
  const rows = await pool.query(
    "SELECT id, expires_at-created_at=interval '24 hours' AS exact FROM retail_online_orders WHERE phone=$1",
    ["+96170876543"]
  );
  assert.equal(rows.rowCount, 1);
  assert.equal(rows.rows[0].exact, true);
  await page.waitForFunction(() => !document.querySelector('.add-cart[data-cart-variant="2"]'));
  await pool.query(
    "UPDATE retail_online_orders SET created_at=now()-interval '25 hours', expires_at=now()-interval '1 hour' WHERE id=$1",
    [rows.rows[0].id]
  );

  await page.setViewport({ width: 360, height: 800, isMobile: true, hasTouch: true });
  await page.reload();
  await openCart(page);
  await fillCustomer(page, "+96170876544");
  await page.select('select[name="fulfillment"]', "delivery");
  assert.equal(await page.$eval('textarea[name="address"]', (el) => (el as HTMLTextAreaElement).required), true);
  await page.type('textarea[name="address"]', "Synthetic address");
  await page.click("#send-code");
  await page.waitForFunction(() => document.getElementById("phone-verification-status")?.textContent?.includes("Check WhatsApp"));
  await page.type('input[name="otp"]', codes.get("+96170876544")!);
  await page.click("#place-order");
  await page.waitForSelector("#receipt:not([hidden])");
  const delivery = await pool.query("SELECT fulfillment,address FROM retail_online_orders WHERE phone=$1", [
    "+96170876544",
  ]);
  assert.deepEqual(delivery.rows, [{ fulfillment: "delivery", address: "Synthetic address" }]);

  await page.goto(base + createCatalogLink(802, catalogSecret));
  await page.waitForSelector("article");
  assert.equal(await page.$eval("#cart-open", (el) => (el as HTMLElement).hidden), true);
  assert.equal(await page.$$(".add-cart").then((buttons) => buttons.length), 0);
  await page.goto(base + "invalid");
  await page.waitForFunction(() => document.getElementById("status")?.textContent?.includes("Invalid or expired link"));
  assert.equal(await page.$$(".add-cart").then((buttons) => buttons.length), 0);
});
