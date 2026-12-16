#!/usr/bin/env node
/**
 * Seeds the disposable company the business journeys run in.
 *
 * Its own company, so the journeys can close a fiscal period without touching
 * the other browser suites' data. Refuses any database but a local heliumdb,
 * like the Phase 7 fixture it sits beside.
 *
 * Besides the admin it seeds:
 *   - a second location to transfer stock into, and an item that only arrives
 *     through a purchase order;
 *   - a View Only user (`<username>_viewer`, same password) for the
 *     permission journey;
 *   - a Retail company with one variant in stock, because returns at the till
 *     exist only in the Retail POS.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";

import bcrypt from "bcryptjs";
import pg from "pg";
import { printLine, printError } from "../cliOutput.mjs";

const databaseUrl = process.env.DATABASE_URL || "";
const username = process.env.ERP_JOURNEYS_USERNAME || "";
const password = process.env.ERP_JOURNEYS_PASSWORD || "";
const outputDir = path.resolve("artifacts/business-journeys");

function fail(message) {
  printError(`Business journeys fixture failed: ${message}`);
  process.exit(1);
}

if (process.env.NODE_ENV !== "test") fail("NODE_ENV must be test");
if (process.env.ERP_E2E_DISPOSABLE_DB !== "1") fail("ERP_E2E_DISPOSABLE_DB must explicitly allow disposable seeding");
if (!username || !password) fail("ERP_JOURNEYS_USERNAME and ERP_JOURNEYS_PASSWORD are required");
let database;
try {
  database = new URL(databaseUrl);
} catch {
  fail("DATABASE_URL is missing or invalid");
}
if (!new Set(["localhost", "127.0.0.1", "::1"]).has(database.hostname)) fail("refusing a non-local database host");
if (database.pathname !== "/heliumdb") fail("refusing anything except the dedicated heliumdb test database");

// Save an exhaustive machine-readable candidate inventory with the CI evidence.
await fs.mkdir(outputDir, { recursive: true });
const audit = execFileSync(process.execPath, ["scripts/audit-display-currency-coverage.mjs"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
const currencyAudit = JSON.parse(audit);
if (currencyAudit.missingScopes.length || !currencyAudit.filesScanned)
  fail("currency scan has incomplete source scopes");
await fs.writeFile(path.join(outputDir, "currency-source-audit.json"), audit);
printLine(
  `Currency inventory: ${currencyAudit.filesScanned} source files, ${currencyAudit.candidateCount} review candidates, ${currencyAudit.exportCandidates} export candidates`
);
// Preserve the actual full-checkout inventory so source-bound security findings
// can be reconciled without guessing fingerprints or suppressing any checks.
const sqlInventory = execFileSync(process.execPath, ["scripts/verify-raw-sql-allowlist.mjs", "--inventory"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
const parsedSqlInventory = JSON.parse(sqlInventory);
if (
  !Array.isArray(parsedSqlInventory.findings) ||
  !parsedSqlInventory.scannedFiles ||
  parsedSqlInventory.findings.length !== parsedSqlInventory.found
) {
  fail("raw SQL scan returned incomplete inventory");
}
await fs.writeFile(path.join(outputDir, "raw-sql-inventory.json"), sqlInventory);
const pool = new pg.Pool({ connectionString: databaseUrl });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  const company = await client.query(
    `INSERT INTO companies (code, name, company_type, base_currency, active)
     VALUES ('E2E-JOURNEYS', 'Business Journeys', 'erp', 'USD', true) RETURNING id`
  );
  const companyId = Number(company.rows[0].id);

  const user = await client.query(`INSERT INTO users (username, password, active) VALUES ($1, $2, true) RETURNING id`, [
    username,
    await bcrypt.hash(password, 12),
  ]);
  await client.query(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
    user.rows[0].id,
    companyId,
  ]);
  const viewer = await client.query(
    `INSERT INTO users (username, password, active) VALUES ($1, $2, true) RETURNING id`,
    [`${username}_viewer`, await bcrypt.hash(password, 12)]
  );
  await client.query(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'View Only')`, [
    viewer.rows[0].id,
    companyId,
  ]);

  const location = await client.query(
    `INSERT INTO locations (company_id, code, name, active) VALUES ($1, 'BJ-MAIN', 'Journeys Main', true) RETURNING id`,
    [companyId]
  );
  const locationId = Number(location.rows[0].id);
  const store = await client.query(
    `INSERT INTO locations (company_id, code, name, active) VALUES ($1, 'BJ-STORE', 'Journeys Store', true) RETURNING id`,
    [companyId]
  );
  const storeLocationId = Number(store.rows[0].id);
  const group = await client.query(
    `INSERT INTO stock_groups (company_id, code, name, active) VALUES ($1, 'BJ-GROUP', 'Journeys Stock', true) RETURNING id`,
    [companyId]
  );
  const item = await client.query(
    `INSERT INTO stock_items (company_id, code, name, stock_group_id, uom, selling_price, active)
     VALUES ($1, 'BJ-ITEM', 'Journeys Item', $2, 'PCS', '40.00', true) RETURNING id`,
    [companyId, group.rows[0].id]
  );
  const stockItemId = Number(item.rows[0].id);
  // Nothing on hand anywhere: its only stock comes in through the purchase order journey.
  const imported = await client.query(
    `INSERT INTO stock_items (company_id, code, name, stock_group_id, uom, selling_price, active)
     VALUES ($1, 'BJ-IMPORT', 'Journeys Imported Item', $2, 'PCS', '25.00', true) RETURNING id`,
    [companyId, group.rows[0].id]
  );
  const importedStockItemId = Number(imported.rows[0].id);
  await client.query(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, '100.000', '10.00', '1000.00')`,
    [companyId, locationId, stockItemId]
  );

  const accounts = await client.query(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type, opening_balance, opening_balance_side)
     VALUES ($1, 'BJ-CASH', 'Journeys Cash', 'Cash', 'Cash', '0', 'Dr'),
            ($1, 'BJ-SALES', 'Journeys Sales', 'Income', 'Sales', '0', 'Cr'),
            ($1, 'BJ-RENT', 'Journeys Rent', 'Expense', 'Indirect Expense', '0', 'Dr'),
            ($1, 'BJ-RETAINED', 'Journeys Retained Earnings', 'Equity', 'Retained Earnings', '0', 'Cr')
     RETURNING id, code`,
    [companyId]
  );
  const accountId = (code) => Number(accounts.rows.find((row) => row.code === code).id);

  // The Retail company: one shop, one variant with ten in stock at a cost of 16.
  const retailCompany = await client.query(
    `INSERT INTO companies (code, name, company_type, base_currency, active)
     VALUES ('E2E-JOURNEYS-RETAIL', 'Business Journeys Retail', 'retail', 'USD', true) RETURNING id`
  );
  const retailCompanyId = Number(retailCompany.rows[0].id);
  await client.query(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Owner')`, [
    user.rows[0].id,
    retailCompanyId,
  ]);
  const shop = await client.query(
    `INSERT INTO locations (company_id, code, name, active) VALUES ($1, 'BJR-SHOP', 'Journeys Shop', true) RETURNING id`,
    [retailCompanyId]
  );
  const retailLocationId = Number(shop.rows[0].id);
  await client.query(`INSERT INTO user_locations (user_id, company_id, location_id) VALUES ($1, $2, $3)`, [
    user.rows[0].id,
    retailCompanyId,
    retailLocationId,
  ]);
  const brand = await client.query(
    `INSERT INTO retail_brands (company_id, name, normalized_name) VALUES ($1, 'Journeys', 'journeys') RETURNING id`,
    [retailCompanyId]
  );
  const product = await client.query(
    `INSERT INTO retail_products (company_id, code, name, brand_id) VALUES ($1, 'BJR-SHIRT', 'Journeys Shirt', $2) RETURNING id`,
    [retailCompanyId, brand.rows[0].id]
  );
  const variant = await client.query(
    `INSERT INTO retail_product_variants (company_id, product_id, color, size, barcode, sku, cost, selling_price)
     VALUES ($1, $2, 'Blue', 'M', 'BJR-SHIRT-BLUE-M', 'BJR-SHIRT-BM', '16.000000', '40.000000') RETURNING id`,
    [retailCompanyId, product.rows[0].id]
  );
  const retailVariantId = Number(variant.rows[0].id);
  await client.query(
    `INSERT INTO retail_variant_inventory (company_id, variant_id, location_id, quantity, average_cost)
     VALUES ($1, $2, $3, '10', '16')`,
    [retailCompanyId, retailVariantId, retailLocationId]
  );
  await client.query("COMMIT");

  const fixture = {
    status: "business-journeys-fixture-ready",
    companyId,
    companyCode: "E2E-JOURNEYS",
    locationId,
    storeLocationId,
    stockItemId,
    importedStockItemId,
    cashAccountId: accountId("BJ-CASH"),
    salesAccountId: accountId("BJ-SALES"),
    rentAccountId: accountId("BJ-RENT"),
    retainedEarningsAccountId: accountId("BJ-RETAINED"),
    retailCompanyId,
    retailLocationId,
    retailVariantId,
  };
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(path.join(outputDir, "fixture.json"), `${JSON.stringify(fixture, null, 2)}\n`);
  printLine(JSON.stringify({ status: fixture.status }));
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  fail(error instanceof Error ? error.message : String(error));
} finally {
  client.release();
  await pool.end();
}
