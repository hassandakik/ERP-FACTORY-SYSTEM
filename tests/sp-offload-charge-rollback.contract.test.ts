import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { moduleFamilyFiles } from "../scripts/lib/readModuleFamily.mjs";

/**
 * The offload handler is split into step modules under the file-size policy.
 * These checks are about the order things happen in, so the handler is read
 * the way it runs: each step's source is placed right after the line that
 * calls it (a step is named after its file).
 */
function readHandlerInExecutionOrder(file: string): string {
  const [original, ...steps] = moduleFamilyFiles(file);
  let flow = readFileSync(original, "utf8");
  for (const step of steps) {
    const call = `${basename(step).replace(/\.ts$/, "")}(`;
    const callAt = flow.indexOf(call);
    if (callAt < 0) throw new Error(`${basename(step)} is never called by the offload handler`);
    const lineEnd = flow.indexOf("\n", callAt);
    flow = `${flow.slice(0, lineEnd + 1)}${readFileSync(step, "utf8")}\n${flow.slice(lineEnd + 1)}`;
  }
  return flow;
}

const source = readHandlerInExecutionOrder(resolve(process.cwd(), "server/routes/sp/spOffloadRoutes.ts"));

describe("SP offload charge atomic rollback contract", () => {
  it("keeps prepaid usage and later charge validation inside the same transaction", () => {
    const transactionStart = source.indexOf("db.transaction");
    const prepaidUpdate = source.indexOf("amount_used_usd");
    const paidNowValidation = source.indexOf('charge.chargeType === "paid_now"');
    const bankCompanyScope = source.indexOf("eq(bankAccounts.companyId, companyId)");

    expect(transactionStart).toBeGreaterThan(-1);
    expect(prepaidUpdate).toBeGreaterThan(transactionStart);
    expect(paidNowValidation).toBeGreaterThan(prepaidUpdate);
    expect(bankCompanyScope).toBeGreaterThan(paidNowValidation);
  });

  it("throws on invalid paid-now ownership instead of continuing with partial state", () => {
    const paidNow = source.indexOf('charge.chargeType === "paid_now"');
    const ownership = source.indexOf("eq(bankAccounts.companyId, companyId)", paidNow);
    const failure = source.indexOf("Bank account #${charge.creditBankAccountId} not found for this company", ownership);

    expect(paidNow).toBeGreaterThan(-1);
    expect(ownership).toBeGreaterThan(paidNow);
    expect(failure).toBeGreaterThan(ownership);
    expect(source.slice(ownership, failure + 100)).toContain("throw new Error");
  });

  it("keeps every state-changing offload write after the transaction boundary", () => {
    const transactionStart = source.indexOf("db.transaction");
    const mutationSites = [
      // Phase 22 C: vouchers post through the engine inside the transaction.
      "postFactoryVoucherTx(tx",
      ".insert(spOffloads)",
      ".insert(spOffloadCharges)",
      ".insert(spStockMovements)",
      "adjustSpInventoryAtomic(tx",
    ];

    for (const mutation of mutationSites) {
      expect(
        source.indexOf(mutation, transactionStart),
        `${mutation} must stay inside the transactional offload path`
      ).toBeGreaterThan(transactionStart);
    }
  });

  it("does not introduce an inner catch that can swallow charge validation failures", () => {
    const transactionStart = source.indexOf("db.transaction");
    const prepaidUpdate = source.indexOf("amount_used_usd", transactionStart);
    const bankFailure = source.indexOf(
      "Bank account #${charge.creditBankAccountId} not found for this company",
      prepaidUpdate
    );
    const between = source.slice(prepaidUpdate, bankFailure);

    expect(prepaidUpdate).toBeGreaterThan(transactionStart);
    expect(bankFailure).toBeGreaterThan(prepaidUpdate);
    expect(between).not.toMatch(/catch\s*\(/);
  });
});
