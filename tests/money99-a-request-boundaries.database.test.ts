/** The two retry boundaries in front of every voucher write: one identity posts once, whatever the client resends. */
import express, { type Express } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { registerOperationalVoucherRequestBoundary } from "../server/services/accounting/operational-voucher-request-boundary/operationalVoucherRequestBoundary";
import { registerVoucherPathPhase5to6Boundary } from "../server/services/accounting/voucher-pathto6-boundary/voucherPathto6Boundary";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const OPERATIONAL = "/api/vouchers/journal";
const PHASE5 = "/api/credit-notes";
const MIGRATION = "/api/sp/migration/opening-balance";
/** A blank header: the client sent no identity (the test client otherwise adds one by itself). */
const NO_ID = { "x-idempotency-key": " " };

/** A signed-in session for `companyId` in front of both boundaries and a posting route that counts its runs. */
function boundaryApp(w: FactoryWorld, companyId: number | null = w.companyId) {
  const app: Express = express();
  const posted: unknown[] = [];
  app.use(express.json({ strict: false }));
  const session = {
    userId: w.userId,
    currentCompanyId: companyId ?? undefined,
    currentRole: "Admin",
    save: vi.fn(),
  };
  app.use((req, _res, next) => {
    Object.assign(req, { session });
    next();
  });
  registerOperationalVoucherRequestBoundary(app);
  registerVoucherPathPhase5to6Boundary(app);
  app.post([OPERATIONAL, PHASE5, MIGRATION], (req, res) => {
    posted.push(req.body);
    if (req.get("x-answer") === "text") res.status(201).send("posted");
    else if (req.get("x-answer") === "list") res.status(201).json(["posted"]);
    else res.status(201).json({ voucherId: posted.length, replayed: false });
  });
  const send = (path: string, body: object, headers: Record<string, string> = {}) =>
    request(app).post(path).set(headers).send(body);
  return { posted, send };
}

/** The answer is stored after it is sent, so wait until the guard row says it is there. */
const stored = (w: FactoryWorld, table: "operational_voucher_requests" | "voucher_path_request_guards", key: string) =>
  vi.waitFor(async () => {
    const rows = await w.q<{ state: string }>(
      table === "operational_voucher_requests"
        ? "SELECT state FROM operational_voucher_requests WHERE company_id = $1 AND idempotency_key = $2"
        : "SELECT state FROM voucher_path_request_guards WHERE company_id = $1 AND idempotency_key = $2",
      [w.companyId, key]
    );
    expect(rows).toEqual([{ state: "completed" }]);
  });

describe("the operational voucher boundary", () => {
  it("requires a usable request identity before anything is posted", async () => {
    await withFactoryWorld(async (w) => {
      const { posted, send } = boundaryApp(w);
      const missing = await send(OPERATIONAL, { amount: "10.00" }, NO_ID);
      expect([missing.status, missing.body.code]).toEqual([400, "ACCOUNTING_REQUEST_ID_REQUIRED"]);
      const list = await send(OPERATIONAL, [{ clientRequestId: "x" }], NO_ID);
      expect([list.status, list.body.code]).toEqual([400, "ACCOUNTING_REQUEST_ID_REQUIRED"]);
      const long = await send(OPERATIONAL, { clientRequestId: "k".repeat(181) });
      expect([long.status, long.body.code]).toEqual([400, "ACCOUNTING_REQUEST_ID_INVALID"]);
      expect(posted).toEqual([]);
    });
  });

  it("replays the stored answer of the same request and refuses its key for other data", async () => {
    await withFactoryWorld(async (w) => {
      const { posted, send } = boundaryApp(w);
      const first = await send(OPERATIONAL, { amount: "10.00", clientRequestId: "op-1" });
      expect(first.body).toEqual({ voucherId: 1, replayed: false });
      await stored(w, "operational_voucher_requests", "op-1");
      const again = await send(OPERATIONAL, { amount: "10.00", clientRequestId: "op-1" });
      expect([again.status, again.body, again.headers["x-idempotent-replay"]]).toEqual([
        201,
        { voucherId: 1, replayed: true },
        "true",
      ]);
      const changed = await send(OPERATIONAL, { amount: "11.00", clientRequestId: "op-1" });
      expect([changed.status, changed.body.code]).toEqual([409, "POSTING_IDEMPOTENCY_CONFLICT"]);
      const key = { "x-idempotency-key": "op-text", "x-answer": "text" };
      await send(OPERATIONAL, { amount: "5.00" }, key);
      await stored(w, "operational_voucher_requests", "op-text");
      expect((await send(OPERATIONAL, { amount: "5.00" }, key)).body).toBe("posted");
      expect(posted).toHaveLength(2);
    });
  });

  it("does not post again while the first attempt's outcome is unknown or its claim is unreadable", async () => {
    await withFactoryWorld(async (w) => {
      const { posted, send } = boundaryApp(w);
      const body = { amount: "10.00", clientRequestId: "op-2" };
      await send(OPERATIONAL, body);
      await stored(w, "operational_voucher_requests", "op-2");
      await w.q("UPDATE operational_voucher_requests SET state = 'processing' WHERE company_id = $1", [w.companyId]);
      const now = Date.now.bind(Date);
      let reads = 0;
      // Every look at the clock is five seconds later, so the wait for the first answer ends at once.
      const clock = vi.spyOn(Date, "now").mockImplementation(() => now() + 5_000 * reads++);
      const uncertain = await send(OPERATIONAL, body);
      clock.mockRestore();
      expect([uncertain.status, uncertain.body.code]).toEqual([409, "ACCOUNTING_REQUEST_OUTCOME_UNCERTAIN"]);
      const query = w.client.query.bind(w.client);
      const claimLost = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
        const text = typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text");
        return /FROM operational_voucher_requests/.test(String(text))
          ? Promise.resolve({ rows: [], rowCount: 0 })
          : Reflect.apply(query, w.client, args);
      });
      const unreadable = await send(OPERATIONAL, body);
      claimLost.mockRestore();
      expect([unreadable.status, unreadable.body.code]).toEqual([409, "ACCOUNTING_REQUEST_STATE_UNAVAILABLE"]);
      expect(posted).toHaveLength(1);
    });
  });

  it("refuses a voucher write without a selected company, and names no guard for an unnamed migration target", async () => {
    await withFactoryWorld(async (w) => {
      const signedOut = boundaryApp(w, null);
      expect((await signedOut.send(OPERATIONAL, { amount: "1.00" })).status).toBe(401);
      expect(signedOut.posted).toEqual([]);
      const { posted, send } = boundaryApp(w);
      expect((await send(MIGRATION, { amount: "2.00" })).status).toBe(201);
      expect(posted).toEqual([{ amount: "2.00" }]);
      expect(await w.q("SELECT id FROM voucher_path_request_guards WHERE company_id = $1", [w.companyId])).toEqual([]);
    });
  });

  it("passes a failed sign-in check on as an error, without posting", async () => {
    await withFactoryWorld(async (w) => {
      const { posted, send } = boundaryApp(w);
      const refused = vi.spyOn(w.client, "query").mockImplementation(() => Promise.reject(new Error("down")));
      const statuses = [await send(OPERATIONAL, { amount: "1.00" }), await send(PHASE5, { amount: "1.00" })];
      refused.mockRestore();
      expect(statuses.map((res) => res.status)).toEqual([500, 500]);
      expect(posted).toEqual([]);
    });
  });
});

describe("the voucher path boundary", () => {
  it("requires an identity, replays objects marked and lists unmarked, and refuses changed data", async () => {
    await withFactoryWorld(async (w) => {
      const { posted, send } = boundaryApp(w);
      const missing = await send(PHASE5, { amount: "3.00" }, NO_ID);
      expect([missing.status, missing.body.code]).toEqual([400, "ACCOUNTING_REQUEST_ID_REQUIRED"]);
      await send(PHASE5, { amount: "3.00", clientRequestId: "cn-1" });
      await stored(w, "voucher_path_request_guards", "cn-1");
      const again = await send(PHASE5, { amount: "3.00", clientRequestId: "cn-1" });
      expect([again.status, again.body]).toEqual([201, { voucherId: 1, replayed: true }]);
      const changed = await send(PHASE5, { amount: "4.00", clientRequestId: "cn-1" });
      expect([changed.status, changed.body.code]).toEqual([409, "POSTING_IDEMPOTENCY_CONFLICT"]);
      const key = { "x-idempotency-key": "cn-list", "x-answer": "list" };
      await send(PHASE5, { amount: "5.00" }, key);
      await stored(w, "voucher_path_request_guards", "cn-list");
      expect((await send(PHASE5, { amount: "5.00" }, key)).body).toEqual(["posted"]);
      expect(posted).toHaveLength(2);
    });
  });

  it("does not start the operation when its claim is refused or unreadable, and reports a lost answer as uncertain", async () => {
    await withFactoryWorld(async (w) => {
      const { posted, send } = boundaryApp(w);
      const body = { amount: "6.00", clientRequestId: "cn-2" };
      const query = w.client.query.bind(w.client);
      const answering = (statement: RegExp, answer: () => Promise<unknown>) =>
        vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
          const text = typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text");
          return statement.test(String(text)) ? answer() : Reflect.apply(query, w.client, args);
        });
      const down = answering(/INSERT INTO voucher_path_request_guards/, () => Promise.reject(new Error("down")));
      const unavailable = await send(PHASE5, body);
      down.mockRestore();
      expect([unavailable.status, unavailable.body.code]).toEqual([503, "ACCOUNTING_REQUEST_GUARD_UNAVAILABLE"]);
      const lost = answering(/voucher_path_request_guards/, () => Promise.resolve({ rows: [], rowCount: 0 }));
      const uncertain = await send(PHASE5, body);
      lost.mockRestore();
      expect([uncertain.status, uncertain.body.code]).toEqual([409, "ACCOUNTING_REQUEST_OUTCOME_UNCERTAIN"]);
      expect(posted).toEqual([]);
      const failed = vi.fn(() => Promise.reject(new Error("down")));
      const unstored = answering(/UPDATE voucher_path_request_guards/, failed);
      expect((await send(PHASE5, body)).status).toBe(201);
      await vi.waitFor(() => expect(failed).toHaveBeenCalled());
      unstored.mockRestore();
      // The claim stays open, so a retry can never run the posting a second time.
      expect(await w.q("SELECT state FROM voucher_path_request_guards WHERE company_id = $1", [w.companyId])).toEqual([
        { state: "processing" },
      ]);
      expect(posted).toHaveLength(1);
    });
  });
});
