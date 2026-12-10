import { describe, expect, it } from "vitest";
import {
  compareProductionOtwPoReferenceCounts,
  verifyOtwPoReferenceScope,
} from "../server/services/intercompany/payment-core/verifyOtwPoReferenceScope";

const fixture = () => ({
  original: Array.from({ length: 577 }, (_, i) => ({
    id: i + 1,
    companyId: i < 566 ? 1 : 10,
    containerId: i + 1000,
  })),
  enrolledCompanyIds: [1],
  retainedCompanyIds: [10],
  selectedContainerIds: Array.from({ length: 122 }, (_, i) => i + 1000),
  convertedPoIds: Array.from({ length: 122 }, (_, i) => i + 1),
  archivedPoIds: Array.from({ length: 444 }, (_, i) => i + 123),
});

describe("original OTW PO references", () => {
  it("qualifies all 577 with distinct archive, transfer and retained cohorts", () => {
    const result = verifyOtwPoReferenceScope(fixture());
    expect(result).toEqual({ total: 577, transferred: 122, archived: 444, retained: 11 });
    expect(compareProductionOtwPoReferenceCounts(result)).toEqual([]);
  });
  it("rejects a same-count archive substitution", () => {
    const scope = fixture();
    scope.archivedPoIds[0] = 567;
    expect(() => verifyOtwPoReferenceScope(scope)).toThrow("identities differ");
  });
  it("rejects a same-count conversion substitution", () => {
    const scope = fixture();
    scope.convertedPoIds[0] = 123;
    expect(() => verifyOtwPoReferenceScope(scope)).toThrow("identities differ");
  });
  it("rejects duplicate returned IDs", () => {
    const scope = fixture();
    scope.archivedPoIds[1] = scope.archivedPoIds[0];
    expect(() => verifyOtwPoReferenceScope(scope)).toThrow("identities differ");
  });
  it("rejects converting a retained-company PO", () => {
    const scope = fixture();
    scope.original[0].companyId = 10;
    expect(() => verifyOtwPoReferenceScope(scope)).toThrow("one original enrolled PO");
  });
  it("rejects overlapping enrolled and retained companies", () => {
    const scope = fixture();
    scope.retainedCompanyIds.push(1);
    expect(() => verifyOtwPoReferenceScope(scope)).toThrow("overlapping companies");
  });
  it("rejects a missing retained reference even when other counts match", () => {
    const scope = fixture();
    scope.original.pop();
    expect(compareProductionOtwPoReferenceCounts(verifyOtwPoReferenceScope(scope))).toEqual([
      "original PO references (total) expected 577, actual 576",
      "original PO references (retained) expected 11, actual 10",
    ]);
  });
  it("rejects a second original PO on a selected container", () => {
    const scope = fixture();
    scope.original[1].containerId = scope.original[0].containerId;
    expect(() => verifyOtwPoReferenceScope(scope)).toThrow("one original enrolled PO");
  });
});
