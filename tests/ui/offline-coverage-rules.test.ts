/**
 * Which writes a laptop's browser may save offline, the short label each saved
 * record shows in the queue, and the reason every other write must wait.
 * These rules are the contract between the capture screen, the queue and the
 * cloud replay list, so each supported kind and each refusal category is
 * pinned here with the real module.
 */
import { describe, expect, it } from "vitest";
import {
  OFFLINE_UNAVAILABLE_CATEGORIES,
  SUPPORTED_OFFLINE_WRITES,
  offlineAvailability,
  supportedOfflineKind,
  supportedOfflineWrite,
} from "@/lib/offline/offlineCoverage";

function labelFor(kind: string, input: Record<string, unknown>): string {
  const write = supportedOfflineKind(kind);
  if (!write) throw new Error(`unsupported kind ${kind}`);
  return write.label(input);
}

describe("supported offline writes", () => {
  it("lists every kind once, each a POST to a distinct path", () => {
    const kinds = SUPPORTED_OFFLINE_WRITES.map((write) => write.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(new Set(SUPPORTED_OFFLINE_WRITES.map((write) => write.path)).size).toBe(kinds.length);
    expect(SUPPORTED_OFFLINE_WRITES.every((write) => write.method === "POST")).toBe(true);
    expect(Object.isFrozen(SUPPORTED_OFFLINE_WRITES)).toBe(true);
  });

  it("shows a readable title for every kind in the queue", () => {
    expect(Object.fromEntries(SUPPORTED_OFFLINE_WRITES.map((write) => [write.kind, write.title]))).toEqual({
      "voucher.payment-receipt.v1": "Payment / Receipt",
      "voucher.journal.v1": "Journal voucher (standard USD ledger)",
      "customer.create.v1": "New customer (zero opening balance)",
      "supplier.create.v1": "New supplier (zero opening balance)",
      "properties.rent-receipt.v1": "Properties rent receipt (ordinary USD warehouse lease)",
      "receiving.container-offload.v1": "Container offload (ordinary ERP)",
      "factory.request.v1": "Factory production / truck scan",
      "stock.quick-adjust.v1": "Stock adjustment",
      "stock.transfer.v1": "Stock transfer",
      "stock.item-create.v1": "New stock item",
      "pos.sale.v1": "POS sale",
    });
  });

  it("finds a write by method and path regardless of the method's case, and by kind", () => {
    expect(supportedOfflineWrite("post", "/api/pos/sales")?.kind).toBe("pos.sale.v1");
    expect(supportedOfflineWrite("POST", "/api/vouchers/payment-receipt")?.kind).toBe("voucher.payment-receipt.v1");
    expect(supportedOfflineWrite("PUT", "/api/pos/sales")).toBeNull();
    expect(supportedOfflineWrite("POST", "/api/pos/sales/7")).toBeNull();
    expect(supportedOfflineKind("stock.transfer.v1")?.path).toBe("/api/stock-transfers");
    expect(supportedOfflineKind("voucher.unknown.v1")).toBeNull();
  });

  it("labels a payment or receipt by its type and entry total", () => {
    expect(
      labelFor("voucher.payment-receipt.v1", {
        voucherType: "Receipt",
        entries: [{ amount: "1200.5" }, { amount: 34 }, { amount: "not a number" }, null],
      })
    ).toBe("Receipt 1,234.5");
    // Without a type it is a payment; without entries there is no total to show.
    expect(labelFor("voucher.payment-receipt.v1", {})).toBe("Payment");
    expect(labelFor("voucher.payment-receipt.v1", { voucherType: "Payment", entries: [] })).toBe("Payment 0");
  });

  it("labels journals, transfers and POS sales by their line count", () => {
    expect(labelFor("voucher.journal.v1", { entries: [{}, {}, {}] })).toBe("3 line(s)");
    expect(labelFor("voucher.journal.v1", { entries: "garbled" })).toBe("0 line(s)");
    expect(labelFor("stock.transfer.v1", { items: [{}, {}] })).toBe("2 line(s)");
    expect(
      labelFor("pos.sale.v1", {
        items: [
          { quantity: 2, rate: "12.25" },
          { quantity: "3", rate: 1 },
          { quantity: "x", rate: 5 },
        ],
      })
    ).toBe("3 line(s) · 27.5");
    expect(labelFor("pos.sale.v1", { items: null })).toBe("0 line(s) · 0");
  });

  it("labels a stock adjustment by its direction and a quantity rounded to two decimals", () => {
    expect(labelFor("stock.quick-adjust.v1", { type: "subtract", quantity: "4.567" })).toBe("Remove 4.57");
    expect(labelFor("stock.quick-adjust.v1", { type: "add", quantity: 10 })).toBe("Add 10");
    // A quantity that is not a number is left out rather than shown as NaN.
    expect(labelFor("stock.quick-adjust.v1", { quantity: "many" })).toBe("Add ");
  });

  it("labels a new stock item by at most the first 50 characters of its code", () => {
    expect(labelFor("stock.item-create.v1", { code: "BALE-42" })).toBe("BALE-42");
    expect(labelFor("stock.item-create.v1", { code: "X".repeat(80) })).toBe("X".repeat(50));
    expect(labelFor("stock.item-create.v1", {})).toBe("");
  });

  it("gives records without amounts a fixed label so no notes, parties or credentials leak into the queue", () => {
    const input = { name: "Private Customer", password: "secret", notes: "do not show" };
    expect(labelFor("customer.create.v1", input)).toBe("New customer");
    expect(labelFor("supplier.create.v1", input)).toBe("New supplier");
    expect(labelFor("properties.rent-receipt.v1", input)).toBe("Properties rent receipt");
    expect(labelFor("receiving.container-offload.v1", input)).toBe("Container offload");
    expect(labelFor("factory.request.v1", input)).toBe("Factory scan");
  });
});

describe("writes that need a connection", () => {
  it("accepts a supported write without a reason", () => {
    expect(offlineAvailability("POST", "/api/stock-transfers")).toEqual({
      available: true,
      category: null,
      reason: null,
    });
  });

  it.each([
    ["POST", "/api/users/7/password", "credentials"],
    ["POST", "/api/pos/discount-approval", "credentials"],
    ["POST", "/api/factory/pressing/scan", "pressing"],
    ["POST", "/api/files/abc", "files"],
    ["POST", "/api/vouchers/12/attachments", "files"],
    ["POST", "/api/stock-items/upload", "files"],
    ["POST", "/api/whatsapp/send", "integration"],
    ["POST", "/api/settings/company", "administration"],
    ["POST", "/api/payroll/run", "back-office"],
    ["POST", "/api/factory/advances/3/repayments", "back-office"],
    ["PATCH", "/api/vouchers/12", "existing-record"],
    ["delete", "/api/customers/4", "existing-record"],
  ])("refuses %s %s as %s, with the reason shown to the person", (method, path, category) => {
    const availability = offlineAvailability(method, path);
    expect(availability.available).toBe(false);
    expect(availability.category).toBe(category);
    expect(availability.reason).toEqual(expect.any(String));
    expect(OFFLINE_UNAVAILABLE_CATEGORIES).toContain(category);
  });

  it("checks credentials before the method, so a password change is never filed as an edit", () => {
    expect(offlineAvailability("PUT", "/api/users/7/password").category).toBe("credentials");
  });

  it("refuses a write nobody has reviewed for offline replay", () => {
    expect(offlineAvailability("POST", "/api/some-new-feature")).toEqual({
      available: false,
      category: "not-reviewed",
      reason: expect.stringContaining("has not been made safe to save offline"),
    });
  });

  it("shows the categories in a fixed order that covers every refusal", () => {
    expect(OFFLINE_UNAVAILABLE_CATEGORIES).toEqual([
      "existing-record",
      "pressing",
      "files",
      "back-office",
      "administration",
      "integration",
      "credentials",
      "not-reviewed",
    ]);
  });
});
