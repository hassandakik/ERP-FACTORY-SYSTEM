/**
 * Open ordinary loadings follow master proforma quantity edits; continuation
 * (remaining-only) and snapshot plans, and verified/finalized history, keep
 * their saved plan.
 *
 * The pure predicate is tested directly. Every path that applies it
 * (verification summary, scanner capacity, the loading list, proforma line
 * edits, finalize) runs against the disposable PostgreSQL schema and is
 * skipped without one.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../server/auth", () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));

import { sql } from "drizzle-orm";
import { db } from "../server/db";
import {
  getLoadingPlanKind,
  usesLiveMasterProforma,
} from "../server/routes/factory/customer-orders/shared/proformaPlan";
import { getProformaCapacitySnapshot } from "../server/services/factory/customer-orders/proforma-capacity/proformaCapacity";
import { registerOrderVerificationSummaryRoutes } from "../server/routes/factory/customer-orders/verify-recover/verification-summary";
import { registerOrderCrudRoutes } from "../server/routes/factory/customer-orders/order-crud/orderCrudRoutes";
import { registerOrderLoadingRoutes } from "../server/routes/factory/customer-orders/finalize-loading/loading";
import { registerFactoryCustomerProformaLineRoutes } from "../server/routes/factory/customer-proformas/lines";
import { createProformaLoadingFixture, createRouteHarness } from "./helpers/proformaLoadingFixture";
import { defined } from "@shared/defined";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const databaseDescribe = hasDatabase ? describe : describe.skip;

describe("open loading proforma quantity synchronization", () => {
  it("uses current master amounts for ordinary active loadings only", () => {
    expect(usesLiveMasterProforma("LOADING", "ordinary")).toBe(true);
    expect(usesLiveMasterProforma("DRAFT", "ordinary")).toBe(false);
    expect(usesLiveMasterProforma("LOADING", "snapshot")).toBe(false);
    expect(usesLiveMasterProforma("PENDING_VERIFICATION", "ordinary")).toBe(true);
  });

  it("never substitutes master quantities for remaining-only continuations", () => {
    expect(usesLiveMasterProforma("LOADING", "continuation")).toBe(false);
    expect(usesLiveMasterProforma("DRAFT", "continuation")).toBe(false);
  });

  it("freezes verified, finalized, and cancelled history", () => {
    expect(usesLiveMasterProforma("VERIFIED", "ordinary")).toBe(false);
    expect(usesLiveMasterProforma("FINALIZED", "ordinary")).toBe(false);
    expect(usesLiveMasterProforma("CANCELLED", "ordinary")).toBe(false);
  });
});

type ComparisonRow = { articleCode: string; expectedQty: number; loadedQty: number; diff: number };

databaseDescribe("open loading proforma quantity synchronization (database)", () => {
  const call = createRouteHarness(
    registerFactoryCustomerProformaLineRoutes,
    registerOrderVerificationSummaryRoutes,
    registerOrderCrudRoutes,
    registerOrderLoadingRoutes
  );
  let fixture: Awaited<ReturnType<typeof createProformaLoadingFixture>>;
  let proformaId = 0;
  const orders: Record<string, number> = {};

  const comparison = async (orderId: number) => {
    const res = await call("GET", "/api/factory/customer-orders/:id/verification-summary", fixture.companyId, {
      params: { id: String(orderId) },
    });
    expect(res.statusCode).toBe(200);
    const rows = res.body.comparison as ComparisonRow[];
    return Object.fromEntries(rows.map((row) => [row.articleCode, row]));
  };

  const capacity = async (orderId: number) => {
    const snapshot = defined(
      await getProformaCapacitySnapshot(db, {
        companyId: fixture.companyId,
        proformaId,
        currentOrderId: orderId,
      }),
      "snapshot"
    );
    return Object.fromEntries(
      snapshot.articles.map((article) => [
        article.normalizedArticleCode,
        { requested: article.requestedQty, remaining: article.remainingQty },
      ])
    );
  };

  const listedRows = async () => {
    const res = await call<
      Array<{
        id: number;
        proformaExpectedBales: string | number;
        continuationRemainingBales: string | null;
      }>
    >("GET", "/api/factory/customer-orders", fixture.companyId, {
      query: { proformaId: String(proformaId) },
    });
    expect(res.statusCode).toBe(200);
    return res.body;
  };
  const listedExpectedBales = async () =>
    Object.fromEntries((await listedRows()).map((row) => [row.id, Number(row.proformaExpectedBales)]));

  beforeAll(async () => {
    fixture = await createProformaLoadingFixture("PLQ");
    proformaId = await fixture.proforma([
      { code: "HMD10027", qty: 1, createdAt: "2025-12-01 08:00" },
      { code: "HMD11026", qty: 4, createdAt: "2025-12-01 08:00" },
    ]);
    const original = [
      { code: "HMD10027", qty: 1 },
      { code: "HMD11026", qty: 4 },
    ];
    orders.ordinary = await fixture.loading({ proformaId, status: "LOADING", kind: "ordinary", expected: original });
    orders.pending = await fixture.loading({
      proformaId,
      status: "PENDING_VERIFICATION",
      kind: "ordinary",
      expected: original,
    });
    orders.draft = await fixture.loading({ proformaId, status: "DRAFT", kind: "ordinary", expected: original });
    orders.continuation = await fixture.loading({
      proformaId,
      status: "LOADING",
      kind: "continuation",
      expected: [{ code: "HMD10027", qty: 1 }],
    });
    orders.verified = await fixture.loading({ proformaId, status: "VERIFIED", kind: "ordinary", expected: original });
    orders.snapshot = await fixture.loading({ proformaId, status: "LOADING", kind: "snapshot", expected: original });
    await fixture.scan(orders.ordinary, "HMD10027", 1);
    await fixture.scan(orders.continuation, "HMD10027", 1);

    // JNAH 000: the master HMD10027 line is raised from 1 to 3 outside the
    // line-edit route, so every saved plan still says 1. Reads alone decide.
    await db.execute(sql`UPDATE customer_proforma_lines SET quantity = 3
      WHERE proforma_id = ${proformaId} AND article_code = 'HMD10027'`);
  });

  afterAll(async () => {
    await fixture?.cleanup();
  });

  it("derives the plan kind from the LOADING_CREATED daybook entry", async () => {
    const kind = (orderId: number) => getLoadingPlanKind(db, fixture.companyId, orderId);
    expect(await kind(orders.ordinary)).toBe("ordinary");
    expect(await kind(orders.continuation)).toBe("continuation");
    expect(await kind(orders.snapshot)).toBe("snapshot");
  });

  it("verification tracks JNAH 000 HMD10027 after master changes from 1 to 3", async () => {
    const rows = await comparison(orders.ordinary);
    expect(rows.HMD10027).toMatchObject({ expectedQty: 3, loadedQty: 1, diff: -2 });
    expect((await comparison(orders.pending)).HMD10027.expectedQty).toBe(3);
  });

  it("verification keeps the saved plan for continuation, snapshot, draft and verified loadings", async () => {
    // The remaining-only plan keeps the original proforma price.
    expect((await comparison(orders.continuation)).HMD10027).toMatchObject({
      expectedQty: 1,
      loadedQty: 1,
      diff: 0,
      pricePerBale: "10.00",
    });
    expect((await comparison(orders.continuation)).HMD11026).toBeUndefined();
    for (const id of [orders.snapshot, orders.draft, orders.verified]) {
      expect((await comparison(id)).HMD10027.expectedQty).toBe(1);
    }
  });

  it("scanner capacity uses live master quantities only for open ordinary loadings", async () => {
    expect((await capacity(orders.ordinary)).hmd10027).toEqual({ requested: 3, remaining: 2 });
    expect((await capacity(orders.pending)).hmd10027).toEqual({ requested: 3, remaining: 3 });
    expect((await capacity(orders.continuation)).hmd10027).toEqual({ requested: 1, remaining: 0 });
    expect((await capacity(orders.continuation)).hmd11026).toBeUndefined();
    for (const id of [orders.snapshot, orders.draft, orders.verified]) {
      expect((await capacity(id)).hmd10027.requested).toBe(1);
    }
  });

  it("fetches only the scanned loading's contributions, not its siblings'", async () => {
    // Both the ordinary loading and the continuation have a scanned HMD10027.
    const fetched: Array<Array<Record<string, unknown>>> = [];
    const recording = {
      execute: async (query: Parameters<typeof db.execute>[0]) => {
        const result = await db.execute(query);
        fetched.push(result.rows as Array<Record<string, unknown>>);
        return result;
      },
    } as typeof db;
    const contributionOrders = async (currentOrderId: number | undefined) => {
      fetched.length = 0;
      await getProformaCapacitySnapshot(recording, { companyId: fixture.companyId, proformaId, currentOrderId });
      return [...new Set(defined(fetched.at(-1), "fetched.at(-1)").map((row) => Number(row.orderId)))].sort(
        (a, b) => a - b
      );
    };
    expect(await contributionOrders(orders.ordinary)).toEqual([orders.ordinary]);
    expect(await contributionOrders(undefined)).toEqual([orders.ordinary, orders.continuation].sort((a, b) => a - b));
  });

  it("the loading list reports live master expected bales only for open ordinary loadings", async () => {
    const expected = await listedExpectedBales();
    expect(expected[orders.ordinary]).toBe(7);
    expect(expected[orders.pending]).toBe(7);
    expect(expected[orders.continuation]).toBe(1);
    expect(expected[orders.snapshot]).toBe(5);
    expect(expected[orders.draft]).toBe(5);
    expect(expected[orders.verified]).toBe(5);
  });

  it("the loading list reports what is still to load per article, never negative", async () => {
    // Over-load the continuation's HMD10027 (plan 1) and scan an article it does not plan.
    await fixture.scan(orders.continuation, "HMD10027", 2);
    await fixture.scan(orders.continuation, "HMD11026", 1);
    const remaining = Object.fromEntries((await listedRows()).map((row) => [row.id, row.continuationRemainingBales]));
    // Live master 3 + 4 for the ordinary loading, with one HMD10027 scanned.
    expect(Number(remaining[orders.ordinary])).toBe(6);
    // Two extra HMD10027 bales cannot offset anything: 0 left, not -2.
    expect(Number(remaining[orders.continuation])).toBe(0);
    await db.execute(sql`DELETE FROM customer_order_bales WHERE order_id = ${orders.continuation}
      AND bale_id NOT IN (SELECT bale_id FROM customer_order_bales WHERE order_id = ${orders.continuation}
        ORDER BY id LIMIT 1)`);
  });

  it("editing a master line updates saved plans of open ordinary loadings only", async () => {
    const lines = await db.execute<{ id: number }>(sql`SELECT id FROM customer_proforma_lines
      WHERE proforma_id = ${proformaId} AND article_code = 'HMD11026'`);
    const lineId = Number(lines.rows[0].id);
    const res = await call("PUT", "/api/factory/customer-proforma-lines/:id", fixture.companyId, {
      params: { id: String(lineId) },
      body: { quantity: 6 },
    });
    expect(res.statusCode).toBe(200);

    expect((await fixture.expectedPlan(orders.ordinary)).HMD11026).toBe(6);
    expect((await fixture.expectedPlan(orders.pending)).HMD11026).toBe(6);
    for (const id of [orders.snapshot, orders.draft, orders.verified]) {
      expect((await fixture.expectedPlan(id)).HMD11026).toBe(4);
    }
    expect(await fixture.expectedPlan(orders.continuation)).toEqual({ HMD10027: 1 });
  });

  it("finalizing a continuation keeps its remaining-only plan", async () => {
    const next = await call("POST", "/api/factory/customer-orders/:id/finalize-loading", fixture.companyId, {
      params: { id: String(orders.continuation) },
      body: { createNextLoading: true, txDate: "2026-01-05" },
    });
    // Saved plan HMD10027 x1 is fully loaded; the master's 3 and 6 are ignored.
    expect(next.statusCode).toBe(400);
    expect(next.body.message).toBe("This loading has no remaining proforma quantities; use Finalize Only");

    const only = await call("POST", "/api/factory/customer-orders/:id/finalize-loading", fixture.companyId, {
      params: { id: String(orders.continuation) },
      body: { txDate: "2026-01-05" },
    });
    expect(only.statusCode).toBe(200);
    expect(await fixture.expectedPlan(orders.continuation)).toEqual({ HMD10027: 1 });
  });

  it("finalizing an ordinary loading freezes the current master and plans the next loading from it", async () => {
    await db.execute(sql`UPDATE customer_order_expected_lines SET expected_qty = 1
      WHERE order_id = ${orders.ordinary} AND article_code = 'HMD10027'`);
    const res = await call("POST", "/api/factory/customer-orders/:id/finalize-loading", fixture.companyId, {
      params: { id: String(orders.ordinary) },
      body: { createNextLoading: true, txDate: "2026-01-05" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe("VERIFIED");
    expect(await fixture.expectedPlan(orders.ordinary)).toEqual({ HMD10027: 3, HMD11026: 6 });

    const nextLoading = res.body.nextLoading;
    if (!nextLoading) throw new Error("verify with createNextLoading answered without a next loading");
    const nextId = Number(nextLoading.id);
    expect(nextLoading.remainingBales).toBe(8);
    expect(await fixture.expectedPlan(nextId)).toEqual({ HMD10027: 2, HMD11026: 6 });
    expect(await getLoadingPlanKind(db, fixture.companyId, nextId)).toBe("continuation");
    // The next loading is a fresh, empty loading on the same reusable proforma.
    const [next] = (
      (await db.execute(sql`SELECT status, proforma_id_used,
          (SELECT count(*)::int FROM customer_order_bales WHERE order_id = ${nextId}) AS bales
        FROM customer_orders WHERE id = ${nextId}`)) as {
        rows: Array<{ status: string; proforma_id_used: number; bales: number }>;
      }
    ).rows;
    expect(next).toEqual({ status: "LOADING", proforma_id_used: proformaId, bales: 0 });
    orders.next = nextId;
  });

  it("a continuation's capacity is its remaining plan plus lines added to the proforma after it began", async () => {
    expect(await capacity(orders.next)).toEqual({
      hmd10027: { requested: 2, remaining: 2 },
      hmd11026: { requested: 6, remaining: 6 },
    });
    await db.execute(sql`INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity,
        price_per_bale, created_at)
      VALUES (${proformaId}, 'HMD20000', 'New item', 2, 10, now() + interval '1 minute')`);
    expect((await capacity(orders.next)).hmd20000).toEqual({ requested: 2, remaining: 2 });
  });
});
