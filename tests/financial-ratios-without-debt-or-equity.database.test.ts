import { describe, expect, it } from "vitest";
import { getFinancialRatios } from "../server/services/reports/financialReportsService";
import { withReportWorld } from "./helpers/reportCaseWorld";

describe("financial ratios", () => {
  it("gives ratios of zero, not infinity, to a company without debts or without equity", async () => {
    await withReportWorld(async (w) => {
      const none = await getFinancialRatios(w.companyId, undefined, undefined);
      expect(none.ratios).toMatchObject({ currentRatio: 0, debtToEquity: 0 });
      const [cash, capital] = [await w.ledger("Till", "Cash"), await w.ledger("Capital", "Equity")];
      const start = await w.voucher("Journal", "2026-01-05", { total: 100 });
      await w.entry(start, cash, 100, 0);
      await w.entry(start, capital, 0, 100);
      const debtFree = await getFinancialRatios(w.companyId, undefined, "2026-01-31");
      expect(debtFree.underlying).toMatchObject({ totalAssets: 100, totalLiabilities: 0, totalEquity: 100 });
      expect(debtFree.ratios).toMatchObject({ currentRatio: 0, debtToEquity: 0 });
      const loan = await w.ledger("Loan", "Liability");
      const borrowed = await w.voucher("Journal", "2026-01-06", { total: 100 });
      await w.entry(borrowed, cash, 100, 0);
      await w.entry(borrowed, loan, 0, 100);
      const withDebt = await getFinancialRatios(w.companyId, "2026-01-01", "2026-01-31");
      expect(withDebt.ratios).toMatchObject({ currentRatio: 2, debtToEquity: 1 });
    });
  });
});
