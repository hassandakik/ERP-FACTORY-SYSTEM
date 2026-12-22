import { describe, expect, it } from "vitest";
import {
  OFFLINE_UNAVAILABLE_CATEGORIES,
  SUPPORTED_OFFLINE_WRITES,
  offlineAvailability,
  supportedOfflineKind,
  supportedOfflineWrite,
} from "@/lib/offline/offlineCoverage";
import { defined } from "@shared/defined";

function label(kind: string, input: Record<string, unknown>): string {
  return defined(supportedOfflineKind(kind), `the ${kind} write`).label(input);
}

describe("offline write catalog", () => {
  it("lists each supported write once, by kind and by method and path", () => {
    const kinds = SUPPORTED_OFFLINE_WRITES.map((write) => write.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const write of SUPPORTED_OFFLINE_WRITES) {
      expect(supportedOfflineKind(write.kind)).toBe(write);
      expect(supportedOfflineWrite("post", write.path)).toBe(write);
    }
    expect(supportedOfflineKind("voucher.unknown.v1")).toBeNull();
    expect(supportedOfflineWrite("GET", "/api/pos/sales")).toBeNull();
  });

  it("labels a payment by its type and the total of its entries", () => {
    expect(
      label("voucher.payment-receipt.v1", { voucherType: "Receipt", entries: [{ amount: 10.5 }, { amount: "4.25" }] })
    ).toBe("Receipt 14.75");
    expect(label("voucher.payment-receipt.v1", { entries: [{ amount: "x" }, null] })).toBe("Payment 0");
    expect(label("voucher.payment-receipt.v1", { entries: "not-a-list" })).toBe("Payment");
  });

  it("labels journals, transfers and POS sales by their line counts", () => {
    expect(label("voucher.journal.v1", { entries: [{}, {}, {}] })).toBe("3 line(s)");
    expect(label("voucher.journal.v1", {})).toBe("0 line(s)");
    expect(label("stock.transfer.v1", { items: [{}] })).toBe("1 line(s)");
    expect(
      label("pos.sale.v1", {
        items: [
          { quantity: 2, rate: 3.5 },
          { quantity: "x", rate: 9 },
        ],
      })
    ).toBe("2 line(s) · 7");
    expect(label("pos.sale.v1", { items: undefined })).toBe("0 line(s) · 0");
  });

  it("labels stock adjustments as an add or a removal of the quantity", () => {
    expect(label("stock.quick-adjust.v1", { type: "subtract", quantity: 4 })).toBe("Remove 4");
    expect(label("stock.quick-adjust.v1", { type: "add", quantity: "2.5" })).toBe("Add 2.5");
    expect(label("stock.quick-adjust.v1", { quantity: "many" })).toBe("Add ");
  });

  it("labels new stock items by a code of at most 50 characters", () => {
    expect(label("stock.item-create.v1", { code: "C".repeat(60) })).toBe("C".repeat(50));
    expect(label("stock.item-create.v1", {})).toBe("");
  });

  it("gives fixed labels to records that carry no safe summary", () => {
    expect(label("customer.create.v1", { name: "secret" })).toBe("New customer");
    expect(label("supplier.create.v1", { name: "secret" })).toBe("New supplier");
    expect(label("properties.rent-receipt.v1", {})).toBe("Properties rent receipt");
    expect(label("receiving.container-offload.v1", {})).toBe("Container offload");
    expect(label("factory.request.v1", {})).toBe("Factory scan");
  });
});

describe("offline availability", () => {
  it("allows a supported write", () => {
    expect(offlineAvailability("POST", "/api/pos/sales")).toEqual({ available: true, category: null, reason: null });
  });

  it.each([
    ["POST", "/api/auth/password", "credentials"],
    ["POST", "/api/pos/discount-approval", "credentials"],
    ["POST", "/api/factory/pressing/scan", "pressing"],
    ["POST", "/api/files/abc", "files"],
    ["POST", "/api/vouchers/5/attachments", "files"],
    ["POST", "/api/whatsapp/send", "integration"],
    ["POST", "/api/users", "administration"],
    ["POST", "/api/payroll/run", "back-office"],
    ["POST", "/api/factory/advances", "back-office"],
    ["PATCH", "/api/customers/4", "existing-record"],
    ["delete", "/api/stock-items/9", "existing-record"],
    ["POST", "/api/some-new-thing", "not-reviewed"],
  ])("refuses %s %s as %s with a reason", (method, path, category) => {
    const availability = offlineAvailability(method, path);
    expect(availability.available).toBe(false);
    expect(availability.category).toBe(category);
    expect(availability.reason).toMatch(/\w/);
    expect(OFFLINE_UNAVAILABLE_CATEGORIES).toContain(category);
  });

  it("tells the user an unreviewed action must wait until they are back online", () => {
    expect(offlineAvailability("POST", "/api/some-new-thing").reason).toContain("back online");
  });
});
