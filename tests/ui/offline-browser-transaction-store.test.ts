// @vitest-environment node
import { defined } from "@shared/defined";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserDeviceKey, BrowserOperationRecord } from "../../client/src/lib/db";
import {
  browserDeviceKey,
  editBrowserOperation,
  getBrowserOperation,
  listBrowserOperations,
  openBrowserOperation,
  saveBrowserOperation,
  updateBrowserOperation,
} from "../../client/src/lib/offline/browserOutbox";

// Serialize read/write transactions as IndexedDB does. WebCrypto remains real,
// so concurrent calls still interleave before an append or revision check.
const store = vi.hoisted(() => ({
  rows: new Map<string, BrowserOperationRecord>(),
  keys: new Map<string, BrowserDeviceKey>(),
  tail: Promise.resolve(),
  writing: false,
}));

beforeEach(async () => {
  function table<T extends { id: string }>(map: Map<string, T>) {
    return {
      get: async (id: string) => structuredClone(map.get(id)),
      put: async (value: T) => {
        map.set(value.id, structuredClone(value));
      },
      add: async (value: T) => {
        if (map.has(value.id)) throw new Error("ConstraintError");
        map.set(value.id, structuredClone(value));
      },
    };
  }
  const db = await import("../../client/src/lib/db");
  vi.spyOn(db, "db", "get").mockImplementation(
    vi.fn().mockReturnValue({
      browserDeviceKeys: table(store.keys),
      browserOperations: {
        ...table(store.rows),
        where: () => ({
          equals: ([companyId, userId]: [number, string]) => ({
            toArray: async () =>
              structuredClone(
                [...store.rows.values()].filter((row) => row.companyId === companyId && row.userId === userId)
              ),
          }),
        }),
      },
      transaction: (...args: unknown[]) => {
        const execute = args.at(-1) as () => Promise<unknown>;
        const next = store.tail.then(async () => {
          store.writing = true;
          try {
            return await execute();
          } finally {
            store.writing = false;
          }
        });
        store.tail = next.then(
          () => undefined,
          () => undefined
        );
        return next;
      },
    })
  );
});

const actor = { companyId: 7, userId: "u-1" };
const kind = "stock.quick-adjust.v1";
const adjustment = { type: "add", stockItemId: 5, locationId: 3, quantity: "4" };
const sale = () => ({
  clientSaleId: crypto.randomUUID(),
  locationId: 3,
  cashAccountId: 8,
  items: [{ stockItemId: 5, quantity: 1, rate: 2 }],
});

beforeEach(() => {
  store.rows.clear();
  store.keys.clear();
});

describe("Offline transaction storage", () => {
  it("coalesces concurrent saves with reordered keys and consumes only one local reference", async () => {
    const first = {
      voucherType: "Payment",
      voucherDate: "2026-11-09",
      paymentAccountType: "supplier",
      paymentAccountId: 4,
      entries: [{ accountType: "bank", accountId: 2, amount: "324.75" }],
      notes: "confidential note",
    };
    const second = { ...first, entries: [{ amount: "324.75", accountId: 2, accountType: "bank" }] };
    const pair = await Promise.all(
      [first, second].map((input) => saveBrowserOperation(actor, "voucher.payment-receipt.v1", input))
    );
    expect(pair.filter(({ duplicate }) => !duplicate)).toHaveLength(1);
    expect(pair[0].record.id).toBe(pair[1].record.id);
    expect(store.rows.size).toBe(1);
    const row = pair[0].record;
    expect(JSON.stringify(row)).not.toMatch(/324\.75|confidential/);
    const device = await browserDeviceKey(actor);
    expect(device.nextLocalRef).toBe(row.localRef + 1);
    expect(device.key.extractable).toBe(false);
    expect(device.fingerprintKey.extractable).toBe(false);
    expect(await openBrowserOperation(actor, row, { forDelivery: true })).toEqual(first);
  });

  it("seals each distinct concurrent operation against a unique local reference", async () => {
    const writes = [1, 2, 3].map((quantity) => saveBrowserOperation(actor, kind, { ...adjustment, quantity }));
    const results = await Promise.all(writes);
    expect(new Set(results.map(({ record }) => record.localRef)).size).toBe(3);
    for (const [index, saved] of results.entries()) {
      expect(await openBrowserOperation(actor, saved.record)).toMatchObject({ quantity: index + 1 });
    }
  });

  it("uses the authenticated scope at commit time, after the caller's data has been copied", async () => {
    await browserDeviceKey(actor);
    const guard = () => {
      if (store.writing) throw new Error("company changed");
    };
    await expect(saveBrowserOperation(actor, kind, adjustment, Date.now(), guard)).rejects.toThrow("company changed");
    expect(await listBrowserOperations(actor)).toEqual([]);
    const input = { ...adjustment };
    const saving = saveBrowserOperation(actor, kind, input);
    input.quantity = "55";
    const { record } = await saving;
    expect(await openBrowserOperation(actor, record)).toEqual(adjustment);
    await expect(editBrowserOperation(actor, record.id, input, guard)).rejects.toThrow("company changed");
    expect(await getBrowserOperation(actor, record.id)).toEqual(record);
    expect(await updateBrowserOperation(actor, record.id, { state: "sending" }, record, () => false)).toBeNull();
  });

  it("rejects altered metadata, ciphertext substitution, downgrade and cross-company access", async () => {
    const { record } = await saveBrowserOperation(actor, kind, adjustment);
    const other = (await saveBrowserOperation(actor, kind, { ...adjustment, quantity: "5" })).record;
    const changes = [
      { id: crypto.randomUUID() },
      { deviceId: crypto.randomUUID() },
      { localRef: other.localRef },
      { createdAt: 0 },
      { capturedAt: new Date(0).toISOString() },
      { stream: "payments" },
      { kind: "stock.transfer.v1" },
      { inputHash: other.inputHash },
      { sealed: record.sealed.slice(3) },
      { iv: other.iv, sealed: other.sealed, inputHash: other.inputHash },
    ];
    for (const change of changes) {
      await expect(openBrowserOperation(actor, { ...record, ...change })).rejects.toThrow();
    }
    await expect(openBrowserOperation({ ...actor, companyId: 8 }, record)).rejects.toThrow("OFFLINE_RECORD_NOT_YOURS");
    await expect(updateBrowserOperation(actor, record.id, { localRef: other.localRef })).rejects.toThrow();
  });

  it("holds a stale editor or lease response without resurrecting a terminal operation", async () => {
    const { record } = await saveBrowserOperation(actor, kind, adjustment);
    const edited = await editBrowserOperation(actor, record.id, { ...adjustment, quantity: 5 }, undefined, record);
    expect(edited.updatedAt).toBeGreaterThan(record.updatedAt);
    await expect(editBrowserOperation(actor, record.id, adjustment, undefined, record)).rejects.toThrow(
      "OFFLINE_RECORD_CHANGED"
    );
    expect(await updateBrowserOperation(actor, record.id, { state: "sending" }, record)).toBeNull();
    const lease = await updateBrowserOperation(actor, record.id, { state: "sending" }, edited);
    const pending = await updateBrowserOperation(actor, record.id, { state: "pending" }, defined(lease, "lease"));
    await expect(editBrowserOperation(actor, record.id, adjustment)).rejects.toThrow("OFFLINE_RECORD_ALREADY_SENT");
    expect(await updateBrowserOperation(actor, record.id, { state: "synced" }, defined(lease, "lease"))).toBeNull();
    const finished = await updateBrowserOperation(actor, record.id, { state: "synced" }, defined(pending, "pending"));
    expect(
      await updateBrowserOperation(actor, record.id, { state: "pending" }, defined(finished, "finished"))
    ).toBeNull();
    expect((await getBrowserOperation(actor, record.id))?.state).toBe("synced");
  });

  it("preserves POS cart identity after the double-click window and never overwrites another actor", async () => {
    const input = sale();
    const { record } = await saveBrowserOperation(actor, "pos.sale.v1", input, 1);
    expect(record.id).toBe(input.clientSaleId);
    await expect(editBrowserOperation(actor, record.id, sale())).rejects.toThrow("OFFLINE_BROWSER_DIVERGENT_REPLAY");
    await updateBrowserOperation(actor, record.id, { state: "synced" }, record);
    expect(await saveBrowserOperation(actor, "pos.sale.v1", input, 300_000)).toMatchObject({
      duplicate: true,
      record: { id: record.id, state: "synced" },
    });
    await expect(saveBrowserOperation(actor, "pos.sale.v1", { ...input, locationId: 9 })).rejects.toThrow(
      "OFFLINE_BROWSER_DIVERGENT_REPLAY"
    );
    await expect(saveBrowserOperation({ ...actor, companyId: 8 }, "pos.sale.v1", input)).rejects.toThrow(
      "OFFLINE_BROWSER_DIVERGENT_REPLAY"
    );
    expect(store.rows.size).toBe(1);
  });

  it("keeps v1 records readable for recovery but refuses automatic delivery or editing", async () => {
    const { record } = await saveBrowserOperation(actor, kind, adjustment);
    const device = await browserDeviceKey(actor);
    const encoder = new TextEncoder();
    const json = JSON.stringify(adjustment);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, device.key, encoder.encode(json));
    const hash = await crypto.subtle.digest("SHA-256", encoder.encode(kind + "\n" + json));
    const legacy = {
      ...record,
      iv: Buffer.from(iv).toString("base64"),
      sealed: Buffer.from(cipher).toString("base64"),
      inputHash: Buffer.from(hash).toString("base64"),
    };
    store.rows.set(record.id, legacy);
    expect(await openBrowserOperation(actor, legacy)).toEqual(adjustment);
    await expect(openBrowserOperation(actor, legacy, { forDelivery: true })).rejects.toThrow("OFFLINE_RECORD_LEGACY");
    await expect(editBrowserOperation(actor, record.id, adjustment)).rejects.toThrow("OFFLINE_RECORD_ALREADY_SENT");
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
