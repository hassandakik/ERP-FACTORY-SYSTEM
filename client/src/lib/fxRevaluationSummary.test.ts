import { afterEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "./queryClient";
import { fxRevaluationSummary, readFxRevaluation, refreshAfterFxRevaluation } from "./fxRevaluationSummary";

afterEach(() => vi.restoreAllMocks());

describe("what the revaluation after a rate save did", () => {
  it("reads the outcome from the answer, or nothing when there is none", async () => {
    expect(await readFxRevaluation(Response.json({ fxRevaluation: { status: "skipped" } }))).toEqual({
      status: "skipped",
    });
    expect(await readFxRevaluation(Response.json({}))).toBeNull();
    expect(await readFxRevaluation(new Response("saved"))).toBeNull();
  });

  it.each([
    ["1250.5", "FX gain $1,250.50"],
    ["-3", "FX loss $3.00"],
    ["0", "no net gain or loss"],
    [undefined, "no net gain or loss"],
  ])("states a posted net of %s as %s", (netGainUsd, text) => {
    expect(fxRevaluationSummary({ status: "posted", voucherNumber: "JV-9", netGainUsd, lines: [1, 2] })).toEqual({
      description: `FX revaluation JV-9 posted for 2 account(s): ${text}.`,
      problem: false,
    });
  });

  it("flags accounts it could not revalue, naming the first five", () => {
    const unresolvedAccounts = ["A", "B", "C", "D", "E", "F", "G"];
    expect(fxRevaluationSummary({ status: "posted", unresolvedAccounts })).toEqual({
      description:
        "FX revaluation  posted for 0 account(s): no net gain or loss. Not revalued (original currency unresolved): A, B, C, D, E and 2 more.",
      problem: true,
    });
    expect(fxRevaluationSummary({ status: "nothing_to_post", unresolvedAccounts: ["A"] })).toEqual({
      description:
        "Balances are already at this rate; no FX revaluation was needed. Not revalued (original currency unresolved): A.",
      problem: true,
    });
  });

  it("says when nothing was posted", () => {
    expect(fxRevaluationSummary(null).problem).toBe(false);
    expect(fxRevaluationSummary({ status: "nothing_to_post" }).problem).toBe(false);
    expect(fxRevaluationSummary({ status: "skipped", reason: "period closed" })).toEqual({
      description: "The rate was saved, but the FX revaluation was not posted: period closed.",
      problem: true,
    });
    expect(fxRevaluationSummary({ status: "failed" }).description).toContain("unknown reason");
  });

  it("refreshes ledgers and vouchers only after a posting", () => {
    queryClient.setQueryData(["/api/vouchers", 1], []);
    queryClient.setQueryData(["/api/locations"], []);
    const stale = (key: unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
    refreshAfterFxRevaluation({ status: "skipped" });
    expect(stale(["/api/vouchers", 1])).toBe(false);
    refreshAfterFxRevaluation({ status: "posted" });
    expect(stale(["/api/vouchers", 1])).toBe(true);
    expect(stale(["/api/locations"])).toBe(false);
    queryClient.clear();
  });
});
