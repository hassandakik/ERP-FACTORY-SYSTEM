/**
 * Request checks before a browser offline operation is applied
 * (server/offline/browserSync/browserSyncApplyPrepare.ts): malformed
 * requests, clocks running ahead, kinds the delivering route may not carry,
 * and evidence the builders refuse.
 */
import { describe, expect, it } from "vitest";
import { prepareBrowserOperation } from "../server/offline/browserSync/browserSyncApplyPrepare";
import type { BrowserOperationRequest } from "../server/offline/browserSync/browserSyncApplyTypes";

const actor = { companyId: 3, userId: "u1", username: "alice" };
const request = (overrides: Partial<BrowserOperationRequest> = {}): BrowserOperationRequest => ({
  deviceId: "ABCD1234-0000-4000-8000-000000000000",
  operationId: "11111111-1111-4111-8111-111111111111",
  kind: "stock.quick-adjust.v1",
  localRef: 1_000_000_005,
  capturedAt: "2026-01-01T10:00:00.000Z",
  input: { type: "add", stockItemId: 1, locationId: 2, quantity: "3" },
  ...overrides,
});
const refusal = (req: BrowserOperationRequest, options?: Parameters<typeof prepareBrowserOperation>[2]) => {
  try {
    prepareBrowserOperation(actor, req, options);
  } catch (error) {
    if (error instanceof Error) return error.message;
  }
  return "accepted";
};

describe("prepareBrowserOperation", () => {
  it("prepares a browser stock adjustment as a lower-cased stock event", () => {
    const prepared = prepareBrowserOperation(actor, request());
    expect(prepared.stream).toBe("stock");
    expect(prepared.event).toMatchObject({
      operationId: "11111111-1111-4111-8111-111111111111",
      companyId: 3,
      actorUserId: "u1",
      kind: "stock.quick-adjust.v1",
      localRef: 1_000_000_005,
    });
    expect(prepared.event.payloadSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ["a device id that is not a UUID", { deviceId: "laptop" }],
    ["an operation id that is not a UUID", { operationId: "op-1" }],
    ["a cloud-range local reference", { localRef: 5 }],
    ["a local reference beyond the integer range", { localRef: 2_147_483_648 }],
    ["a fractional local reference", { localRef: 1_000_000_000.5 }],
    ["a local capture time", { capturedAt: "2026-01-01T10:00:00+02:00" }],
  ])("refuses %s", (_label, overrides) => {
    expect(refusal(request(overrides))).toBe("OFFLINE_BROWSER_REQUEST_INVALID");
  });

  it("refuses an operation captured more than ten minutes in the future", () => {
    const ahead = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    expect(refusal(request({ capturedAt: ahead }))).toBe("OFFLINE_BROWSER_CLOCK_AHEAD");
  });

  it("refuses a finished envelope unless the route allows envelopes", () => {
    expect(refusal(request({ envelope: { kind: "stock.quick-adjust.v1" } }))).toBe("OFFLINE_BROWSER_REQUEST_INVALID");
  });

  it("refuses unknown, PC-only and browser-only kinds on the wrong route", () => {
    expect(refusal(request({ kind: "stock.unknown.v1" }))).toBe("OFFLINE_BROWSER_KIND_NOT_SUPPORTED");
    expect(refusal(request({ kind: "voucher.sales.v1" }))).toBe("OFFLINE_BROWSER_KIND_NOT_SUPPORTED");
    expect(refusal(request({ kind: "supplier.create.v1", input: { legalName: "S" } }), { allowEnvelope: true })).toBe(
      "OFFLINE_BROWSER_KIND_NOT_SUPPORTED"
    );
  });

  it("passes builder refusals through with their own codes", () => {
    expect(refusal(request({ input: { type: "set" } }))).toBe("OFFLINE_BROWSER_INPUT_INVALID");
    expect(refusal(request({ kind: "supplier.create.v1", input: {} }))).toBe("PHASE9_SUPPLIER_CREATE_EVIDENCE_INVALID");
  });

  it("validates a browser rent receipt against its own event contract", () => {
    const receipt = {
      companyId: 3,
      contractId: 4,
      unitId: 5,
      cashAccountId: 6,
      paymentDate: "2026-01-01",
      currency: "USD",
      amount: "100.00",
      notes: "",
      contractFingerprint: "a".repeat(64),
      clientRequestId: "11111111-1111-4111-8111-111111111111",
    };
    const prepared = prepareBrowserOperation(actor, request({ kind: "properties.rent-receipt.v1", input: receipt }));
    expect(prepared.event).toMatchObject({ kind: "properties.rent-receipt.v1", companyId: 3 });
  });
});
