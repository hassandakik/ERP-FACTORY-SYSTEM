import { describe, expect, it } from "vitest";
import {
  OFFLINE_UNAVAILABLE_CATEGORIES,
  SUPPORTED_OFFLINE_WRITES,
  offlineAvailability,
  supportedOfflineKind,
  supportedOfflineWrite,
} from "@/lib/offline/offlineCoverage";
import { formatNumber } from "@/lib/format/numbers";

describe("reviewed offline writes", () => {
  it("has unique capture routes and kinds and refuses all other HTTP methods", () => {
    expect(new Set(SUPPORTED_OFFLINE_WRITES.map((write) => write.path)).size).toBe(SUPPORTED_OFFLINE_WRITES.length);
    expect(new Set(SUPPORTED_OFFLINE_WRITES.map((write) => write.kind)).size).toBe(SUPPORTED_OFFLINE_WRITES.length);
    for (const write of SUPPORTED_OFFLINE_WRITES) {
      expect(supportedOfflineKind(write.kind)).toBe(write);
      expect(supportedOfflineWrite("post", write.path)).toBe(write);
      expect(offlineAvailability("POST", write.path)).toEqual({ available: true, category: null, reason: null });
      for (const method of ["GET", "PATCH", "DELETE"]) {
        expect(supportedOfflineWrite(method, write.path)).toBeNull();
        expect(offlineAvailability(method, write.path).available).toBe(false);
      }
    }
    expect(supportedOfflineKind("unreviewed")).toBeNull();
  });

  it("shows safe labels without including notes or customer data", () => {
    const cases: Record<string, [Record<string, unknown>, string]> = {
      "voucher.payment-receipt.v1": [
        { voucherType: "Receipt", entries: [{ amount: "12.5" }, { amount: 3 }, null] },
        `Receipt ${formatNumber(15.5)}`,
      ],
      "voucher.journal.v1": [{ entries: [{}, {}] }, "2 line(s)"],
      "customer.create.v1": [{ name: "private" }, "New customer"],
      "supplier.create.v1": [{ name: "private" }, "New supplier"],
      "properties.rent-receipt.v1": [{ notes: "private" }, "Properties rent receipt"],
      "receiving.container-offload.v1": [{ notes: "private" }, "Container offload"],
      "factory.request.v1": [{ notes: "private" }, "Factory scan"],
      "stock.quick-adjust.v1": [{ type: "subtract", quantity: 12 }, `Remove ${formatNumber(12)}`],
      "stock.transfer.v1": [{ items: [{}, {}] }, "2 line(s)"],
      "stock.item-create.v1": [{ code: "X".repeat(60) }, "X".repeat(50)],
      "pos.sale.v1": [
        {
          items: [
            { quantity: 2, rate: 3 },
            { quantity: 1, rate: 5 },
            { quantity: "bad", rate: 3 },
            { quantity: 3, rate: "bad" },
          ],
        },
        `4 line(s) · ${formatNumber(11)}`,
      ],
    };
    expect(Object.keys(cases).sort()).toEqual(SUPPORTED_OFFLINE_WRITES.map((write) => write.kind).sort());
    for (const write of SUPPORTED_OFFLINE_WRITES) {
      const [input, expected] = cases[write.kind];
      expect(write.label({ ...input, notes: "private" })).toBe(expected);
    }
  });

  it("handles incomplete payload summaries without claiming a valid transaction", () => {
    expect(supportedOfflineKind("voucher.payment-receipt.v1")?.label({})).toBe("Payment");
    expect(supportedOfflineKind("stock.transfer.v1")?.label({ items: null })).toBe("0 line(s)");
    expect(supportedOfflineKind("stock.item-create.v1")?.label({})).toBe("");
    expect(supportedOfflineKind("pos.sale.v1")?.label({})).toBe(`0 line(s) · ${formatNumber(0)}`);
    expect(supportedOfflineKind("stock.quick-adjust.v1")?.label({ quantity: "invalid" })).toBe("Add ");
    expect(supportedOfflineKind("stock.quick-adjust.v1")?.label({ type: "add", quantity: 4 })).toBe(
      `Add ${formatNumber(4)}`,
    );
  });

  it.each([
    ["POST", "/api/auth/login", "credentials"],
    ["POST", "/api/factory/pressing/scan", "pressing"],
    ["POST", "/api/files/new", "files"],
    ["POST", "/api/vouchers/12/attachments", "files"],
    ["POST", "/api/vouchers/upload", "files"],
    ["POST", "/api/whatsapp/send", "integration"],
    ["POST", "/api/roles/new", "administration"],
    ["POST", "/api/payroll/run", "back-office"],
    ["POST", "/api/factory/payroll/run", "back-office"],
    ["PATCH", "/api/stock-items/1", "existing-record"],
    ["POST", "/api/unreviewed", "not-reviewed"],
  ])("explains why %s %s must wait", (method, path, category) => {
    expect(OFFLINE_UNAVAILABLE_CATEGORIES).toContain(category);
    expect(offlineAvailability(method, path)).toMatchObject({ available: false, category, reason: expect.any(String) });
  });
});
