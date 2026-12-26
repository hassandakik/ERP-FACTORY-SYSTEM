/** Requests met by one failing statement: what the server answers, and whether it stored anything. */
import { expect } from "vitest";

import { whileFailing } from "./money99aRoute";
import type { FactoryWorld } from "./rolledBackFactoryApp";

export type Method = "get" | "post" | "put" | "patch" | "delete";

export interface FailingRequest {
  /** The request, as "method /url". */
  request: `${Method} ${string}`;
  body?: object;
  /** The statement the database does not answer. */
  statement: RegExp;
  /** The reply; without one, status 500 (or "refused", any status from 400 up) with the reason the database gave. */
  reply?: [status: number, message: string] | "refused";
  agent?: FactoryWorld["agent"];
}

/** The refused statement's own text, and the plain sentence shown in its place, both say "the database failed". */
const DATABASE_FAILED = "the database failed";
const said = (res: { body: { message?: unknown; code?: unknown }; text?: string }) => {
  const message = String(res.body.message ?? res.body.code ?? res.text).slice(0, 200);
  return /connection lost|Failed query|^The database did not finish\./.test(message) ? DATABASE_FAILED : message;
};

/** Sends every request while its statement fails, and expects the listed replies. */
export async function expectFailures(w: FactoryWorld, requests: FailingRequest[]) {
  const got: string[] = [];
  for (const { request, body, statement, reply, agent = w.agent } of requests) {
    const [verb, url] = request.split(" ");
    const send = agent[verb as Method](url);
    const res = await whileFailing(w, statement, () => (verb === "get" ? send : send.send(body ?? {})));
    const status = reply === "refused" && res.status >= 400 ? "refused" : res.status;
    got.push(`${request}: ${status} ${said(res)}`);
  }
  expect(got).toEqual(
    requests.map(({ request, reply = [500, DATABASE_FAILED] }) => {
      const [status, message] = reply === "refused" ? [reply, DATABASE_FAILED] : reply;
      return `${request}: ${status} ${message}`;
    })
  );
}

const COUNTS = {
  vouchers: "SELECT count(*)::int AS id FROM vouchers WHERE company_id = $1",
  factory_raw_stock: "SELECT count(*)::int AS id FROM factory_raw_stock WHERE company_id = $1",
  factory_daybook_entries: "SELECT count(*)::int AS id FROM factory_daybook_entries WHERE company_id = $1",
  factory_containers: "SELECT count(*)::int AS id FROM factory_containers WHERE company_id = $1",
  factory_worker_advances: "SELECT count(*)::int AS id FROM factory_worker_advances WHERE company_id = $1",
  stock_items: "SELECT count(*)::int AS id FROM stock_items WHERE company_id = $1",
  stock_item_merge_logs: "SELECT count(*)::int AS id FROM stock_item_merge_logs WHERE company_id = $1",
  erp_payroll_runs: "SELECT count(*)::int AS id FROM erp_payroll_runs WHERE company_id = $1",
  inventory: "SELECT count(*)::int AS id FROM inventory WHERE company_id = $1",
  sp_containers: "SELECT count(*)::int AS id FROM sp_containers WHERE company_id = $1",
  sp_stock_movements: "SELECT count(*)::int AS id FROM sp_stock_movements WHERE company_id = $1",
  property_payments: "SELECT count(*)::int AS id FROM property_payments WHERE company_id = $1",
};

/** How many rows each table holds for the company. */
export async function rowCounts(w: FactoryWorld, tables: readonly (keyof typeof COUNTS)[]) {
  const counts: Record<string, number> = {};
  for (const table of tables) {
    counts[table] = await w.one(COUNTS[table], [w.companyId]);
  }
  return counts;
}
