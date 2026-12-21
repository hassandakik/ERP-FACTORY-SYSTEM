import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import * as schema from "@shared/schema";
import { getTableColumns, type Table } from "drizzle-orm";
import {
  assertBrowserReceivingSnapshot,
  browserReceivingFingerprint,
  verifyBrowserReceiving,
} from "../server/offline/browserSync/browserReceivingSnapshot";
import { PHASE9_RECEIVING_KIND } from "../server/edge/receivingEnvelope.mjs";
import type { Phase9ReceivingEvent } from "../server/edge/receivingApply";
import type { PreparedOperation } from "../server/offline/browserSync/browserSyncApplyTypes";

type Container = typeof schema.containers.$inferSelect;
type Line = typeof schema.poLineItems.$inferSelect;
type PO = typeof schema.purchaseOrders.$inferSelect & { items: readonly Line[] };
type Charge = typeof schema.containerCharges.$inferSelect;

const container = (over: Partial<Container> = {}) =>
  ({
    id: 10,
    companyId: 1,
    containerNumber: "C-10",
    supplierId: 3,
    status: "OTW",
    importDate: "2026-01-01",
    offloadDate: null,
    itemsTotal: "100",
    chargesTotal: null,
    grandTotal: "100.50",
    ...over,
  }) as Container;

const line = (over: Partial<Line> = {}) =>
  ({ id: 7, poId: 20, stockItemId: 5, quantity: "2", rate: "50", lineTotal: "100", ...over }) as Line;

const po = (over: Partial<PO> = {}): PO =>
  ({
    id: 20,
    companyId: 1,
    containerId: 10,
    poNumber: "PO-20",
    supplierId: 3,
    voucherId: null,
    status: "open",
    currency: "USD",
    freightPaidBy: null,
    freightOwnAccountId: null,
    freightParentAccountId: null,
    historicalExchangeRate: "1",
    historicalRateDate: null,
    itemsTotal: "100",
    freight: "0",
    surcharge: null,
    fumigation: null,
    documentCharges: null,
    discount: null,
    otherCharges: null,
    items: [line()],
    ...over,
  }) as PO;

const charge = (over: Partial<Charge> = {}) =>
  ({ id: 4, containerId: 10, chargeType: "freight", amount: "12.5", ledgerAccountId: 9, ...over }) as Charge;

describe("browserReceivingFingerprint", () => {
  it("hashes a valid container deterministically regardless of row order", () => {
    const a = browserReceivingFingerprint(
      1,
      container(),
      [po(), po({ id: 21, items: [line({ id: 9, poId: 21 }), line({ id: 8, poId: 21 })] })],
      [charge(), charge({ id: 2 })]
    );
    const b = browserReceivingFingerprint(
      1,
      container(),
      [po({ id: 21, items: [line({ id: 8, poId: 21 }), line({ id: 9, poId: 21 })] }), po()],
      [charge({ id: 2 }), charge()]
    );
    expect(typeof a).toBe("string");
    expect(a).toBe(b);
    expect(browserReceivingFingerprint(1, container({ grandTotal: "101" }), [po()], [])).not.toBe(
      browserReceivingFingerprint(1, container(), [po()], [])
    );
    expect(browserReceivingFingerprint(1, container(), [po({ freightPaidBy: "supplier" })], [])).toEqual(
      expect.any(String)
    );
  });

  it.each([
    ["non-cloud container id", container({ id: 0 }), [po()]],
    ["huge container id", container({ id: 2_000_000_000 }), [po()]],
    ["other company", container({ companyId: 2 }), [po()]],
    ["already offloaded", container({ status: "OFFLOADED" }), [po()]],
    ["no orders", container(), []],
    ["too many orders", container(), Array.from({ length: 501 }, () => po())],
    ["bad order id", container(), [po({ id: -1 })]],
    ["order of other company", container(), [po({ companyId: 9 })]],
    ["order on other container", container(), [po({ containerId: 11 })]],
    ["non-USD order", container(), [po({ currency: "PKR" })]],
    ["own-account freight", container(), [po({ freightPaidBy: "self" })]],
    ["order without lines", container(), [po({ items: [] })]],
    ["bad stock item", container(), [po({ items: [line({ stockItemId: 0 })] })]],
    ["line of other order", container(), [po({ items: [line({ poId: 99 })] })]],
    ["zero quantity", container(), [po({ items: [line({ quantity: "0" })] })]],
    ["negative rate", container(), [po({ items: [line({ rate: "-1" })] })]],
    ["negative total", container(), [po({ items: [line({ lineTotal: "-1" })] })]],
    [
      "too many lines",
      container(),
      Array.from({ length: 2 }, (_, i) =>
        po({ id: 30 + i, items: Array.from({ length: 5001 }, () => line({ poId: 30 + i })) })
      ),
    ],
  ])("refuses %s", (_label, c, pos) => {
    expect(browserReceivingFingerprint(1, c, pos, [])).toBeNull();
  });
});

type Answer = (text: string, params: unknown[]) => { rows: unknown[] };
const fakeClient = (answer: Answer) => {
  const seen: string[] = [];
  const client = {
    query: async (config: string | { text: string }, params?: unknown[]) => {
      const text = typeof config === "string" ? config : config.text;
      seen.push(text);
      return answer(text, params ?? []);
    },
  } as PoolClient;
  return { client, seen };
};

const offload = (over: Partial<Phase9ReceivingEvent["payload"]["offload"]> = {}) => ({
  duties: "10",
  dutiesAccountId: 1,
  officeCharges: "0",
  officeChargesAccountId: null,
  officeChargesCashAccountId: null,
  transferCharges: "0",
  transportFees: "5",
  transportAccountId: null,
  additionalCharges: [{ description: "x", amount: "1.25", ledgerAccountId: 2 }],
  inventoryCostCorrections: [],
  agentChargeLines: [],
  ...over,
});

const receivingEvent = (over: Partial<Phase9ReceivingEvent["payload"]> = {}): Phase9ReceivingEvent => ({
  sequence: "1",
  operationId: "op",
  companyId: 1,
  actorUserId: "u",
  kind: PHASE9_RECEIVING_KIND,
  localRef: 1,
  payload: {
    requestId: "r",
    companyId: 1,
    actorUserId: "u",
    actorUsername: "user",
    localOffloadId: 1,
    containerId: 10,
    locationId: 3,
    offloadDate: "2026-02-01",
    lineDigest: "digest",
    mode: "create",
    offload: offload(),
    ...over,
  },
  payloadSha256: "sha",
});

describe("assertBrowserReceivingSnapshot", () => {
  it.each([
    ["edit mode", receivingEvent({ mode: "edit" })],
    [
      "agent charges",
      receivingEvent({
        offload: offload({ agentChargeLines: [{ description: null, amountUsd: "1", parentAgentAccountId: 1 }] }),
      }),
    ],
    [
      "cost corrections",
      receivingEvent({ offload: offload({ inventoryCostCorrections: [{ stockItemId: 1, correctRate: "1" }] }) }),
    ],
    ["office charges", receivingEvent({ offload: offload({ officeCharges: "1" }) })],
    ["transfer charges", receivingEvent({ offload: offload({ transferCharges: "2" }) })],
  ])("holds an unsupported receipt (%s) without touching the database", async (_label, event) => {
    const { client, seen } = fakeClient(() => ({ rows: [] }));
    await expect(assertBrowserReceivingSnapshot(client, event)).rejects.toMatchObject({
      message: "PHASE9_BROWSER_RECEIVING_REVIEW_REQUIRED",
      detail: { reason: "unsupported_receipt" },
    });
    expect(seen).toEqual([]);
  });

  it("refuses as busy when the receiving lock is held elsewhere", async () => {
    const { client } = fakeClient(() => ({ rows: [{ locked: false }] }));
    await expect(assertBrowserReceivingSnapshot(client, receivingEvent())).rejects.toMatchObject({
      message: "OFFLINE_BROWSER_RECEIVING_BUSY",
      status: 503,
    });
    const empty = fakeClient(() => ({ rows: [] }));
    await expect(assertBrowserReceivingSnapshot(empty.client, receivingEvent())).rejects.toMatchObject({
      message: "OFFLINE_BROWSER_RECEIVING_BUSY",
    });
  });

  it("holds the receipt when the container is gone", async () => {
    const { client } = fakeClient((text) =>
      text.includes("pg_try_advisory") ? { rows: [{ locked: true }] } : { rows: [] }
    );
    await expect(assertBrowserReceivingSnapshot(client, receivingEvent())).rejects.toMatchObject({
      message: "PHASE9_BROWSER_RECEIVING_REVIEW_REQUIRED",
      detail: { reason: "container_changed" },
    });
  });
});

const preparedEvent = (
  payload: Record<string, unknown>,
  kind: string = PHASE9_RECEIVING_KIND
): PreparedOperation["event"] => ({
  sequence: "1",
  operationId: "op",
  companyId: 1,
  actorUserId: "u",
  kind,
  localRef: 1,
  payload,
  payloadSha256: "sha",
});

const evidence = (over: Record<string, unknown> = {}) => ({
  containerId: 10,
  locationId: 3,
  offloadDate: "2026-02-01",
  offload: { duties: "10", transportFees: "5", additionalCharges: [{ amount: "1.25" }, { amount: "2" }] },
  ...over,
});

describe("verifyBrowserReceiving", () => {
  it("ignores other operation kinds", async () => {
    const { client, seen } = fakeClient(() => ({ rows: [] }));
    await verifyBrowserReceiving(client, preparedEvent({}, "sales.invoice.v1"), 5);
    expect(seen).toEqual([]);
  });

  it("passes the exact receipt evidence to the database check", async () => {
    let params: unknown[] = [];
    const { client } = fakeClient((_text, p) => {
      params = p;
      return { rows: [{ "?column?": 1 }] };
    });
    await verifyBrowserReceiving(client, preparedEvent(evidence()), 55);
    expect(params).toEqual([1, 10, 55, 3, "2026-02-01", "10", "5", "3.25"]);
  });

  it("refuses when the committed receipt does not match", async () => {
    const { client } = fakeClient(() => ({ rows: [] }));
    await expect(verifyBrowserReceiving(client, preparedEvent(evidence()), 55)).rejects.toMatchObject({
      message: "OFFLINE_BROWSER_RECEIVING_RECEIPT_MISMATCH",
      status: 500,
    });
  });

  it.each([
    ["bad container", evidence({ containerId: "10" })],
    ["bad location", evidence({ locationId: 1.5 })],
    ["bad date", evidence({ offloadDate: 20260201 })],
    ["no offload", evidence({ offload: null })],
    ["scalar offload", evidence({ offload: "x" })],
    ["missing duties", evidence({ offload: { transportFees: "1", additionalCharges: [] } })],
    ["numeric duties", evidence({ offload: { duties: 1, transportFees: "1", additionalCharges: [] } })],
    ["missing transport", evidence({ offload: { duties: "1", additionalCharges: [] } })],
    ["numeric transport", evidence({ offload: { duties: "1", transportFees: 1, additionalCharges: [] } })],
    ["missing charges", evidence({ offload: { duties: "1", transportFees: "1" } })],
    ["object charges", evidence({ offload: { duties: "1", transportFees: "1", additionalCharges: {} } })],
    ["null charge", evidence({ offload: { duties: "1", transportFees: "1", additionalCharges: [null] } })],
    ["scalar charge", evidence({ offload: { duties: "1", transportFees: "1", additionalCharges: [1] } })],
    ["charge without amount", evidence({ offload: { duties: "1", transportFees: "1", additionalCharges: [{}] } })],
    ["numeric charge", evidence({ offload: { duties: "1", transportFees: "1", additionalCharges: [{ amount: 1 }] } })],
  ])("refuses malformed evidence: %s", async (_label, payload) => {
    const { client, seen } = fakeClient(() => ({ rows: [{}] }));
    await expect(verifyBrowserReceiving(client, preparedEvent(payload), 55)).rejects.toMatchObject({
      message: "OFFLINE_BROWSER_RECEIVING_RECEIPT_MISMATCH",
    });
    expect(seen).toEqual([]);
  });
});

/** A drizzle array-mode row for `table` from the named fields (others null). */
function arrayRow(table: Table, values: object): unknown[] {
  const named = new Map(Object.entries(values));
  return Object.keys(getTableColumns(table)).map((key) => named.get(key) ?? null);
}

describe("assertBrowserReceivingSnapshot under the receiving lock", () => {
  const order = po();
  const digest = browserReceivingFingerprint(1, container(), [order], [charge()]) ?? "";
  type World = Partial<
    Record<"offload" | "tradeTable" | "linked" | "location" | "orders" | "stock" | "accounts", boolean>
  > & {
    digest?: string;
  };
  function world(over: World = {}) {
    const on = {
      offload: false,
      tradeTable: true,
      linked: false,
      location: true,
      orders: true,
      stock: true,
      accounts: true,
      ...over,
    };
    return fakeClient((text) => {
      if (text.includes("pg_try_advisory")) return { rows: [{ locked: true }] };
      if (text.includes('from "containers"')) return { rows: [arrayRow(schema.containers, container())] };
      if (text.includes('from "purchase_orders"'))
        return { rows: on.orders ? [arrayRow(schema.purchaseOrders, order)] : [] };
      if (text.includes('from "po_line_items"')) return { rows: [arrayRow(schema.poLineItems, line())] };
      if (text.includes('from "container_charges"')) return { rows: [arrayRow(schema.containerCharges, charge())] };
      if (text.includes("FROM container_offloads")) return { rows: on.offload ? [{ id: 1 }] : [] };
      if (text.includes("to_regclass")) return { rows: [{ present: on.tradeTable }] };
      if (text.includes("FROM intercompany_trades")) return { rows: on.linked ? [{ id: 1 }] : [] };
      if (text.includes("FROM locations")) return { rows: on.location ? [{ id: 3 }] : [] };
      if (text.includes("FROM stock_items")) return { rows: on.stock ? [{ id: 5 }] : [] };
      if (text.includes("FROM ledger_accounts")) return { rows: on.accounts ? [{ id: 1 }, { id: 2 }] : [{ id: 1 }] };
      return { rows: [] };
    });
  }
  const run = (over: World = {}) =>
    assertBrowserReceivingSnapshot(world(over).client, receivingEvent({ lineDigest: over.digest ?? digest }));

  it("accepts an unchanged container, orders, costs, stock items and charge accounts", async () => {
    await expect(run()).resolves.toBeUndefined();
    await expect(run({ tradeTable: false })).resolves.toBeUndefined();
  });

  it.each([
    ["already_received", { offload: true }],
    ["linked_receipt", { linked: true }],
    ["location_changed", { location: false }],
    ["purchase_order_missing", { orders: false }],
    ["purchase_or_cost_changed", { digest: "f".repeat(64) }],
    ["stock_item_changed", { stock: false }],
    ["charge_account_changed", { accounts: false }],
  ])("holds the receipt as %s", async (reason, over) => {
    await expect(run(over)).rejects.toMatchObject({
      message: "PHASE9_BROWSER_RECEIVING_REVIEW_REQUIRED",
      detail: { reason },
    });
  });
});
