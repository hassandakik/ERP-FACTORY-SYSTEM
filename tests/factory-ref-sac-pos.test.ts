import { describe, expect, it } from "vitest";
import type { Request } from "express";
import { canonicalRefSacScan, exactRefSacPosPrice, isRefSacScan, validateRefSacPosLines, refSacPosLookupQuery } from "../shared/factoryRefSacPos";
import { resolveFactoryBackendAccessRequirement } from "../server/middleware/factoryBackendAccessBoundary";

const line = { refSacReference: "REFSAC-42", quantity: 1, unitPrice: "50.25" };
describe("REF SAC Factory POS contracts", () => {
  it("recognizes the reserved namespace without routing normal bale codes to it", () => {
    expect(canonicalRefSacScan(" ref-sac-42 ")).toBe("REFSAC-42");
    expect(canonicalRefSacScan("ref_sac.42")).toBe("REFSAC-42");
    expect(isRefSacScan("REFSAC-00042")).toBe(true);
    expect(canonicalRefSacScan("REFSAC-00042")).toBeNull();
    expect(isRefSacScan("REF200042")).toBe(false);
    expect(isRefSacScan("CREAM")).toBe(false);
  });
  it("requires one unit, exact USD price, and distinct sack identities", () => {
    expect(validateRefSacPosLines([line, { quantity: 3, unitPrice: "100" }], "USD")).toEqual(["REFSAC-42"]);
    expect(validateRefSacPosLines([{ quantity: 2, unitPrice: "1" }], "EUR")).toEqual([]);
    expect(() => validateRefSacPosLines([line, line], "USD")).toThrow(/twice/);
    expect(() => validateRefSacPosLines([{ ...line, quantity: 2 }], "USD")).toThrow(/exactly one/);
    expect(() => validateRefSacPosLines([line], "EUR")).toThrow(/USD/);
    expect(() => validateRefSacPosLines([{ ...line, unitPrice: "50.251" }], "USD")).toThrow(/price/);
    expect(exactRefSacPosPrice("50.2")).toBe("50.20");
    expect(exactRefSacPosPrice("99999999999999999.99")).toBeNull();
  });
  it("requires a canonical company and location for online lookup", () => {
    expect(refSacPosLookupQuery.parse({ expectedCompanyId: "1", locationId: "2", reference: "REFSAC-42" })).toEqual({ expectedCompanyId: 1, locationId: 2, reference: "REFSAC-42" });
    expect(refSacPosLookupQuery.safeParse({ expectedCompanyId: "1", locationId: "0", reference: "REFSAC-42" }).success).toBe(false);
    const path = "/pos/ref-sacs/lookup";
    const req = { method: "GET", path, originalUrl: "/api/factory" + path, query: {}, body: {}, session: {} } as Request;
    const rule = resolveFactoryBackendAccessRequirement(req);
    expect(rule?.pageKey === "factory/pos" || rule?.alternatives?.some((r) => r.pageKey === "factory/pos")).toBe(true);
  });
});
