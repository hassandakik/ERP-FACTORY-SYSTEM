/**
 * Envelope builders of the standalone browser offline operations
 * (server/offline/browserSync/browserOperationKinds.ts). The builders take
 * only what the person entered; the actor, company and request id come from
 * the delivery context. These tests pin the defaults, normalisation and
 * refusals of each builder without a database.
 */
import { describe, expect, it } from "vitest";
import {
  BROWSER_OPERATION_KINDS,
  BrowserOperationRefusal,
  browserOperationKind,
  newBrowserOperationId,
} from "../server/offline/browserSync/browserOperationKinds";

const operationId = "11111111-1111-4111-8111-111111111111";
const context = {
  actor: { companyId: 3, userId: "u1", username: "alice" },
  deviceId: "abcd1234-0000-4000-8000-000000000000",
  operationId,
  localRef: 1_000_000_005,
  capturedAt: "2026-12-01T10:00:00.000Z",
};
const HASH = "a".repeat(64);

function build(kind: string, input: Record<string, unknown>): Record<string, unknown> {
  const operation = browserOperationKind(kind);
  if (!operation) throw new Error(`unknown kind ${kind}`);
  return { ...operation.build(input, context) };
}
function refusal(kind: string, input: Record<string, unknown>): string {
  try {
    build(kind, input);
  } catch (error) {
    if (error instanceof Error) return error.message;
  }
  return "accepted";
}

describe("operation kind lookup", () => {
  it("finds only own operation kinds and creates fresh ids", () => {
    expect(browserOperationKind("pos.sale.v1")).toBe(BROWSER_OPERATION_KINDS["pos.sale.v1"]);
    expect(browserOperationKind("toString")).toBeNull();
    expect(browserOperationKind(42)).toBeNull();
    expect(newBrowserOperationId()).toMatch(/^[0-9a-f-]{36}$/);
    expect(newBrowserOperationId()).not.toBe(newBrowserOperationId());
  });
});

describe("payment and journal vouchers", () => {
  const payment = {
    voucherType: "Payment",
    voucherDate: "2026-12-01",
    paymentAccountType: "bank",
    paymentAccountId: 4,
    entries: [{ accountType: "ledger", accountId: 9, amount: "10.00" }],
  };

  it("keeps a foreign payment's rate and effective date and defaults a USD one", () => {
    expect(
      build("voucher.payment-receipt.v1", {
        ...payment,
        currency: "ZMW",
        exchangeRate: 20,
        effectiveDate: "2026-12-02",
      }).voucher
    ).toMatchObject({ currency: "ZMW", exchangeRate: "20", effectiveDate: "2026-12-02", optional: false });
    expect(build("voucher.payment-receipt.v1", { ...payment, exchangeRate: "", optional: true }).voucher).toMatchObject(
      {
        currency: "USD",
        exchangeRate: null,
        effectiveDate: null,
        optional: true,
      }
    );
  });

  it("refuses a payment without entries or a valid payment account", () => {
    expect(refusal("voucher.payment-receipt.v1", { ...payment, entries: "x" })).toBe("OFFLINE_BROWSER_INPUT_INVALID");
    expect(refusal("voucher.payment-receipt.v1", { ...payment, paymentAccountId: "0" })).toBe(
      "OFFLINE_BROWSER_ACCOUNT_INVALID"
    );
    expect(() => build("voucher.payment-receipt.v1", { ...payment, voucherDate: "01/12/2026" })).toThrow(
      BrowserOperationRefusal
    );
  });

  const journal = {
    voucherDate: "2026-12-01",
    entries: [
      { type: "DR", accountType: "ledger", accountId: 1, amount: "5", narration: "rent" },
      { type: "CR", accountType: "ledger", accountId: 2, amount: "5" },
    ],
  };

  it("upper-cases a journal currency and keeps a foreign rate only off USD", () => {
    const foreign = build("voucher.journal.v1", {
      ...journal,
      currency: "zmw",
      exchangeRate: 25,
      effectiveDate: "2026-12-03",
    });
    expect(foreign.journal).toMatchObject({ currency: "ZMW", exchangeRate: "25", effectiveDate: "2026-12-03" });
    const usd = build("voucher.journal.v1", { ...journal, exchangeRate: "1" });
    expect(usd.journal).toMatchObject({ currency: "USD", exchangeRate: null, effectiveDate: null });
    expect(build("voucher.journal.v1", { ...journal, currency: "ZMW", exchangeRate: "" }).journal).toMatchObject({
      exchangeRate: null,
    });
  });

  it("refuses a journal without entries or with an entry the envelope cannot carry", () => {
    expect(refusal("voucher.journal.v1", { ...journal, entries: null })).toBe("OFFLINE_BROWSER_INPUT_INVALID");
    expect(refusal("voucher.journal.v1", { ...journal, entries: [{ ...journal.entries[0], accountId: -1 }] })).toBe(
      "OFFLINE_BROWSER_ACCOUNT_INVALID"
    );
    const odd = refusal("voucher.journal.v1", {
      ...journal,
      entries: [
        { ...journal.entries[0], type: "XX" },
        { ...journal.entries[1], amount: "" },
      ],
    });
    expect(odd).not.toBe("accepted");
  });
});

describe("customer and supplier creation", () => {
  it("creates a customer on the capture date with its side, status and terms", () => {
    const created = build("customer.create.v1", {
      legalName: "  Acme  ",
      openingBalanceSide: "Cr",
      active: false,
      paymentTermsDays: "30",
      phone: "0977",
      statementNote: "note",
    });
    expect(created).toMatchObject({ businessDate: "2026-12-01", localCustomerId: context.localRef });
    expect(created.customer).toMatchObject({
      legalName: "Acme",
      openingBalance: "0",
      openingBalanceSide: "Cr",
      active: false,
      paymentTermsDays: 30,
      phone: "0977",
      statementNote: "note",
    });
    expect(build("customer.create.v1", { legalName: "Beta", phone: " " }).customer).toMatchObject({
      openingBalanceSide: "Dr",
      active: true,
      paymentTermsDays: null,
      phone: null,
      statementNote: null,
    });
  });

  it("creates a supplier with optional contact fields", () => {
    expect(build("supplier.create.v1", { legalName: "S", active: false, email: "a@b.c" }).supplier).toMatchObject({
      legalName: "S",
      active: false,
      email: "a@b.c",
      phone: null,
      code: null,
      openingBalance: "0",
    });
    expect(build("supplier.create.v1", { legalName: " T " }).supplier).toMatchObject({
      legalName: "T",
      active: true,
      email: null,
    });
    expect(refusal("supplier.create.v1", {})).toBe("PHASE9_SUPPLIER_CREATE_EVIDENCE_INVALID");
  });
});

describe("rent receipts and factory scans", () => {
  const receipt = {
    companyId: 3,
    contractId: 4,
    unitId: 5,
    cashAccountId: 6,
    paymentDate: "2026-12-01",
    currency: "USD",
    amount: "100.00",
    notes: "",
    contractFingerprint: HASH,
    clientRequestId: operationId.toUpperCase(),
  };

  it("binds a rent receipt to the delivering company and request id", () => {
    const envelope = build("properties.rent-receipt.v1", receipt);
    expect(envelope).toMatchObject({ businessDate: "2026-12-01", companyId: 3, requestId: operationId });
    expect(envelope.receipt).toMatchObject({ clientRequestId: operationId, amount: "100.00" });
    expect(refusal("properties.rent-receipt.v1", { ...receipt, companyId: 4 })).toBe("OFFLINE_SCOPE_MISMATCH");
    expect(
      refusal("properties.rent-receipt.v1", { ...receipt, clientRequestId: "22222222-2222-4222-8222-222222222222" })
    ).toBe("OFFLINE_SCOPE_MISMATCH");
  });

  it("routes daily and dispatch scans and refuses another company's scan", () => {
    const daily = build("factory.request.v1", {
      scanType: "daily",
      companyId: 3,
      businessDate: "2026-12-01",
      baleId: 9,
      referenceNumber: "REF-9",
    });
    expect(daily).toMatchObject({ route: "/api/factory/daily-bale-scans", path: "/api/factory/daily-bale-scans" });
    const dispatch = build("factory.request.v1", {
      scanType: "dispatch",
      companyId: 3,
      businessDate: "2026-12-01",
      batchId: 4,
      rideId: 12,
      referenceNumber: "REF-9",
      dispatchFingerprint: HASH,
    });
    expect(dispatch).toMatchObject({
      route: "/api/factory/dispatch-truck-rides/:id/scan-bale",
      path: "/api/factory/dispatch-truck-rides/12/scan-bale",
    });
    expect(
      refusal("factory.request.v1", {
        scanType: "daily",
        companyId: 8,
        businessDate: "2026-12-01",
        baleId: 9,
        referenceNumber: "REF-9",
      })
    ).toBe("OFFLINE_SCOPE_MISMATCH");
  });
});

describe("container receiving", () => {
  const offload = {
    containerId: 2,
    locationId: 3,
    offloadDate: "2026-12-01",
    receivingFingerprint: HASH,
    duties: "1",
    dutiesAccountId: 5,
    transportFees: 0,
    transportAccountId: null,
    additionalCharges: [{ description: "Port", amount: "2.50", ledgerAccountId: 6 }],
  };

  it("builds a create envelope with canonical amounts and optional accounts", () => {
    const envelope = build("receiving.container-offload.v1", offload);
    expect(envelope).toMatchObject({ containerId: 2, locationId: 3, mode: "create", lineDigest: HASH });
    expect(envelope.offload).toMatchObject({
      duties: "1",
      dutiesAccountId: 5,
      transportFees: "0",
      transportAccountId: null,
      additionalCharges: [{ description: "Port", amount: "2.5", ledgerAccountId: 6 }],
    });
  });

  it("refuses missing charges, bad accounts or a missing fingerprint", () => {
    expect(refusal("receiving.container-offload.v1", { ...offload, additionalCharges: undefined })).toBe(
      "OFFLINE_BROWSER_INPUT_INVALID"
    );
    expect(refusal("receiving.container-offload.v1", { ...offload, dutiesAccountId: 0 })).toBe(
      "OFFLINE_BROWSER_ACCOUNT_INVALID"
    );
    expect(refusal("receiving.container-offload.v1", { ...offload, locationId: "x" })).toBe(
      "OFFLINE_BROWSER_LOCATION_INVALID"
    );
    expect(
      refusal("receiving.container-offload.v1", {
        ...offload,
        receivingFingerprint: undefined,
        additionalCharges: [{ amount: "1", ledgerAccountId: 6 }],
      })
    ).not.toBe("accepted");
  });
});
