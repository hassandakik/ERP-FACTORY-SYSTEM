/** Shared fake data for the All Daybook (Transaction Journal) tests. */
import { defined } from "@shared/defined";
import type { RenderPageOptions } from "../pageHarness";
import type { FakeHandler } from "../fakeApi";

export const COMPANIES = [
  { id: 4, name: "GC Lshi" },
  { id: 5, name: "GC Kitwe" },
];

export const jv = (
  id: number,
  voucherType: string,
  totalAmount: string,
  companyId = 4,
  over: Record<string, unknown> = {}
) => ({
  id,
  companyId,
  companyName: defined(
    COMPANIES.find((c) => c.id === companyId),
    "...ANIES.find((c) => c.id === companyId)"
  ).name,
  voucherNumber: `${voucherType.slice(0, 3).toUpperCase()}-${id}`,
  voucherType,
  voucherDate: "2026-12-02",
  totalAmount,
  currency: "USD",
  optional: false,
  description: `${voucherType} for ${id}`,
  narration: null,
  deletedAt: null,
  ...over,
});

export const JOURNAL = {
  vouchers: [jv(101, "Payment", "250"), jv(102, "Receipt", "150000", 5, { currency: "CFA" }), jv(103, "Sales", "410")],
  total: 3,
  page: 1,
  totalPages: 1,
  companies: COMPANIES,
  summary: [
    { companyId: 4, companyName: "GC Lshi", currency: "USD", voucherCount: 2, totalDebits: "660", totalCredits: "660" },
    {
      companyId: 5,
      companyName: "GC Kitwe",
      currency: "CFA",
      voucherCount: 1,
      totalDebits: "150000",
      totalCredits: "150000",
    },
  ],
};

export function journalApi(transactions: FakeHandler, extra?: RenderPageOptions["api"]): RenderPageOptions["api"] {
  return (api) => {
    api.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [] });
    api.get("/api/user-preferences", { hiddenTransactionJournalVoucherIds: [] });
    api.get("/api/global/transactions/voucher-types", ["Payment", "Receipt", "Sales"]);
    api.get("/api/global/transactions", transactions);
    extra?.(api);
  };
}
