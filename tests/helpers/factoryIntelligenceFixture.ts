/**
 * One small factory with known figures for the owner-intelligence tests, and a server whose session is
 * the user a test asks for. The Factory access boundary and every route run as they do live.
 *
 * March 2026: batches of 2,000 and 1,000 KG from a 10,000 KG container at 1.00 a KG; 20 bales of 50 KG on
 * 2 March (10 shirts, 8 trousers, 2 hats without a price), 10 shirts on 3 March; 4 shirts sold on 5 March.
 */
import { sql, type SQL } from "drizzle-orm";
import express, { type RequestHandler } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  INTELLIGENCE_API_BASE,
  INTELLIGENCE_FEATURE_KEYS,
  INTELLIGENCE_FEATURES,
} from "@shared/factoryIntelligence/features";
import { DEFAULT_INTELLIGENCE_CONFIG, type IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { db } from "../../server/db";
import { enforceFactoryBackendAccess } from "../../server/middleware/factoryBackendAccessBoundary";
import { registerIntelligenceSuiteRoutes } from "../../server/routes/factory-intelligence/suite";

const rows = <T = Record<string, unknown>>(result: unknown) => (result as { rows: T[] }).rows;
export async function query<T = Record<string, unknown>>(statement: SQL): Promise<T[]> {
  return rows<T>(await db.execute(statement));
}
async function insert(statement: SQL): Promise<number> {
  return Number((await query<{ id: number }>(statement))[0].id);
}

export type Persona = "owner" | "admin" | "granted" | "noCosts" | "ungranted" | "outsider";
const ROLES: Record<Persona, string> = {
  owner: "Owner",
  admin: "Admin",
  granted: "Normal User",
  noCosts: "Normal User",
  ungranted: "Normal User",
  outsider: "Normal User",
};

async function seedProduction(companyId: number, suffix: string) {
  const category = (name: string) =>
    insert(sql`INSERT INTO factory_categories (company_id, name) VALUES (${companyId}, ${name}) RETURNING id`);
  const [shirts, trousers, hats] = [await category("Shirts"), await category("Trousers"), await category("Hats")];
  const product = (code: string, name: string, categoryId: number, price: number | null) =>
    insert(sql`INSERT INTO factory_bale_products (company_id, code, article_code, name, category_id, production_price, selling_price, weight_per_bale_kg)
      VALUES (${companyId}, ${code}, ${code}, ${name}, ${categoryId}, ${price}, ${price === null ? null : price * 1.5}, 50) RETURNING id`);
  const products = {
    A1: { id: await product("A1", "Shirt mix", shirts, 100), category: "Shirts" },
    B1: { id: await product("B1", "Trouser mix", trousers, 80), category: "Trousers" },
    C1: { id: await product("C1", "Hat mix", hats, null), category: "Hats" },
  };
  const supplier = await insert(
    sql`INSERT INTO factory_suppliers (company_id, name) VALUES (${companyId}, 'Raw Supplier') RETURNING id`
  );
  const container =
    await insert(sql`INSERT INTO factory_containers (company_id, container_number, supplier_id, status, total_kg, actual_received_kg, rate_per_kg, rate_per_kg_usd)
    VALUES (${companyId}, ${`CONT${suffix}`}, ${supplier}, 'OFFLOADED', 10000, 10000, 1, 1) RETURNING id`);
  await db.execute(sql`INSERT INTO factory_raw_stock (company_id, container_id, material_type, received_kg, used_kg, cost_per_kg, cost_per_kg_usd, offloaded_at)
    VALUES (${companyId}, ${container}, 'Mixed', 10000, 3000, 1, 1, '2026-02-20 08:00')`);
  const batch = async (code: string, day: string, kg: number) => {
    const id =
      await insert(sql`INSERT INTO factory_mix_batches (company_id, batch_number, batch_code, name, batch_date, total_weight_kg, cost_per_kg, total_cost, created_at)
      VALUES (${companyId}, ${code}, ${code}, ${code}, ${day}, ${kg}, 1, ${kg}, ${`${day} 06:00`}) RETURNING id`);
    await db.execute(sql`INSERT INTO factory_mix_batch_sources (mix_batch_id, container_id, supplier_id, source_type, weight_kg, cost_per_kg, total_cost)
      VALUES (${id}, ${container}, ${supplier}, 'CONTAINER', ${kg}, 1, ${kg})`);
    return id;
  };
  const batches = [await batch("M1", "2026-03-02", 2000), await batch("M2", "2026-03-03", 1000)];
  const worker =
    await insert(sql`INSERT INTO factory_workers (company_id, full_name, department, active, salary_type, pay_frequency, base_salary)
    VALUES (${companyId}, 'Press Worker', 'Pressing', true, 'Monthly', 'Monthly', 260) RETURNING id`);
  let sequence = 0;
  const bales = async (code: keyof typeof products, count: number, day: string, batchId: number, hour: number) => {
    const ids: number[] = [];
    for (let index = 0; index < count; index += 1) {
      sequence += 1;
      const reference = `FI${suffix}${String(sequence).padStart(4, "0")}`;
      ids.push(
        await insert(sql`INSERT INTO factory_bales (company_id, reference_number, bale_code, article_code, product_id, product_name, category, grade,
            weight_kg, status, mix_batch_id, cost_per_kg, total_cost, stock_entry_date, finalized_at, finalized_by, created_at)
          VALUES (${companyId}, ${reference}, ${reference}, ${code}, ${products[code].id}, ${code}, ${products[code].category}, 'A', 50, 'IN_STOCK',
            ${batchId}, 1, 50, ${day}, ${`${day} 0${hour}:${String(index).padStart(2, "0")}:00`}, ${worker}, ${`${day} 0${hour}:30`}) RETURNING id`)
      );
    }
    return ids;
  };
  const shirtsMade = await bales("A1", 10, "2026-03-02", batches[0], 6);
  await bales("B1", 8, "2026-03-02", batches[0], 7);
  await bales("C1", 2, "2026-03-02", batches[0], 8);
  await bales("A1", 10, "2026-03-03", batches[1], 6);
  await db.execute(
    sql`INSERT INTO factory_waste_entries (company_id, date, kg_waste, reason, mix_batch_id) VALUES (${companyId}, '2026-03-02', 20, 'Dust', ${batches[0]})`
  );
  await db.execute(sql`INSERT INTO factory_attendance (company_id, worker_id, attendance_date, status)
    VALUES (${companyId}, ${worker}, '2026-03-02', 'Present'), (${companyId}, ${worker}, '2026-03-03', 'Present')`);
  return { shirtsMade, worker, batches };
}

async function sellBales(companyId: number, suffix: string, baleIds: number[]) {
  const location = await insert(
    sql`INSERT INTO locations (company_id, code, name) VALUES (${companyId}, ${`L${suffix}`}, 'Main warehouse') RETURNING id`
  );
  const customer = await insert(
    sql`INSERT INTO customers (company_id, code, legal_name) VALUES (${companyId}, ${`C${suffix}`}, 'Export customer') RETURNING id`
  );
  const order =
    await insert(sql`INSERT INTO customer_orders (company_id, customer_id, order_date, status, location_id, destination, invoice_number, finalized_at, created_at)
    VALUES (${companyId}, ${customer}, '2026-03-05', 'FINALIZED', ${location}, 'Lubumbashi', ${`INV${suffix}`}, '2026-03-05 09:00', '2026-03-05 07:00') RETURNING id`);
  for (const id of baleIds) {
    await db.execute(sql`INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, price_used, article_code, bale_name)
      SELECT ${order}, id, reference_number, ${location}, weight_kg, 100, article_code, product_name FROM factory_bales WHERE id = ${id}`);
    await db.execute(sql`UPDATE factory_bales SET status = 'SOLD' WHERE id = ${id}`);
  }
  return { order, location };
}

/** An ERP company that sold 90 bales of A1 thirty days ago and holds 10, and sells an item no factory article matches. */
async function seedDestination(companyId: number, suffix: string) {
  const location = await insert(
    sql`INSERT INTO locations (company_id, code, name) VALUES (${companyId}, ${`D${suffix}`}, 'Shop') RETURNING id`
  );
  const voucher =
    await insert(sql`INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, location_id)
    VALUES (${companyId}, ${`S${suffix}`}, 'Sales', CURRENT_DATE - 30, 9000, ${location}) RETURNING id`);
  for (const [code, sold, stock] of [
    ["A1", 90, 10],
    ["ZZ9", 5, 3],
  ] as const) {
    const item = await insert(
      sql`INSERT INTO stock_items (company_id, code, name, uom) VALUES (${companyId}, ${code}, ${`${code} shop name`}, 'BALE') RETURNING id`
    );
    await db.execute(
      sql`INSERT INTO inventory (company_id, location_id, stock_item_id, quantity) VALUES (${companyId}, ${location}, ${item}, ${stock})`
    );
    await db.execute(sql`INSERT INTO sales_items (voucher_id, stock_item_id, quantity, cost_price, selling_price, total_cost, total_sales, profit)
      VALUES (${voucher}, ${item}, ${sold}, 50, 100, ${sold * 50}, ${sold * 100}, ${sold * 50})`);
  }
}

/** Electricity of 200 posted on 3 March 2026. */
async function seedExpense(companyId: number, suffix: string) {
  const account = async (code: string) =>
    insert(
      sql`INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES (${companyId}, ${code + suffix}, ${code}, ${code === "CASH" ? "Asset" : "Expense"}) RETURNING id`
    );
  const [electricity, cash] = [await account("ELECTRICITY"), await account("CASH")];
  await db.execute(sql`WITH v AS (INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
      VALUES (${companyId}, ${`P${suffix}`}, 'Payment', '2026-03-03', 200) RETURNING id)
    INSERT INTO voucher_entries (voucher_id, company_id, ledger_account_id, debit_amount, credit_amount)
    SELECT v.id, ${companyId}, line.account, line.debit, line.credit FROM v,
      (VALUES (${electricity}::int, 200::numeric, 0::numeric), (${cash}::int, 0::numeric, 200::numeric)) AS line(account, debit, credit)`);
  return { electricity };
}

export async function createIntelligenceFixture() {
  const suffix = `${process.pid % 10000}${Date.now() % 1000000}`;
  const company = (code: string, type: string) =>
    insert(
      sql`INSERT INTO companies (code, name, company_type) VALUES (${code}, ${`${code} intelligence`}, ${type}) RETURNING id`
    );
  const companyId = await company(`FI${suffix}`, "factory");
  const otherFactoryId = await company(`FO${suffix}`, "factory");
  const destinationId = await company(`FD${suffix}`, "erp");
  const users = {} as Record<Persona, string>;
  for (const persona of Object.keys(ROLES) as Persona[]) {
    users[persona] = `fi-${persona}-${suffix}`;
    await db.execute(
      sql`INSERT INTO users (id, username, password) VALUES (${users[persona]}, ${users[persona]}, 'x')`
    );
    await db.execute(sql`INSERT INTO user_company_roles (user_id, company_id, role)
      VALUES (${users[persona]}, ${persona === "outsider" ? otherFactoryId : companyId}, ${ROLES[persona]})`);
  }
  await db.execute(
    sql`INSERT INTO user_company_roles (user_id, company_id, role) VALUES (${users.owner}, ${destinationId}, 'Owner')`
  );
  for (const key of ["fld_cost_price", "fld_total_value", "fld_sell_price"])
    await db.execute(
      sql`INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled) VALUES (${companyId}, 'Normal User', ${key}, true)`
    );
  for (const persona of ["granted", "noCosts"] as const) {
    await db.execute(sql`INSERT INTO factory_user_profiles (company_id, user_id, display_name, has_factory_access, hide_all_costs)
      VALUES (${companyId}, ${users[persona]}, ${persona}, true, ${persona === "noCosts"})`);
    for (const feature of INTELLIGENCE_FEATURES)
      await db.execute(
        sql`INSERT INTO factory_user_page_access (company_id, user_id, page_key) VALUES (${companyId}, ${users[persona]}, ${feature.pageKey})`
      );
  }
  await db.execute(
    sql`INSERT INTO factory_user_profiles (company_id, user_id, display_name, has_factory_access) VALUES (${companyId}, ${users.ungranted}, 'ungranted', true)`
  );
  const production = await seedProduction(companyId, suffix);
  const sale = await sellBales(companyId, suffix, production.shirtsMade.slice(0, 4));
  await seedDestination(destinationId, suffix);
  const { electricity } = await seedExpense(companyId, suffix);

  let persona: Persona = "owner";
  let sessionCompany = companyId;
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  const session: RequestHandler = (req, _res, next) => {
    const data = { userId: users[persona], factoryCompanyId: sessionCompany, currentCompanyId: sessionCompany };
    Object.assign(req, { session: data, user: { id: users[persona], username: users[persona], role: ROLES[persona] } });
    next();
  };
  app.use(session);
  app.use("/api/factory", enforceFactoryBackendAccess);
  registerIntelligenceSuiteRoutes(app, (_req, _res, next) => next());
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}${INTELLIGENCE_API_BASE}`;

  async function call<T = Record<string, never>>(
    who: Persona,
    method: string,
    path: string,
    body?: unknown,
    inCompany = companyId
  ) {
    persona = who;
    sessionCompany = inCompany;
    const response = await fetch(base + path, {
      method,
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    return { status: response.status, body: (await response.json()) as T };
  }

  /** Sets exactly these switches ON through the real settings endpoint. */
  async function configure(on: readonly string[], change: (config: IntelligenceConfig) => void = () => undefined) {
    const { body } = await call<{ revision: number }>("owner", "GET", "/settings");
    const config = structuredClone(DEFAULT_INTELLIGENCE_CONFIG);
    change(config);
    const switches = Object.fromEntries(INTELLIGENCE_FEATURE_KEYS.map((key) => [key, on.includes(key)]));
    return call<{ revision: number; message?: string }>("owner", "PUT", "/settings", {
      expectedRevision: body.revision,
      action: "save",
      switches,
      config,
    });
  }

  async function cleanup() {
    await new Promise((resolve) => server.close(resolve));
  }
  return {
    suffix,
    electricity,
    companyId,
    otherFactoryId,
    destinationId,
    users,
    ...production,
    ...sale,
    call,
    configure,
    cleanup,
  };
}
export type IntelligenceFixture = Awaited<ReturnType<typeof createIntelligenceFixture>>;
