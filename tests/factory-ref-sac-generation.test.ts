import { describe, expect, it } from "vitest";
import type { Request } from "express";
import {
  decimalUnits, formatDecimalUnits, refSacBatchTotals, refSacGenerateBody, refSacPriceBody, refSacVoidBody, MAX_REF_SAC_BATCH,
} from "../shared/factoryRefSacContracts";
import { decodeRefSacReceipt, refSacGenerationDigest, refSacGenerationRecordKey } from "../server/services/factory/ref-sac-management/refSacGenerationReceipt";
import { resolveFactoryBackendAccessRequirement } from "../server/middleware/factoryBackendAccessBoundary";

const sack = { weightKg: "25.125", sellingPrice: "150.25" };
const valid = { expectedCompanyId: 1, requestId: "a".repeat(32), sacks: [sack] };

describe("REF SAC Phase 3", () => {
  it("accepts multiple independent prices and exact kg", () => {
    expect(refSacGenerateBody.safeParse({ ...valid, sacks: [sack, { weightKg: "34.875", sellingPrice: "100" }] }).success).toBe(true);
    expect(refSacBatchTotals([sack, { weightKg: "34.875", sellingPrice: "100" }])).toEqual({ weightKg: "60.000", sellingValue: "250.25" });
    expect(refSacBatchTotals([{ weightKg: "0.001", sellingPrice: "999999999999999999.99" }, { weightKg: "0.009", sellingPrice: "0.01" }])).toEqual({ weightKg: "0.010", sellingValue: "1000000000000000000.00" });
    expect(formatDecimalUnits(decimalUnits("60.000", 3) - decimalUnits("60.001", 3), 3)).toBe("-0.001");
  });

  it("rejects invalid weights, rounded prices, extra stock fields, and oversized batches", () => {
    for (const value of ["0", "-1", "1.0001", "NaN", "Infinity"]) {
      expect(refSacGenerateBody.safeParse({ ...valid, sacks: [{ ...sack, weightKg: value }] }).success).toBe(false);
    }
    for (const value of ["-1", "1.001", "NaN", "1e3", "1000000000000000000"]) {
      expect(refSacGenerateBody.safeParse({ ...valid, sacks: [{ ...sack, sellingPrice: value }] }).success).toBe(false);
    }
    for (const extra of [{ productId: 7 }, { companyId: 2 }, { currencyCode: "EUR" }, { referenceNumber: "REF123" }, { cost: "10" }]) {
      expect(refSacGenerateBody.safeParse({ ...valid, sacks: [{ ...sack, ...extra }] }).success).toBe(false);
    }
    expect(refSacGenerateBody.safeParse({ ...valid, sacks: [] }).success).toBe(false);
    expect(refSacGenerateBody.safeParse({ ...valid, sacks: Array(MAX_REF_SAC_BATCH + 1).fill(sack) }).success).toBe(false);
    expect(refSacGenerateBody.safeParse({ ...valid, requestId: "bad" }).success).toBe(false);
  });

  it("normalizes identical requests and rejects a reused request with changed values", () => {
    const digest = refSacGenerationDigest([{ weightKg: "20", sellingPrice: "50.00" }]);
    expect(refSacGenerationDigest([{ weightKg: "20.000", sellingPrice: "50" }])).toBe(digest);
    expect(refSacGenerationDigest([{ weightKg: "21", sellingPrice: "50" }])).not.toBe(digest);
    expect(refSacGenerationRecordKey(1, valid.requestId)).not.toBe(refSacGenerationRecordKey(2, valid.requestId));
    const changes = { requestDigest: { new: digest }, items: { new: [{ referenceNumber: "REFSAC-1" }, { referenceNumber: "REFSAC-2" }] } };
    expect(decodeRefSacReceipt(changes, digest)).toEqual({ references: ["REFSAC-1", "REFSAC-2"], createdCount: 2, replayed: true });
    expect(() => decodeRefSacReceipt(changes, "different")).toThrow(/different values/);
    expect(() => decodeRefSacReceipt({}, digest)).toThrow(/Invalid/);
  });

  it("allows price edits and reasoned voids only, not direct stock identity changes", () => {
    expect(refSacPriceBody.safeParse({ expectedCompanyId: 1, sellingPrice: "100", expectedSellingPrice: "50" }).success).toBe(true);
    expect(refSacPriceBody.safeParse({ expectedCompanyId: 1, sellingPrice: "100", expectedSellingPrice: "50", weightKg: "10" }).success).toBe(false);
    expect(refSacVoidBody.safeParse({ expectedCompanyId: 1, reason: "Wrong weight" }).success).toBe(true);
    expect(refSacVoidBody.safeParse({ expectedCompanyId: 1, reason: " " }).success).toBe(false);
  });

  it("assigns every Phase 3 route to the existing factory Bale Explorer boundary", () => {
    for (const [method, path] of [
      ["GET", "/master-bales/42/ref-sacs"], ["POST", "/master-bales/42/ref-sacs"],
      ["PATCH", "/master-bales/42/ref-sacs/7"], ["POST", "/master-bales/42/ref-sacs/7/void"],
    ]) {
      const req = { method, path, originalUrl: "/api/factory" + path, query: {}, body: {}, session: {} } as Request;
      expect(resolveFactoryBackendAccessRequirement(req)).toMatchObject({ pageKey: "factory/bales-hub" });
    }
  });
});
