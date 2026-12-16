#!/usr/bin/env node
/**
 * Business journeys: whole cycles a company runs, end to end.
 *
 * The Phase 7 browser suite checks single operations. These journeys chain
 * them the way an accountant does, through a real browser session against the
 * running server, and check what each step left behind in three places: the
 * API's own reports, the screens, and the database.
 *
 *   1. Closing the books: an expense is posted last month, the month is closed
 *      against retained earnings, a back-dated entry is refused, the period is
 *      reopened with a reason and the same entry is accepted.
 *   2. Order to cash: a customer buys on credit, stock goes down, the customer
 *      owes the invoice, a receipt settles it, and repeating either request
 *      (a double click, a retried network call) changes nothing.
 *   3. Moving stock: five units go from the main location to the store, the
 *      store receives them at the same cost, a repeat moves nothing more, and
 *      moving more than is on hand is refused.
 *   4. Purchase order to receipt: a supplier's purchase order arrives on a
 *      container, the company owes the supplier but has nothing in stock yet;
 *      offloading the container receives the goods at the purchase cost, once however often it is sent.
 *   5. Permission denied: a View Only user signs in and can read, but every
 *      change they try is refused and nothing is written.
 *   6. A return at the till: the Retail POS sells two shirts for cash, the
 *      customer brings one back, the refund and the shirt going back on the
 *      shelf happen once however often the return is sent, and returning more
 *      than was sold is refused.
 *   7. The books still balance: after every journey, in both companies, the
 *      trial balance is balanced, every live voucher balances on its own and
 *      no stock is negative.
 *
 * Run by .github/workflows/e2e.yml after prepare.mjs.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import pg from "pg";
import puppeteer from "puppeteer";
import { printLine, printError } from "../cliOutput.mjs";

const baseUrl = `http://127.0.0.1:${process.env.PORT || 5000}`;
const username = process.env.ERP_JOURNEYS_USERNAME || "";
const password = process.env.ERP_JOURNEYS_PASSWORD || "";
const timeoutMs = Number(process.env.ERP_E2E_TIMEOUT_MS || 45_000);
const outputDir = path.resolve("artifacts/business-journeys");
const fixture = JSON.parse(await fs.readFile(path.join(outputDir, "fixture.json"), "utf8"));
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const report = { baseUrl, startedAt: new Date().toISOString(), fixture, steps: [], failures: [] };

// ── Dates ──────────────────────────────────────────────────────────────────
const today = new Date();
const isoDate = (date) => date.toISOString().slice(0, 10);
const lastMonthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
const lastMonthEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
const lastMonthMid = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 15));

// ── Browser and assertion helpers ──────────────────────────────────────────
async function request(page, method, url, body) {
  return page.evaluate(
    async ({ m, u, b }) => {
      const response = await fetch(u, {
        method: m,
        credentials: "include",
        cache: "no-store",
        headers: b === undefined ? undefined : { "content-type": "application/json" },
        body: b === undefined ? undefined : JSON.stringify(b),
      });
      const text = await response.text();
      let parsed = text;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        // keep the raw body for the report
      }
      return { status: response.status, body: parsed };
    },
    { m: method, u: url, b: body }
  );
}

function check(condition, message, detail) {
  if (!condition) throw new Error(`${message}${detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
}

function ok(result, label) {
  check(result.status >= 200 && result.status < 300, `${label} returned ${result.status}`, result.body);
  return result.body;
}

async function one(text, values = []) {
  const { rows } = await pool.query(text, values);
  check(rows.length === 1, `expected one row for ${text}`, rows);
  return rows[0];
}

const money = (value) => Math.round(Number(value) * 100) / 100;

async function settle(page) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function login(page, as = { username, password }) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  await page.waitForSelector('[data-testid="input-username"]', { visible: true, timeout: timeoutMs });
  await page.type('[data-testid="input-username"]', as.username);
  await page.type('[data-testid="input-password"]', as.password);
  await page.click('[data-testid="button-login"]');
  await page.waitForFunction(() => window.location.pathname !== "/login", { timeout: timeoutMs });
  await settle(page);
  // First sign-in asks for a language; pick English if it does.
  if (await page.$('[data-testid="language-onboarding-dialog"]')) {
    await page.click('[data-testid="language-onboarding-en"]');
    await page.waitForSelector('[data-testid="language-onboarding-continue"]', { visible: true, timeout: timeoutMs });
    await page.click('[data-testid="language-onboarding-continue"]');
    await settle(page);
  }
}

async function selectCompany(page, companyId = fixture.companyId) {
  const result = await request(page, "POST", "/api/auth/set-company", { companyId });
  ok(result, "company switch");
  await page.evaluate((id) => window.localStorage.setItem("selectedCompanyId", String(id)), companyId);
  // This legacy test helper changes the session directly instead of using
  // CompanyContext. Reload the app before posting business writes so its
  // verified company-revision fence matches the newly committed server token.
  // Normal users switch through CompanySelector and do not require a reload.
  await page.goto(`${baseUrl}/inventory?tab=by-location`, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  await page.waitForFunction(() => Boolean(document.getElementById("main-content")), { timeout: timeoutMs });
  await settle(page);
}

/** Opens a screen and checks the application shell rendered it, not a login page or a crash overlay. */
async function openScreen(page, route, expectedText) {
  const response = await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  check(response && response.status() < 400, `${route} returned HTTP ${response?.status()}`);
  await page.waitForFunction(() => Boolean(document.getElementById("main-content")), { timeout: timeoutMs });
  if (expectedText) {
    await page.waitForFunction((text) => document.body.innerText.includes(text), { timeout: timeoutMs }, expectedText);
  }
  await settle(page);
  const state = await page.evaluate(() => ({
    path: window.location.pathname,
    recovery: Boolean(document.getElementById("stale-asset-recovery")),
  }));
  check(!state.recovery && !state.path.startsWith("/login"), `${route} did not render`, state);
}

async function step(page, name, fn) {
  const startedAt = new Date().toISOString();
  try {
    const evidence = await fn();
    report.steps.push({ name, status: "passed", startedAt, evidence });
    printLine(`PASS ${name}`);
  } catch (error) {
    const message = error instanceof Error ? error.stack || error.message : String(error);
    const screenshot = path.join(outputDir, `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`);
    await page.screenshot({ path: screenshot, fullPage: true }).catch(() => undefined);
    report.steps.push({ name, status: "failed", startedAt, error: message, screenshot });
    report.failures.push({ name, error: message });
    printError(`FAIL ${name}: ${message}`);
  }
}

const journal = (date, debitAccountId, creditAccountId, amount, notes) => ({
  voucherDate: date,
  notes,
  entries: [
    { type: "DR", accountType: "ledger", accountId: debitAccountId, amount: String(amount), narration: notes },
    { type: "CR", accountType: "ledger", accountId: creditAccountId, amount: String(amount), narration: notes },
  ],
});

async function voucherCount(companyId = fixture.companyId) {
  const row = await one(`SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL`, [
    companyId,
  ]);
  return row.n;
}

async function stockOnHand(locationId = fixture.locationId, stockItemId = fixture.stockItemId) {
  return (await stockRow(locationId, stockItemId)).quantity;
}

/** Quantity and average cost of one item at one location; nothing recorded reads as zero. */
async function stockRow(locationId, stockItemId) {
  const { rows } = await pool.query(
    `SELECT quantity, average_rate FROM inventory WHERE company_id = $1 AND location_id = $2 AND stock_item_id = $3`,
    [fixture.companyId, locationId, stockItemId]
  );
  check(rows.length <= 1, "more than one inventory row for one item at one location", rows);
  return { quantity: Number(rows[0]?.quantity ?? 0), averageRate: money(rows[0]?.average_rate ?? 0) };
}

async function retailStock() {
  const row = await one(
    `SELECT quantity FROM retail_variant_inventory WHERE company_id = $1 AND location_id = $2 AND variant_id = $3`,
    [fixture.retailCompanyId, fixture.retailLocationId, fixture.retailVariantId]
  );
  return Number(row.quantity);
}

/** How many customers and suppliers the journeys company has. */
async function partyCounts() {
  return one(
    `SELECT (SELECT count(*)::int FROM customers WHERE company_id = $1) AS customers,
            (SELECT count(*)::int FROM suppliers WHERE company_id = $1) AS suppliers`,
    [fixture.companyId]
  );
}

/** The trial balance, every live voucher and every stock level of one company, checked as an accountant would. */
async function assertBooksBalance(page, companyId) {
  const trial = ok(await request(page, "GET", "/api/accounting/trial-balance"), "trial balance");
  check(trial.balanced === true, `the trial balance of company ${companyId} is not balanced`, trial);
  const unbalanced = await pool.query(
    `SELECT v.id, v.voucher_number, SUM(ve.debit_amount) AS debit, SUM(ve.credit_amount) AS credit
       FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id = v.id
      WHERE v.company_id = $1 AND v.deleted_at IS NULL AND NOT v.optional
      GROUP BY v.id, v.voucher_number
     HAVING round(SUM(ve.debit_amount), 2) <> round(SUM(ve.credit_amount), 2)`,
    [companyId]
  );
  check(unbalanced.rows.length === 0, `some vouchers of company ${companyId} do not balance`, unbalanced.rows);
  const negative = await pool.query(
    `SELECT stock_item_id AS item, location_id, quantity FROM inventory WHERE company_id = $1 AND quantity < 0
     UNION ALL
     SELECT variant_id, location_id, quantity FROM retail_variant_inventory WHERE company_id = $1 AND quantity < 0`,
    [companyId]
  );
  check(negative.rows.length === 0, `some stock of company ${companyId} is negative`, negative.rows);
}

// ── Journeys ───────────────────────────────────────────────────────────────
await fs.mkdir(outputDir, { recursive: true });
const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
  args: ["--no-sandbox", "--disable-setuid-sandbox"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const state = {};

try {
  await step(page, "sign in and open the journeys company", async () => {
    await login(page);
    await selectCompany(page);
    const me = ok(await request(page, "GET", "/api/auth/me"), "auth/me");
    return { username: me?.username };
  });

  // 1. Closing the books
  await step(page, "an expense posted last month shows in the trial balance", async () => {
    const posted = ok(
      await request(
        page,
        "POST",
        "/api/vouchers/journal",
        journal(isoDate(lastMonthMid), fixture.rentAccountId, fixture.cashAccountId, 300, "Journeys rent")
      ),
      "rent journal"
    );
    state.rentVoucherId = Number(posted?.voucher?.id ?? posted?.voucherId ?? posted?.id);
    check(Number.isInteger(state.rentVoucherId), "the journal response named no voucher", posted);
    const trial = ok(
      await request(page, "GET", `/api/accounting/trial-balance?asOf=${isoDate(lastMonthEnd)}`),
      "trial balance"
    );
    check(trial.balanced === true, "the trial balance is not balanced", trial);
    return { voucherId: state.rentVoucherId };
  });

  await step(page, "closing last month moves the expense into retained earnings", async () => {
    const closed = ok(
      await request(page, "POST", "/api/fiscal-period/close", {
        periodStartDate: isoDate(lastMonthStart),
        periodEndDate: isoDate(lastMonthEnd),
        retainedEarningsAccountId: fixture.retainedEarningsAccountId,
      }),
      "fiscal close"
    );
    check(money(closed.totalExpense) === 300 && money(closed.netIncome) === -300, "close totals are wrong", closed);
    const closure = await one(
      `SELECT id, status, closing_voucher_id FROM fiscal_period_closures WHERE company_id = $1 ORDER BY id DESC LIMIT 1`,
      [fixture.companyId]
    );
    state.closureId = Number(closure.id);
    state.closingVoucherId = Number(closure.closing_voucher_id);
    // After the closing entry, the expense account carries nothing at the period end.
    const rent = await one(
      `SELECT COALESCE(SUM(ve.debit_amount - ve.credit_amount), 0) AS balance
         FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
        WHERE ve.ledger_account_id = $1 AND v.deleted_at IS NULL AND NOT v.optional AND v.voucher_date <= $2`,
      [fixture.rentAccountId, isoDate(lastMonthEnd)]
    );
    check(money(rent.balance) === 0, "the expense account still has a balance after the close", rent);
    return { closureId: state.closureId, status: closure.status };
  });

  await step(page, "an entry dated inside the closed month is refused and nothing is written", async () => {
    const before = await voucherCount();
    const refused = await request(
      page,
      "POST",
      "/api/vouchers/journal",
      journal(isoDate(lastMonthMid), fixture.rentAccountId, fixture.cashAccountId, 25, "Journeys late rent")
    );
    check(
      refused.status >= 400 && refused.status < 500,
      `a back-dated journal returned ${refused.status}`,
      refused.body
    );
    check(
      JSON.stringify(refused.body).includes("closed"),
      "the refusal does not say the period is closed",
      refused.body
    );
    check((await voucherCount()) === before, "a refused journal still wrote a voucher");
    return { status: refused.status };
  });

  await step(page, "reopening needs a reason, then the back-dated entry is accepted", async () => {
    const noReason = await request(page, "POST", `/api/fiscal-period/${state.closureId}/reopen`, {});
    check(noReason.status === 400, `reopening without a reason returned ${noReason.status}`, noReason.body);
    ok(
      await request(page, "POST", `/api/fiscal-period/${state.closureId}/reopen`, {
        reason: "Late invoice from the landlord",
      }),
      "reopen"
    );
    ok(
      await request(
        page,
        "POST",
        "/api/vouchers/journal",
        journal(isoDate(lastMonthMid), fixture.rentAccountId, fixture.cashAccountId, 25, "Journeys late rent")
      ),
      "back-dated journal after reopening"
    );
    // Reopening removes the closure and soft-deletes its closing entry.
    const closed = await one(
      `SELECT count(*)::int AS n FROM fiscal_period_closures WHERE company_id = $1 AND status = 'CLOSED'`,
      [fixture.companyId]
    );
    check(closed.n === 0, "a closed period is still recorded after reopening", closed);
    const closing = await one(`SELECT deleted_at FROM vouchers WHERE id = $1`, [state.closingVoucherId]);
    check(closing.deleted_at !== null, "the closing entry is still live after reopening", closing);
    return { closedPeriods: closed.n };
  });

  // 2. Order to cash
  await step(page, "a new customer buys on credit and stock goes down", async () => {
    const customer = ok(
      await request(page, "POST", "/api/customers", { companyId: fixture.companyId, legalName: "Journeys Customer" }),
      "create customer"
    );
    state.customerId = Number(customer?.id);
    check(Number.isInteger(state.customerId), "the customer response named no id", customer);
    // A credit sale posts to the customer's receivable account, which creating the customer opened.
    const receivable = await one(`SELECT ledger_account_id FROM customers WHERE id = $1`, [state.customerId]);
    state.receivableAccountId = Number(receivable.ledger_account_id);
    check(state.receivableAccountId > 0, "the new customer has no receivable account", receivable);
    state.stockBefore = await stockOnHand();
    state.saleRequest = {
      locationId: fixture.locationId,
      isCreditSale: true,
      paymentAccountId: state.receivableAccountId,
      items: [{ stockItemId: fixture.stockItemId, quantity: 3, rate: 40 }],
      voucherDate: isoDate(today),
      clientSaleId: randomUUID(),
      notes: "Journeys credit sale",
    };
    const sale = ok(await request(page, "POST", "/api/pos/sales", state.saleRequest), "credit sale");
    state.saleVoucherId = Number(sale?.voucher?.id ?? sale?.voucherId ?? sale?.id);
    check((await stockOnHand()) === state.stockBefore - 3, "stock did not go down by 3");
    const balance = ok(await request(page, "GET", `/api/customers/${state.customerId}/balance`), "customer balance");
    check(money(balance.balance) === 120, "the customer does not owe 120", balance);
    // The customers screen lists them while they owe something.
    await openScreen(page, "/customers", "Journeys Customer");
    return { customerId: state.customerId, voucherId: state.saleVoucherId, owes: money(balance.balance) };
  });

  await step(page, "sending the same sale again does not sell twice", async () => {
    const vouchersBefore = await voucherCount();
    const repeat = ok(await request(page, "POST", "/api/pos/sales", state.saleRequest), "repeated credit sale");
    const repeatId = Number(repeat?.voucher?.id ?? repeat?.voucherId ?? repeat?.id);
    check(repeatId === state.saleVoucherId, "the repeat created a different voucher", {
      first: state.saleVoucherId,
      repeat: repeatId,
    });
    check((await voucherCount()) === vouchersBefore, "the repeat wrote another voucher");
    check((await stockOnHand()) === state.stockBefore - 3, "the repeat moved stock again");
    return { voucherId: repeatId };
  });

  await step(page, "a receipt settles the invoice, once, however often it is sent", async () => {
    const receipt = {
      voucherType: "Receipt",
      voucherDate: isoDate(today),
      paymentAccountType: "ledger",
      paymentAccountId: fixture.cashAccountId,
      entries: [{ accountType: "customer", accountId: state.customerId, amount: "120" }],
      notes: "Journeys receipt",
      currency: "USD",
      clientRequestId: randomUUID(),
    };
    const first = ok(await request(page, "POST", "/api/vouchers/payment-receipt", receipt), "receipt");
    const vouchersAfterFirst = await voucherCount();
    const second = await request(page, "POST", "/api/vouchers/payment-receipt", receipt);
    check(second.status < 300, `the repeated receipt returned ${second.status}`, second.body);
    check((await voucherCount()) === vouchersAfterFirst, "the repeated receipt wrote another voucher");
    const balance = ok(await request(page, "GET", `/api/customers/${state.customerId}/balance`), "customer balance");
    check(money(balance.balance) === 0, "the customer still owes after paying", balance);
    const statement = ok(
      await request(page, "GET", `/api/customers/${state.customerId}/statement`),
      "customer statement"
    );
    // Settled customers drop out of the default list; asking for zero balances brings them back.
    await openScreen(page, "/customers", "No customers found");
    await page.click('[data-testid="button-toggle-hide-zero"]');
    await page.waitForFunction(() => document.body.innerText.includes("Journeys Customer"), { timeout: timeoutMs });
    return {
      receipt: first?.voucher?.id ?? first?.id,
      statementRows: Array.isArray(statement) ? statement.length : undefined,
    };
  });

  // 3. Moving stock
  await step(page, "moving stock to the store takes it out of one place and puts it in the other", async () => {
    state.mainBeforeTransfer = await stockRow(fixture.locationId, fixture.stockItemId);
    const storeBefore = await stockOnHand(fixture.storeLocationId);
    check(storeBefore === 0, "the store already holds the item", storeBefore);
    const vouchersBefore = await voucherCount();
    state.transferRequest = {
      sourceLocationId: fixture.locationId,
      destinationLocationId: fixture.storeLocationId,
      voucherDate: isoDate(today),
      notes: "Journeys transfer to the store",
      allowNegativeInventory: false,
      clientRequestId: randomUUID(),
      items: [{ stockItemId: fixture.stockItemId, sourceLocationId: fixture.locationId, quantity: 5, rate: 0 }],
    };
    const created = ok(await request(page, "POST", "/api/stock-transfers", state.transferRequest), "stock transfer");
    state.transferVoucherId = Number(created?.transfer?.voucherId ?? created?.voucher?.id ?? created?.voucherId);
    check(state.transferVoucherId > 0, "the transfer response named no voucher", created);
    check((await voucherCount()) === vouchersBefore + 1, "the transfer did not record exactly one voucher");
    const main = await stockRow(fixture.locationId, fixture.stockItemId);
    const store = await stockRow(fixture.storeLocationId, fixture.stockItemId);
    check(main.quantity === state.mainBeforeTransfer.quantity - 5, "the main location did not lose 5", main);
    check(store.quantity === 5, "the store did not receive 5", store);
    // A blank rate takes the source's average cost, so the store carries the goods at what they cost.
    check(
      store.averageRate === state.mainBeforeTransfer.averageRate,
      "the store does not carry the goods at their cost",
      { main: state.mainBeforeTransfer, store }
    );
    await openScreen(page, "/stock-transfers", "Journeys Store");
    return { voucherId: state.transferVoucherId, main: main.quantity, store: store.quantity };
  });

  await step(page, "sending the same transfer again moves nothing more", async () => {
    const vouchersBefore = await voucherCount();
    const repeat = await request(page, "POST", "/api/stock-transfers", state.transferRequest);
    check(repeat.status < 300, `the repeated transfer returned ${repeat.status}`, repeat.body);
    check((await voucherCount()) === vouchersBefore, "the repeated transfer wrote another voucher");
    check(
      (await stockOnHand(fixture.locationId)) === state.mainBeforeTransfer.quantity - 5 &&
        (await stockOnHand(fixture.storeLocationId)) === 5,
      "the repeated transfer moved stock again"
    );
    return { status: repeat.status };
  });

  await step(page, "moving more than is on hand is refused and nothing moves", async () => {
    const vouchersBefore = await voucherCount();
    const mainBefore = await stockOnHand(fixture.locationId);
    const refused = await request(page, "POST", "/api/stock-transfers", {
      ...state.transferRequest,
      clientRequestId: randomUUID(),
      items: [{ stockItemId: fixture.stockItemId, sourceLocationId: fixture.locationId, quantity: 10_000, rate: 0 }],
    });
    check(
      refused.status >= 400 && refused.status < 500,
      `an oversized transfer returned ${refused.status}`,
      refused.body
    );
    check((await voucherCount()) === vouchersBefore, "a refused transfer still wrote a voucher");
    check(
      (await stockOnHand(fixture.locationId)) === mainBefore && (await stockOnHand(fixture.storeLocationId)) === 5,
      "a refused transfer still moved stock"
    );
    return { status: refused.status };
  });

  // 4. Purchase order to receipt
  await step(
    page,
    "a purchase order arrives on a container: the supplier is owed, nothing is in stock yet",
    async () => {
      const supplier = ok(
        await request(page, "POST", "/api/suppliers", { code: "BJ-SUP", legalName: "Journeys Supplier" }),
        "create supplier"
      );
      state.supplierId = Number(supplier?.id);
      check(state.supplierId > 0, "the supplier response named no id", supplier);
      const suffix = randomUUID().slice(0, 8).toUpperCase();
      state.containerNumber = `BJ-CN-${suffix}`;
      state.poNumber = `BJ-PO-${suffix}`;
      ok(
        await request(page, "POST", "/api/po-import/import", {
          fileHash: `journeys-${suffix}`,
          fileName: "journeys-po.xlsx",
          containerNumber: state.containerNumber,
          supplierId: state.supplierId,
          importDate: isoDate(today),
          freightPaidBy: "supplier",
          preview: [
            {
              containerNumber: state.containerNumber,
              itemsTotal: 140,
              chargesTotal: 0,
              grandTotal: 140,
              itemsCount: 1,
              charges: { freight: 0, surcharge: 0, fumigation: 0, documentCharges: 0, discount: 0, otherCharges: 0 },
              items: [
                {
                  poNumber: state.poNumber,
                  stockItemId: fixture.importedStockItemId,
                  barcode: "BJ-IMPORT",
                  itemName: "Journeys Imported Item",
                  quantity: 20,
                  rate: 7,
                  lineTotal: 140,
                  currency: "USD",
                },
              ],
            },
          ],
        }),
        "purchase order import"
      );
      const container = await one(`SELECT id, status FROM containers WHERE company_id = $1 AND container_number = $2`, [
        fixture.companyId,
        state.containerNumber,
      ]);
      state.containerId = Number(container.id);
      const po = await one(
        `SELECT id, items_total FROM purchase_orders WHERE company_id = $1 AND container_id = $2 AND po_number = $3`,
        [fixture.companyId, state.containerId, state.poNumber]
      );
      check(money(po.items_total) === 140, "the purchase order total is wrong", po);
      const owed = await one(
        `SELECT COALESCE(SUM(ve.credit_amount - ve.debit_amount), 0) AS owed
         FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
        WHERE v.company_id = $1 AND ve.supplier_id = $2 AND v.deleted_at IS NULL AND NOT v.optional`,
        [fixture.companyId, state.supplierId]
      );
      check(money(owed.owed) === 140, "the company does not owe the supplier 140", owed);
      check(
        (await stockOnHand(fixture.locationId, fixture.importedStockItemId)) === 0,
        "goods are in stock before arrival"
      );
      await openScreen(page, "/containers", state.containerNumber);
      return { containerId: state.containerId, purchaseOrderId: Number(po.id), owed: money(owed.owed) };
    }
  );

  await step(
    page,
    "offloading the container receives the goods at the purchase cost, once however often it is sent",
    async () => {
      const offload = {
        locationId: fixture.locationId,
        offloadDate: isoDate(today),
        duties: "0",
        officeCharges: "0",
        transferCharges: "0",
        transportFees: "0",
        additionalCharges: [],
      };
      ok(await request(page, "POST", `/api/containers/${state.containerId}/offload`, offload), "offload");
      const received = await stockRow(fixture.locationId, fixture.importedStockItemId);
      check(received.quantity === 20, "the offload did not receive 20", received);
      check(received.averageRate === 7, "the goods are not carried at the purchase cost of 7", received);
      const container = await one(`SELECT status FROM containers WHERE id = $1`, [state.containerId]);
      // Offloading again replaces the offload rather than adding one: still one
      // record, the same stock at the same cost, no extra entries in the books.
      const vouchersBefore = await voucherCount();
      const repeat = await request(page, "POST", `/api/containers/${state.containerId}/offload`, offload);
      check(repeat.status < 300, `offloading again returned ${repeat.status}`, repeat.body);
      const offloads = await one(`SELECT count(*)::int AS n FROM container_offloads WHERE container_id = $1`, [
        state.containerId,
      ]);
      check(offloads.n === 1, "offloading again left more than one offload record", offloads);
      check((await voucherCount()) === vouchersBefore, "offloading again wrote more vouchers");
      const after = await stockRow(fixture.locationId, fixture.importedStockItemId);
      check(after.quantity === 20 && after.averageRate === 7, "offloading again changed the stock received", after);
      return { status: container.status, received: received.quantity, repeat: repeat.status };
    }
  );

  // 5. Permission denied
  await step(page, "a View Only user can read, but every change is refused and nothing is written", async () => {
    const context = await browser.createBrowserContext();
    const viewer = await context.newPage();
    await viewer.setViewport({ width: 1440, height: 900 });
    try {
      await login(viewer, { username: `${username}_viewer`, password });
      await selectCompany(viewer);
      // Reading works.
      ok(await request(viewer, "GET", "/api/vouchers"), "viewer voucher list");
      ok(await request(viewer, "GET", "/api/customers"), "viewer customer list");
      await openScreen(viewer, "/vouchers");
      const before = {
        vouchers: await voucherCount(),
        ...(await partyCounts()),
        main: await stockOnHand(fixture.locationId),
        store: await stockOnHand(fixture.storeLocationId),
      };
      const attempts = {
        journal: await request(
          viewer,
          "POST",
          "/api/vouchers/journal",
          journal(isoDate(today), fixture.rentAccountId, fixture.cashAccountId, 10, "Viewer journal")
        ),
        customer: await request(viewer, "POST", "/api/customers", {
          companyId: fixture.companyId,
          legalName: "Viewer Customer",
        }),
        supplier: await request(viewer, "POST", "/api/suppliers", { code: "BJ-VIEW", legalName: "Viewer Supplier" }),
        transfer: await request(viewer, "POST", "/api/stock-transfers", {
          ...state.transferRequest,
          clientRequestId: randomUUID(),
        }),
      };
      const statuses = Object.fromEntries(Object.entries(attempts).map(([name, result]) => [name, result.status]));
      check(
        Object.values(statuses).every((status) => status === 403),
        "a View Only user was not refused every change",
        attempts
      );
      const after = {
        vouchers: await voucherCount(),
        ...(await partyCounts()),
        main: await stockOnHand(fixture.locationId),
        store: await stockOnHand(fixture.storeLocationId),
      };
      check(JSON.stringify(after) === JSON.stringify(before), "a refused change still wrote something", {
        before,
        after,
      });
      return { statuses };
    } finally {
      await context.close();
    }
  });

  // 6. A return at the till
  await step(page, "a Retail till sells two shirts for cash", async () => {
    await selectCompany(page, fixture.retailCompanyId);
    // Retail posts stock value to the books only after its opening balance is in.
    const plan = ok(
      await request(page, "GET", `/api/retail/financial/inventory-opening/preview?openingDate=${isoDate(today)}`),
      "retail opening preview"
    );
    ok(
      await request(page, "POST", "/api/retail/financial/inventory-opening/apply", {
        openingDate: isoDate(today),
        planHash: plan.planHash,
        confirm: true,
      }),
      "retail opening"
    );
    const shift = ok(
      await request(page, "POST", "/api/pos/shifts/open", { locationId: fixture.retailLocationId, openingCash: 0 }),
      "open shift"
    );
    state.shiftId = Number(shift?.id);
    const sale = ok(
      await request(page, "POST", "/api/pos/retail/sales", {
        locationId: fixture.retailLocationId,
        shiftId: state.shiftId,
        idempotencyKey: `journeys-sale-${randomUUID()}`,
        customerId: null,
        payments: [{ method: "cash", amount: 80, tenderedAmount: 80 }],
        items: [{ variantId: fixture.retailVariantId, quantity: 2 }],
      }),
      "retail sale"
    );
    state.retailSaleId = Number(sale?.sale?.id);
    state.retailSaleLineId = Number(sale?.sale?.items?.[0]?.id);
    check(state.retailSaleId > 0 && state.retailSaleLineId > 0, "the sale response named no sale or line", sale);
    check(money(sale.sale.totalAmount) === 80, "the sale total is not 80", sale.sale);
    check((await retailStock()) === 8, "the shop did not go down to 8 shirts");
    await openScreen(page, "/retail/pos");
    return { saleId: state.retailSaleId };
  });

  await step(page, "one shirt comes back: refunded in cash and back on the shelf, once", async () => {
    state.returnRequest = {
      locationId: fixture.retailLocationId,
      shiftId: state.shiftId,
      idempotencyKey: `journeys-return-${randomUUID()}`,
      items: [{ saleItemId: state.retailSaleLineId, quantity: 1 }],
    };
    const returned = await request(
      page,
      "POST",
      `/api/pos/retail/sales/${state.retailSaleId}/returns`,
      state.returnRequest
    );
    check(returned.status === 201, `the return returned ${returned.status}`, returned.body);
    check(returned.body.refundAmount === 40, "the refund is not 40", returned.body);
    check((await retailStock()) === 9, "the returned shirt is not back on the shelf");
    const refunds = async () =>
      (
        await pool.query(
          `SELECT method, amount FROM retail_pos_payments WHERE company_id = $1 AND sale_id = $2 AND payment_type = 'refund'`,
          [fixture.retailCompanyId, state.retailSaleId]
        )
      ).rows.map((row) => ({ method: row.method, amount: money(row.amount) }));
    const paid = await refunds();
    check(
      JSON.stringify(paid) === JSON.stringify([{ method: "cash", amount: 40 }]),
      "the refund was not 40 cash",
      paid
    );
    const vouchersBefore = await voucherCount(fixture.retailCompanyId);
    const replay = await request(
      page,
      "POST",
      `/api/pos/retail/sales/${state.retailSaleId}/returns`,
      state.returnRequest
    );
    check(replay.status === 200 && replay.body.replayed === true, "the repeated return was not a replay", replay);
    check((await retailStock()) === 9, "the repeated return restocked again");
    check(JSON.stringify(await refunds()) === JSON.stringify(paid), "the repeated return refunded again");
    check((await voucherCount(fixture.retailCompanyId)) === vouchersBefore, "the repeated return posted again");
    return { returnId: returned.body.returnId, refund: returned.body.refundAmount };
  });

  await step(page, "returning more than was sold is refused and nothing moves", async () => {
    const vouchersBefore = await voucherCount(fixture.retailCompanyId);
    const refused = await request(page, "POST", `/api/pos/retail/sales/${state.retailSaleId}/returns`, {
      ...state.returnRequest,
      idempotencyKey: `journeys-return-${randomUUID()}`,
      items: [{ saleItemId: state.retailSaleLineId, quantity: 2 }],
    });
    check(refused.status >= 400 && refused.status < 500, `an over-return returned ${refused.status}`, refused.body);
    check((await retailStock()) === 9, "a refused return still restocked");
    check((await voucherCount(fixture.retailCompanyId)) === vouchersBefore, "a refused return still posted");
    return { status: refused.status };
  });

  // 7. The books still balance
  await step(page, "after every journey the books balance and no stock is negative", async () => {
    await assertBooksBalance(page, fixture.retailCompanyId);
    await selectCompany(page, fixture.companyId);
    await assertBooksBalance(page, fixture.companyId);
    await openScreen(page, "/vouchers");
    return { vouchers: await voucherCount() };
  });
} finally {
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(outputDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await browser.close();
  await pool.end();
}

if (report.failures.length > 0) {
  printError(`${report.failures.length} business journey step(s) failed`);
  process.exit(1);
}
printLine(`All ${report.steps.length} business journey steps passed`);
