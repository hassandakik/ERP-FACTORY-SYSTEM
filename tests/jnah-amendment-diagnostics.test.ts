import { describe, expect, it } from "vitest";
import { safeAmendmentPrecheckCode } from "../server/services/intercompany/partialReturnAmendmentRefusal";

describe("historical receipt refusal diagnostics", () => {
  it("identifies exact known stock and ledger refusal codes", () => {
    expect(safeAmendmentPrecheckCode(Error("AMENDMENT_NEGATIVE_STOCK"))).toBe("AMENDMENT_NEGATIVE_STOCK");
    expect(safeAmendmentPrecheckCode(Error("AMENDMENT_LEDGER_TARGET_OR_FX_UNSUPPORTED"))).toBe(
      "AMENDMENT_LEDGER_TARGET_OR_FX_UNSUPPORTED"
    );
  });
  it("classifies a known immutable guard hidden inside a query error without exposing the query", () => {
    const dbError = Object.assign(Error("Historical amendment stock does not reconcile"), {
      code: "P0001",
      detail: "private detail",
    });
    expect(safeAmendmentPrecheckCode(Error("Failed query: private SQL and params", { cause: dbError }))).toBe(
      "AMENDMENT_COMMIT_STOCK_MISMATCH"
    );
  });
  it("never returns arbitrary exception text", () => {
    expect(safeAmendmentPrecheckCode(Error("AMENDMENT_PRIVATE_TOKEN_123"))).toBe("AMENDMENT_PRECHECK_REFUSED");
    expect(
      safeAmendmentPrecheckCode(
        Error("Failed query: secret", { cause: Object.assign(Error("confidential"), { code: "23514" }) })
      )
    ).toBe("SQLSTATE_23514");
  });
});
