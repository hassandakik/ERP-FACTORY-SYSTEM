// @vitest-environment node
/**
 * Standalone browser offline mode (Phases 13–14): the laptop's encrypted queue
 * and its delivery to the cloud.
 *
 * Queue: only vetted writes, sealed with the user's device key, isolated per
 * company and user, a double click saved once, edits only while the cloud
 * certainly has no receipt.
 * Delivery: synced only on a matching receipt; per-stream order; conflicts,
 * refusals, waiting, expired sessions, dropped connections and retries.
 */
import { defined } from "@shared/defined";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserDeviceKey, BrowserOperationRecord } from "../../client/src/lib/db";

const store = vi.hoisted(() => ({
  ops: new Map<string, BrowserOperationRecord>(),
  keys: new Map<string, BrowserDeviceKey>(),
  local: new Map<string, string>(),
  grant: null as Record<string, unknown> | null,
}));

vi.mock("../../client/src/lib/db", () => {
  const table = <T extends { id: string }>(map: Map<string, T>) => ({
    get: async (key: string) => (map.has(key) ? { ...map.get(key) } : undefined),
    put: async (row: T) => {
      map.set(row.id, { ...row });
    },
    add: async (row: T) => {
      if (map.has(row.id)) throw new Error("ConstraintError");
      map.set(row.id, { ...row });
    },
    bulkDelete: async (keys: string[]) => {
      for (const key of keys) map.delete(key);
    },
    where: () => ({
      equals: ([companyId, userId]: [number, string]) => ({
        toArray: async () =>
          [...map.values()]
            .filter(
              (row) => "companyId" in row && row.companyId === companyId && "userId" in row && row.userId === userId
            )
            .map((row) => ({ ...row })),
      }),
    }),
  });
  return {
    db: {
      transaction: async (...args: unknown[]) => (args[args.length - 1] as () => Promise<unknown>)(),
      offlineReadGrants: { get: async () => store.grant },
      offlineColdStartTickets: { put: async () => undefined },
      browserOperations: table(store.ops),
      browserDeviceKeys: table(store.keys),
    },
  };
});

vi.stubGlobal("localStorage", {
  getItem: (key: string) => store.local.get(key) ?? null,
  setItem: (key: string, value: string) => store.local.set(key, value),
  removeItem: (key: string) => store.local.delete(key),
});
vi.stubGlobal("window", { dispatchEvent: () => true });
vi.stubGlobal(
  "CustomEvent",
  class {
    constructor(public type: string) {}
  }
);

const actor = { companyId: 7, userId: "u-1" };
const otherUser = { companyId: 7, userId: "u-2" };
const adjust = { stockItemId: 5, locationId: 3, quantity: "4", type: "add" };

async function outbox() {
  return import("../../client/src/lib/offline/browserOutbox");
}
async function sync() {
  return import("../../client/src/lib/offline/browserSync");
}

type Reply = { status: number; body?: unknown } | Error;

/** A fake cloud: the session is `actor` unless told otherwise; operation replies are queued. */
function cloud(replies: Reply[], session = actor) {
  const sent: Array<Record<string, unknown>> = [];
  const headers: Headers[] = [];
  const transport = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/auth/me") return new Response(JSON.stringify({ id: session.userId }), { status: 200 });
    if (url === "/api/auth/session-company")
      return new Response(JSON.stringify({ companyId: session.companyId }), { status: 200 });
    if (url === "/api/csrf-token") return new Response(JSON.stringify({ csrfToken: "t" }), { status: 200 });
    sent.push(JSON.parse(String(init?.body)));
    headers.push(new Headers(init?.headers));
    const reply = replies.shift() ?? { status: 500 };
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status });
  });
  const fetchTransport: typeof fetch = transport;
  return { transport: fetchTransport, sent, headers };
}

function receipt(op: BrowserOperationRecord, extra: Record<string, unknown> = {}) {
  return {
    status: 200,
    body: {
      operationId: op.id,
      kind: op.kind,
      userId: op.userId,
      companyId: op.companyId,
      deviceId: op.deviceId,
      localRef: op.localRef,
      outcome: "cloud-applied",
      cloudRef: 91,
      businessDate: "2026-12-10",
      ...extra,
    },
  };
}

beforeEach(() => {
  store.ops.clear();
  store.keys.clear();
  store.local.clear();
  store.grant = null;
  vi.resetModules();
});

describe("Browser offline queue", () => {
  it("saves a vetted write sealed with the user's device key, with only a short label readable", async () => {
    const box = await outbox();
    const { record, duplicate } = await box.saveBrowserOperation(actor, "voucher.payment-receipt.v1", {
      voucherType: "Payment",
      voucherDate: "2026-11-09",
      paymentAccountType: "supplier",
      paymentAccountId: 4,
      entries: [{ accountType: "bank", accountId: 2, amount: "40" }],
      notes: "CONFIDENTIAL supplier note",
    });
    expect(duplicate).toBe(false);
    expect(record).toMatchObject({
      companyId: 7,
      userId: "u-1",
      state: "saved",
      stream: "payments",
      label: "Payment / Receipt",
    });
    expect(record.localRef).toBeGreaterThan(1_000_000_000);
    expect(JSON.stringify(store.ops.get(record.id))).not.toContain("CONFIDENTIAL");
    expect(await box.openBrowserOperation(actor, record)).toMatchObject({ notes: "CONFIDENTIAL supplier note" });
    expect(box.browserOperationStatus(record.state)).toBe("saved-locally");
  });

  it("refuses unsupported writes and credentials", async () => {
    const box = await outbox();
    await expect(box.saveBrowserOperation(actor, "factory.payroll.v1", {})).rejects.toThrow(
      "OFFLINE_WRITE_NOT_SUPPORTED"
    );
    await expect(
      box.saveBrowserOperation(actor, "stock.quick-adjust.v1", { ...adjust, managerPassword: "x" })
    ).rejects.toThrow("OFFLINE_UNSAFE_PAYLOAD");
  });

  it("keeps each user's records apart, and gives each its own device id and local references", async () => {
    const box = await outbox();
    const mine = (await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust)).record;
    const theirs = (await box.saveBrowserOperation(otherUser, "stock.quick-adjust.v1", adjust)).record;
    expect((await box.listBrowserOperations(actor)).map((row) => row.id)).toEqual([mine.id]);
    expect(mine.deviceId).not.toBe(theirs.deviceId);
    await expect(box.openBrowserOperation(otherUser, mine)).rejects.toThrow("OFFLINE_RECORD_NOT_YOURS");
  });

  it("saves a double click once", async () => {
    const box = await outbox();
    const first = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust, 1_000);
    const second = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust, 5_000);
    expect(second).toMatchObject({ duplicate: true, record: { id: first.record.id } });
    const later = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust, 1_000 + 3 * 60 * 1000);
    expect(later.duplicate).toBe(false);
  });

  it("lets a record be edited until it may have reached the cloud", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const edited = await box.editBrowserOperation(actor, record.id, { ...adjust, quantity: "6" });
    expect(edited.id).toBe(record.id);
    expect(edited.localRef).toBe(record.localRef);
    expect(await box.openBrowserOperation(actor, edited)).toMatchObject({ quantity: "6" });
    await box.updateBrowserOperation(actor, record.id, { state: "pending", attempts: 1 });
    await expect(box.editBrowserOperation(actor, record.id, adjust)).rejects.toThrow("OFFLINE_RECORD_ALREADY_SENT");
  });
});

describe("Browser offline delivery", () => {
  beforeEach(async () => {
    const [company, cache] = await Promise.all([
      import("../../client/src/lib/companyCacheScope"),
      import("../../client/src/lib/offline/offlineReadCache"),
    ]);
    company.activateCompanyCacheScope(actor.companyId);
    cache.activateVerifiedOfflineReadScope(actor);
  });

  it("marks a record synced only on a receipt naming this operation, and sends the session's records only", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    await box.saveBrowserOperation(otherUser, "stock.quick-adjust.v1", adjust);
    const fake = cloud([receipt(record)]);
    const summary = await (await sync()).syncBrowserOperations(fake.transport);
    expect(summary).toMatchObject({ synced: 1, stopped: null });
    expect(fake.sent).toHaveLength(1);
    expect(fake.headers[0].get("X-Idempotency-Key")).toBe(record.id);
    expect(fake.headers[0].get("X-Offline-Company-Id")).toBe("7");
    expect(fake.headers[0].get("X-Offline-User-Id")).toBe("u-1");
    expect(fake.sent[0]).toMatchObject({
      operationId: record.id,
      deviceId: record.deviceId,
      localRef: record.localRef,
    });
    expect(await box.getBrowserOperation(actor, record.id)).toMatchObject({ state: "synced", cloudRef: 91 });
  });

  it("signals the POS stock refresh only after a matching committed sale receipt", async () => {
    const box = await outbox();
    const input = { locationId: 3, cashAccountId: 1, items: [{ stockItemId: 5, quantity: 1, rate: 25 }] };
    const { record } = await box.saveBrowserOperation(actor, "pos.sale.v1", input);
    const signal = vi.spyOn(window, "dispatchEvent");
    try {
      signal.mockClear();
      await (await sync()).syncBrowserOperations(cloud([receipt(record)]).transport);
      expect(signal.mock.calls.some(([event]) => event.type === "erp:browser-pos-sale-synced")).toBe(true);
    } finally {
      signal.mockRestore();
    }
  });

  it("never treats an unrelated 2xx as proof", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const fake = cloud([{ status: 200, body: { ok: true } }]);
    await (await sync()).syncBrowserOperations(fake.transport);
    expect(await box.getBrowserOperation(actor, record.id)).toMatchObject({
      state: "needs_review",
      lastError: "OFFLINE_RECEIPT_UNVERIFIED",
    });
  });

  it("holds a conflict, keeps later records of that stream back, and lets other streams through", async () => {
    const box = await outbox();
    const first = (await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust, 1)).record;
    const second = (await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", { ...adjust, quantity: "9" }, 2))
      .record;
    const sale = (
      await box.saveBrowserOperation(
        actor,
        "pos.sale.v1",
        { locationId: 3, cashAccountId: 8, items: [{ stockItemId: 5, quantity: 1, rate: 2 }] },
        3
      )
    ).record;
    const fake = cloud([
      { status: 409, body: { code: "PHASE9_STOCK_WOULD_GO_NEGATIVE", overridable: true } },
      receipt(sale),
    ]);
    const summary = await (await sync()).syncBrowserOperations(fake.transport);
    expect(summary).toMatchObject({ conflicts: 1, synced: 1 });
    expect(fake.sent.map((body) => body.operationId)).toEqual([first.id, sale.id]);
    expect(await box.getBrowserOperation(actor, first.id)).toMatchObject({
      state: "conflict",
      conflictCode: "PHASE9_STOCK_WOULD_GO_NEGATIVE",
      conflictOverridable: true,
    });
    expect((await box.getBrowserOperation(actor, second.id))?.state).toBe("saved");
  });

  it("sends an approved conflict with its code, and records a discard with the cloud", async () => {
    const box = await outbox();
    const held = (await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust)).record;
    await box.updateBrowserOperation(actor, held.id, {
      state: "conflict",
      attempts: 1,
      conflictCode: "PHASE9_STOCK_WOULD_GO_NEGATIVE",
      conflictOverridable: true,
    });
    const engine = await sync();
    await engine.approveBrowserOperation(actor, held.id);
    const fake = cloud([receipt(held)]);
    await engine.syncBrowserOperations(fake.transport);
    expect(fake.sent[0].override).toBe("PHASE9_STOCK_WOULD_GO_NEGATIVE");

    const other = (await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", { ...adjust, quantity: "2" })).record;
    await box.updateBrowserOperation(actor, other.id, { state: "rejected", attempts: 1 });
    const discard = cloud([receipt(other, { outcome: "rejected-conflict", cloudRef: null, businessDate: null })]);
    expect(await engine.discardBrowserOperation(actor, other.id, discard.transport)).toBe("discarded");
    expect((await box.getBrowserOperation(actor, other.id))?.state).toBe("discarded");
    expect(discard.headers[0].get("X-Idempotency-Key")).toBe(other.id);
    expect(discard.headers[0].get("X-Offline-Company-Id")).toBe("7");
    expect(discard.headers[0].get("X-Offline-User-Id")).toBe("u-1");
  });

  it("waits for an earlier record, retries server failures with backoff, and stops on a dropped connection or expired session", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const engine = await sync();

    await engine.syncBrowserOperations(
      cloud([{ status: 202, body: { code: "PHASE9_STOCK_ITEM_NOT_YET_SYNCED" } }]).transport
    );
    let row = await box.getBrowserOperation(actor, record.id);
    expect(row).toMatchObject({ state: "waiting", attempts: 1 });
    expect(defined(row, "row").nextAttemptAt).toBeGreaterThan(Date.now());

    await box.updateBrowserOperation(actor, record.id, { nextAttemptAt: 0 });
    expect((await engine.syncBrowserOperations(cloud([new TypeError("Failed to fetch")]).transport)).stopped).toBe(
      "offline"
    );
    row = await box.getBrowserOperation(actor, record.id);
    expect(row).toMatchObject({ state: "pending", attempts: 2, lastError: "OFFLINE_CONNECTION_LOST" });

    await box.updateBrowserOperation(actor, record.id, { nextAttemptAt: 0 });
    expect((await engine.syncBrowserOperations(cloud([{ status: 401 }]).transport)).stopped).toBe("signed-out");
    expect((await box.getBrowserOperation(actor, record.id))?.lastError).toBe("OFFLINE_SIGN_IN_REQUIRED");
  });

  it.each([
    { companyId: 8 },
    { userId: "u-2" },
    { deviceId: "another-device" },
    { localRef: 2 },
    { cloudRef: 0 },
    { cloudRef: "91" },
    { cloudRef: null },
    { outcome: "rejected-conflict" },
    { businessDate: undefined },
    { businessDate: null },
    { businessDate: "2026-02-30" },
    { businessDate: "2026-12-10T00:00:00Z" },
    { outcome: "rejected-conflict", cloudRef: null },
  ])("requires the exact scoped receipt for %o", async (extra) => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const fake = cloud([receipt(record, extra)]);
    await (await sync()).syncBrowserOperations(fake.transport);
    expect(await box.getBrowserOperation(actor, record.id)).toMatchObject({
      state: "needs_review",
      lastError: "OFFLINE_RECEIPT_UNVERIFIED",
      cloudRef: null,
    });
  });

  it("holds a stream after a waiting response and after a malformed success", async () => {
    const box = await outbox();
    const first = (await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust, 1)).record;
    const next = (await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", { ...adjust, quantity: "7" }, 2))
      .record;
    const engine = await sync();
    const waiting = cloud([{ status: 202, body: { code: "PHASE9_STOCK_ITEM_NOT_YET_SYNCED" } }, receipt(next)]);
    await engine.syncBrowserOperations(waiting.transport);
    expect(waiting.sent.map((body) => body.operationId)).toEqual([first.id]);
    await engine.retryBrowserOperation(actor, first.id);
    const malformed = cloud([{ status: 201, body: {} }, receipt(next)]);
    await engine.syncBrowserOperations(malformed.transport);
    expect(malformed.sent.map((body) => body.operationId)).toEqual([first.id]);
    expect((await box.getBrowserOperation(actor, next.id))?.state).toBe("saved");
  });

  it("can retry an uncertain response without changing the original operation id", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const engine = await sync();
    const fake = cloud([new TypeError("timeout"), receipt(record, { outcome: "already-present" })]);
    await engine.syncBrowserOperations(fake.transport);
    await engine.retryBrowserOperation(actor, record.id);
    await engine.syncBrowserOperations(fake.transport);
    expect(fake.sent.map((body) => body.operationId)).toEqual([record.id, record.id]);
    expect(await box.getBrowserOperation(actor, record.id)).toMatchObject({ state: "synced", cloudRef: 91 });
  });

  it("blocks all delivery and local actions from a read-only restart", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const engine = await sync();
    const fake = cloud([receipt(record)]);
    const cold = await import("../../client/src/lib/offline/coldStartState");
    cold.setColdStartReadOnlyUntil(Date.now() + 60_000);
    await engine.syncBrowserOperations(fake.transport);
    expect(await engine.discardBrowserOperation(actor, record.id, fake.transport)).toBe("needs-review");
    expect((await box.getBrowserOperation(actor, record.id))?.state).toBe("saved");
    await box.updateBrowserOperation(actor, record.id, {
      state: "conflict",
      attempts: 1,
      conflictCode: "PHASE9_STOCK_WOULD_GO_NEGATIVE",
      conflictOverridable: true,
    });
    await engine.retryBrowserOperation(actor, record.id);
    await engine.approveBrowserOperation(actor, record.id);
    expect((await box.getBrowserOperation(actor, record.id))?.state).toBe("conflict");
    expect(fake.transport).not.toHaveBeenCalled();
  });

  it("a session mismatch pauses delivery without inventing an overridable conflict", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const fake = cloud([{ status: 409, body: { code: "OFFLINE_SCOPE_MISMATCH", overridable: true } }]);
    expect((await (await sync()).syncBrowserOperations(fake.transport)).stopped).toBe("signed-out");
    expect(await box.getBrowserOperation(actor, record.id)).toMatchObject({
      state: "pending",
      conflictCode: null,
      conflictOverridable: false,
    });
  });

  it("cannot send after switching away and back while requesting a token", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const company = await import("../../client/src/lib/companyCacheScope");
    const fake = cloud([receipt(record)]);
    await (
      await sync()
    ).syncBrowserOperations(async (url, init) => {
      if (url === "/api/csrf-token") {
        company.activateCompanyCacheScope(8);
        company.activateCompanyCacheScope(7);
      }
      return fake.transport(url, init);
    });
    expect(fake.sent).toEqual([]);
    expect((await box.getBrowserOperation(actor, record.id))?.state).toBe("saved");
  });

  it("ignores an old lease response and cannot release the stream on its evidence", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust, 1);
    await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", { ...adjust, quantity: "9" }, 2);
    const engine = await sync();
    const fake = cloud([receipt(record)]);
    const summary = await engine.syncBrowserOperations(async (url, init) => {
      if (url === "/api/offline/browser-sync/operations") {
        expect(await engine.discardBrowserOperation(actor, record.id, fake.transport)).toBe("busy");
        await engine.retryBrowserOperation(actor, record.id);
        expect((await box.getBrowserOperation(actor, record.id))?.state).toBe("sending");
        await box.updateBrowserOperation(actor, record.id, { state: "conflict", attempts: 2 });
      }
      return fake.transport(url, init);
    });
    expect(summary.synced).toBe(0);
    expect(fake.sent).toHaveLength(1);
    expect((await box.getBrowserOperation(actor, record.id))?.state).toBe("conflict");
  });

  it("a stale review cannot approve, retry or discard a newer decision", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const held = await box.updateBrowserOperation(actor, record.id, {
      state: "conflict",
      attempts: 1,
      conflictCode: "PHASE9_STOCK_WOULD_GO_NEGATIVE",
      conflictOverridable: true,
    });
    const newer = await box.updateBrowserOperation(actor, record.id, { attempts: 2 });
    const engine = await sync();
    const fake = cloud([]);
    const heldRecord = defined(held, "held");
    await engine.approveBrowserOperation(actor, record.id, heldRecord);
    await engine.retryBrowserOperation(actor, record.id, heldRecord);
    expect(await engine.discardBrowserOperation(actor, record.id, fake.transport, heldRecord)).toBe("busy");
    expect(fake.sent).toHaveLength(0);
    expect(await box.getBrowserOperation(actor, record.id)).toEqual(newer);
  });

  it("a lost discard acknowledgement never turns into a posting or false success", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    await box.updateBrowserOperation(actor, record.id, { state: "conflict", attempts: 1 });
    const fake = cloud([new Error("timeout"), receipt(record, { userId: "u-2" }), receipt(record)]);
    const engine = await sync();
    expect(await engine.discardBrowserOperation(actor, record.id, fake.transport)).toBe("needs-connection");
    await engine.retryBrowserOperation(actor, record.id);
    await engine.syncBrowserOperations(fake.transport);
    expect(fake.sent).toHaveLength(1);
    expect(await engine.discardBrowserOperation(actor, record.id, fake.transport)).toBe("needs-review");
    expect(await box.getBrowserOperation(actor, record.id)).toMatchObject({
      state: "needs_review",
      lastError: "OFFLINE_DISCARD_PENDING",
    });
    expect(await engine.discardBrowserOperation(actor, record.id, fake.transport)).toBe("already-applied");
    expect(await box.getBrowserOperation(actor, record.id)).toMatchObject({ state: "synced", cloudRef: 91 });
  });

  it("quarantines legacy entries, permitting only a known unsent local discard", async () => {
    const box = await outbox();
    const { record } = await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const legacyRecord = { ...record, sealed: "legacy" };
    store.ops.set(record.id, legacyRecord);
    const fake = cloud([receipt(record)]);
    const engine = await sync();
    await engine.syncBrowserOperations(fake.transport);
    await engine.retryBrowserOperation(actor, record.id);
    expect(await box.getBrowserOperation(actor, record.id)).toMatchObject({
      state: "needs_review",
      lastError: "OFFLINE_UNSENT_LEGACY",
    });
    expect(await engine.discardBrowserOperation(actor, record.id, fake.transport)).toBe("discarded");
    expect(fake.sent).toEqual([]);
  });

  it("does not send while paused, or when another user is signed in", async () => {
    const box = await outbox();
    await box.saveBrowserOperation(actor, "stock.quick-adjust.v1", adjust);
    const engine = await sync();
    engine.setBrowserSyncPaused(actor, true);
    const paused = cloud([]);
    expect((await engine.syncBrowserOperations(paused.transport)).stopped).toBe("paused");
    expect(paused.sent).toHaveLength(0);
    engine.setBrowserSyncPaused(actor, false);
    const someoneElse = cloud([], otherUser);
    expect((await engine.syncBrowserOperations(someoneElse.transport)).synced).toBe(0);
    expect(someoneElse.sent).toHaveLength(0);
  });
});

describe("Capture when offline", () => {
  it("requires verified preparation before saving and gives the reason for unsupported routes", async () => {
    const { captureOfflineWrite } = await import("../../client/src/lib/offline/browserCapture");
    await expect(captureOfflineWrite(actor, "POST", "/api/inventory/quick-adjust", adjust)).rejects.toThrow(
      "OFFLINE_ACTOR_NOT_PREPARED"
    );
    expect(store.ops.size).toBe(0);
    await expect(captureOfflineWrite(actor, "PUT", "/api/vouchers/12", {})).rejects.toMatchObject({
      name: "OfflineUnavailable",
    });
    await expect(captureOfflineWrite(actor, "POST", "/api/factory/pressing-machines/confirm", {})).rejects.toThrow(
      /pressing scan/
    );
    await expect(captureOfflineWrite(null, "POST", "/api/inventory/quick-adjust", adjust)).rejects.toThrow(
      "OFFLINE_ACTOR_NOT_PREPARED"
    );
  });

  it("queues only for a verified, unlocked company and never from a reopened viewer", async () => {
    const [company, cache, encryption, capture, connectivity, cold, policy, transaction] = await Promise.all([
      import("../../client/src/lib/companyCacheScope"),
      import("../../client/src/lib/offline/offlineReadCache"),
      import("../../client/src/lib/offline/secureSnapshotVault"),
      import("../../client/src/lib/offline/browserCapture"),
      import("../../client/src/lib/offline/connectivityState"),
      import("../../client/src/lib/offline/coldStartState"),
      import("../../client/src/lib/offline/offlineReadCacheFindColdStartTicket"),
      import("../../client/src/lib/offline/browserTransactionScope"),
    ]);
    const user = { id: actor.userId, currentRole: "Admin", active: true };
    const responses: Record<string, unknown> = {
      "/api/auth/me": user,
      "/api/auth/session-company": { companyId: actor.companyId },
      "/api/user/companies": [{ ...actor, role: "Admin", companyType: "erp", companyActive: true }],
    };
    const previous = globalThis.fetch;
    const network = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json(responses[String(input)])
    );
    globalThis.fetch = network;
    try {
      company.activateCompanyCacheScope(actor.companyId);
      company.rememberVerifiedServerCompanyRevision(actor.companyId, "company1");
      expect(await cache.verifyOfflineReadScope(actor.companyId)).toEqual(actor);
      const secret = "offline-test-passphrase";
      const key = await encryption.deriveOfflineVaultKey(secret);
      const preparedAt = Date.now();
      const expiresAt = preparedAt + 60_000;
      store.grant = {
        ...actor,
        status: "ready",
        preparedAt,
        expiresAt,
        completed: 1,
        total: 1,
        protection: encryption.OFFLINE_VAULT_SCHEME,
        vaultSalt: key.salt,
        vaultCheck: await encryption.sealOfflineVaultBody(
          policy.VAULT_CHECK_VALUE,
          key,
          encryption.vaultCheckScope(actor, preparedAt, expiresAt)
        ),
      };
      expect(await cache.unlockVerifiedOfflineReadVault(secret)).toBe(true);
      connectivity.setKnownOffline(true);
      network.mockClear();
      const captureAdjust = () =>
        capture.captureOfflineWriteForSignedInUser(user, "POST", "/api/inventory/quick-adjust", {
          ...adjust,
          targetCompanyId: undefined,
        });
      await expect(captureAdjust()).rejects.toMatchObject({ name: "OfflineQueued", duplicate: false });
      await expect(captureAdjust()).rejects.toMatchObject({ name: "OfflineQueued", duplicate: true });
      expect(capture.offlineCaptureActor({ id: "other" })).toBeNull();
      for (const path of [
        "/api/inventory/quick-adjust?targetCompanyId=8",
        "https://example.org/api/inventory/quick-adjust",
      ]) {
        await expect(capture.captureOfflineWrite(actor, "POST", path, adjust)).rejects.toMatchObject({
          name: "OfflineUnavailable",
        });
      }
      const exit = cold.enterSavedWorkspace();
      try {
        await expect(captureAdjust()).rejects.toThrow("OFFLINE_COLD_START_READ_ONLY");
        expect((await (await sync()).syncBrowserOperations()).stopped).toBe("signed-out");
      } finally {
        exit();
      }
      const check = await transaction.prepareBrowserWrite(actor, "stock.quick-adjust.v1", adjust);
      company.beginCompanyCacheTransition();
      company.activateCompanyCacheScope(9);
      expect(() => check()).toThrow();
      expect(capture.offlineCaptureActor(user)).toBeNull();
      expect(store.ops.size).toBe(1);
      expect(network).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = previous;
      connectivity.setKnownOffline(false);
      cache.revokeOfflineReadScope();
      company._testOnly_resetCompanyCacheScope();
    }
  });

  it("cannot infer a trusted actor from a local company selection", async () => {
    const { captureOfflineWriteForSignedInUser, offlineCaptureActor } =
      await import("../../client/src/lib/offline/browserCapture");
    localStorage.setItem("selectedCompanyId", "7");
    expect(offlineCaptureActor({ id: "u-9" })).toBeNull();
    expect(offlineCaptureActor(null)).toBeNull();
    expect(offlineCaptureActor(undefined)).toBeNull();
    localStorage.setItem("selectedCompanyId", "none");
    expect(offlineCaptureActor({ id: "u-9" })).toBeNull();
    localStorage.removeItem("selectedCompanyId");
    expect(offlineCaptureActor({ id: "u-9" })).toBeNull();
    await expect(
      captureOfflineWriteForSignedInUser({ id: "u-9" }, "POST", "/api/inventory/quick-adjust", adjust)
    ).rejects.toThrow("OFFLINE_ACTOR_NOT_PREPARED");
  });
});
