import { describe, expect, it } from "vitest";
import type { Request } from "express";
import { masterBaleCreateBody, masterBaleEditBody, masterBaleListQuery, masterBaleWeight } from "../shared/factoryMasterBaleContracts";
import { resolveFactoryBackendAccessRequirement } from "../server/middleware/factoryBackendAccessBoundary";

describe("Master bale management Phase 2 contracts", () => {
  const valid = { expectedCompanyId: 1, productId: 2, locationId: 3, originalWeightKg: "100.125", businessDate: "2026-11-28" };
  it("accepts exact kg and rejects rounding, zero, infinities and out-of-range values", () => {
    expect(masterBaleCreateBody.safeParse(valid).success).toBe(true);
    for (const value of ["0", "0.000", "-1", "1.0001", "NaN", "Infinity", "1e3", "1000000000000"]) {
      expect(masterBaleWeight.safeParse(value).success, value).toBe(false);
    }
    expect(masterBaleWeight.safeParse("0.001").success).toBe(true);
  });
  it("rejects caller-controlled identities, accounting fields and invalid dates", () => {
    for (const extra of [{ companyId: 2 }, { createdBy: "another" }, { referenceNumber: "REF1" }, { cost: 10 }]) {
      expect(masterBaleCreateBody.safeParse({ ...valid, ...extra }).success).toBe(false);
    }
    expect(masterBaleCreateBody.safeParse({ ...valid, businessDate: "2026-02-30" }).success).toBe(false);
  });
  it("permits metadata changes only", () => {
    const value = { expectedCompanyId: 1, businessDate: "2026-11-28", notes: "Updated" };
    expect(masterBaleEditBody.safeParse(value).success).toBe(true);
    for (const extra of [{ originalWeightKg: "200" }, { productId: 7 }, { locationId: 8 }, { voidedAt: "2026-11-28" }]) {
      expect(masterBaleEditBody.safeParse({ ...value, ...extra }).success).toBe(false);
    }
  });
  it("validates bounded paging, company identity and inclusive date filters", () => {
    expect(masterBaleListQuery.parse({ expectedCompanyId: "1", page: "2", from: "2026-11-01", to: "2026-11-28" }).page).toBe(2);
    for (const extra of [{ expectedCompanyId: "0" }, { page: "100001" }, { locationId: ["1", "2"] }, { from: "2026-11-28", to: "2026-11-01" }]) {
      expect(masterBaleListQuery.safeParse({ expectedCompanyId: "1", ...extra }).success).toBe(false);
    }
  });
  it("maps every new endpoint to the existing Bale Explorer boundary", () => {
    for (const [method, path] of [["GET", "/master-bales"], ["GET", "/master-bales/options"], ["POST", "/master-bales"], ["PATCH", "/master-bales/42"]]) {
      const req = { method, originalUrl: "/api/factory" + path, path, body: {}, query: {}, session: {} } as Request;
      expect(resolveFactoryBackendAccessRequirement(req)).toMatchObject({ pageKey: "factory/bales-hub" });
    }
  });
});
