import { expect, it, vi } from "vitest";
import { Client, type PoolClient } from "pg";
import { PHASE9_RECEIVING_KIND } from "../server/edge/receivingEnvelope.mjs";
import {
  browserReceivingFingerprint as digest,
  assertBrowserReceivingSnapshot as check,
  verifyBrowserReceiving as verify,
} from "../server/offline/browserSync/browserReceivingSnapshot";
import * as schema from "@shared/schema";

const tables = new Map<object, object[]>();
vi.mock("drizzle-orm/node-postgres", async (importOriginal) => {
  const real = await importOriginal<typeof import("drizzle-orm/node-postgres")>();
  return {
    ...real,
    drizzle: vi.fn((client: PoolClient, ...args: unknown[]) => {
      if (!Reflect.get(client, "receivingFixture")) return Reflect.apply(real.drizzle, real, [client, ...args]);
      return { select: () => ({ from: (table: object) => ({ where: () => ({ for: () => tables.get(table) }) }) }) };
    }),
  };
});
type Args = Parameters<typeof digest>;
const c = {
  id: 1,
  companyId: 2,
  status: "OTW",
  containerNumber: "C",
  supplierId: 7,
  itemsTotal: "10",
  chargesTotal: "2",
  grandTotal: "12",
} as Args[1];
const line = {
  id: 4,
  stockItemId: 5,
  poId: 3,
  quantity: "2",
  rate: "5",
  lineTotal: "10",
} as Args[2][number]["items"][number];
const po: Args[2][number] = {
  poNumber: "PO3",
  supplierId: 7,
  voucherId: null,
  historicalRateDate: null,
  nativeLineCount: null,
  nativeItemsTotal: null,
  nativeFreight: null,
  nativeSurcharge: null,
  nativeFumigation: null,
  nativeDocumentCharges: null,
  nativeDiscount: null,
  nativeOtherCharges: null,
  itemsTotal: "10",
  freight: "0",
  surcharge: "0",
  fumigation: "0",
  documentCharges: "0",
  discount: "0",
  otherCharges: "0",
  chargesEdited: false,
  freightOwnAccountId: null,
  freightParentAccountId: null,
  status: "Open",
  createdAt: new Date(0),
  id: 3,
  companyId: 2,
  containerId: 1,
  currency: "USD",
  items: [line],
  historicalExchangeRate: null,
  freightPaidBy: "supplier",
};
const charges = [
  { id: 6, chargeType: "duty", amount: "2", ledgerAccountId: 8 },
  { id: 7, chargeType: "freight", amount: "0", ledgerAccountId: 8 },
].map((row) => row as Args[3][number]);
const hash = digest(2, c, [po], charges);
it("binds costs to company, lines and charges independent of decimal scale and query order", () => {
  expect(hash).toBeTruthy();
  expect(digest(2, { ...c, grandTotal: "12.00" }, [po], [...charges].reverse())).toBe(hash);
  expect(digest(2, c, [po], [])).not.toBe(hash);
  expect(digest(2, c, [{ ...po, freight: "1" }], charges)).not.toBe(hash);
  expect(digest(3, c, [po], charges)).toBeNull();
  for (const patch of [{ id: 0 }, { id: 1e9 }, { status: "OFFLOADED" }])
    expect(digest(2, { ...c, ...patch }, [po], charges)).toBeNull();
  for (const orders of [[], Array(501).fill(po)]) expect(digest(2, c, orders, charges)).toBeNull();
});
it("rejects stale or unrepresentable order and line references", () => {
  for (const patch of [
    { id: 0 },
    { companyId: 1 },
    { containerId: 2 },
    { currency: "EUR" },
    { freightPaidBy: "parent" },
    { items: [] },
    { items: Array(10001).fill(line) },
  ]) {
    expect(digest(2, c, [{ ...po, ...patch }], charges)).toBeNull();
  }
  for (const patch of [{ stockItemId: 0 }, { poId: 4 }, { quantity: "0" }, { rate: "-1" }, { lineTotal: "-1" }]) {
    expect(digest(2, c, [{ ...po, items: [{ ...po.items[0], ...patch }] }], charges)).toBeNull();
  }
});
const offload = {
  duties: "2",
  transportFees: "0",
  agentChargeLines: [],
  inventoryCostCorrections: [],
  officeCharges: "0",
  officeChargesAccountId: null,
  officeChargesCashAccountId: null,
  transferCharges: "0",
  dutiesAccountId: 8,
  transportAccountId: null,
  additionalCharges: [{ ledgerAccountId: 8, description: "fee", amount: "1.35" }],
};
const payload = {
  mode: "create" as const,
  requestId: "o",
  companyId: 2,
  actorUserId: "u",
  actorUsername: "operator",
  localOffloadId: 1,
  containerId: 1,
  locationId: 10,
  offloadDate: "2026-01-01",
  lineDigest: hash ?? "",
  offload,
};
const event = {
  companyId: 2,
  kind: PHASE9_RECEIVING_KIND,
  payload,
  sequence: "1",
  operationId: "o",
  actorUserId: "u",
  localRef: 1,
  payloadSha256: "hash",
};
const receive = (client: PoolClient, changes: object = {}) =>
  check(client, { ...event, payload: { ...payload, ...changes } });
function fixture(changes: Record<string, object[]> = {}) {
  tables.set(schema.containers, [c]);
  tables.set(schema.purchaseOrders, [po]);
  tables.set(schema.poLineItems, [line]);
  tables.set(schema.containerCharges, charges.slice());
  const results: Record<string, object[]> = {
    pg_try: [{ locked: true }],
    container_offloads: [],
    to_regclass: [{ present: true }],
    intercompany_trades: [],
    locations: [{ id: 10 }],
    stock_items: [{ id: 5 }],
    ledger_accounts: [{ id: 8 }],
    ...changes,
  };
  const query = vi.fn(async (sql: string) => {
    const key = Object.keys(results).find((k) => sql.includes(k));
    if (!key) throw Error("Unexpected query");
    return { rows: results[key] };
  });
  const client: PoolClient = Object.assign(new Client(), { receivingFixture: true, query, release: vi.fn() });
  return { client, query };
}
it("locks and validates the unique items and charge accounts", async () => {
  const { client, query } = fixture();
  await receive(client);
  expect(query).toHaveBeenCalledWith(expect.stringContaining("stock_items"), [2, [5]]);
  expect(query).toHaveBeenCalledWith(expect.stringContaining("ledger_accounts"), [2, [8]]);
  await receive(fixture({ to_regclass: [{ present: false }] }).client);
});
it("rejects unsupported edits and charges before locking", async () => {
  const { client, query } = fixture();
  for (const patch of [
    { mode: "edit" },
    ...[
      { agentChargeLines: [{}] },
      { inventoryCostCorrections: [{}] },
      { officeCharges: 1 },
      { transferCharges: 1 },
    ].map((change) => ({ offload: { ...offload, ...change } })),
  ]) {
    await expect(receive(client, patch)).rejects.toMatchObject({ detail: { reason: "unsupported_receipt" } });
  }
  expect(query).not.toHaveBeenCalled();
});
it.each([
  ["container_offloads", "already_received"],
  ["intercompany_trades", "linked_receipt"],
  ["locations", "location_changed"],
  ["stock_items", "stock_item_changed"],
  ["ledger_accounts", "charge_account_changed"],
])("holds a changed %s snapshot", async (table, reason) => {
  const { client } = fixture({
    [table]: reason === "already_received" || reason === "linked_receipt" ? [{ id: 1 }] : [],
  });
  await expect(receive(client)).rejects.toMatchObject({ detail: { reason } });
});
it("distinguishes contention, missing records and stale pricing", async () => {
  await expect(receive(fixture({ pg_try: [] }).client)).rejects.toMatchObject({ status: 503 });
  const { client } = fixture();
  await expect(receive(client, { lineDigest: "stale" })).rejects.toMatchObject({
    detail: { reason: "purchase_or_cost_changed" },
  });
  tables.set(schema.purchaseOrders, []);
  await expect(receive(client)).rejects.toMatchObject({ detail: { reason: "purchase_order_missing" } });
  tables.set(schema.containers, []);
  await expect(receive(client)).rejects.toMatchObject({ detail: { reason: "container_changed" } });
});
it("requires complete receipt evidence before comparing the persisted totals", async () => {
  const { client, query } = fixture({ container_offloads: [{}] });
  await verify(client, { ...event, kind: "other" }, 12);
  for (const patch of [
    { containerId: null },
    { locationId: null },
    { offloadDate: null },
    { offload: null },
    ...[
      { duties: undefined },
      { duties: 1 },
      { transportFees: 0 },
      { additionalCharges: null },
      { additionalCharges: [null] },
      { additionalCharges: [{ amount: 1 }] },
    ].map((change) => ({
      offload: { ...offload, ...change },
    })),
  ]) {
    await expect(verify(client, { ...event, payload: { ...payload, ...patch } }, 12)).rejects.toThrow(
      /RECEIPT_MISMATCH/
    );
  }
  expect(query).not.toHaveBeenCalled();
  await verify(client, event, 12);
  expect(query).toHaveBeenCalledWith(expect.stringContaining("expected"), [
    2,
    1,
    12,
    10,
    "2026-01-01",
    "2",
    "0",
    "1.35",
  ]);
  await expect(verify(fixture().client, event, 12)).rejects.toThrow(/RECEIPT_MISMATCH/);
});
