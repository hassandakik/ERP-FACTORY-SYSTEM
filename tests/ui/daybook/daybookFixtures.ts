/** Shared fake data for the Daybook page tests. */
import type { RenderPageOptions } from "../pageHarness";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";

// The page opens on today's date, so the fixtures use the same "today" the
// page computes rather than a fixed date that goes stale overnight.
export const DAY = getDefaultPeriodValue("today").fromDate;
/** DAY as the page shows it (dd/MM/yyyy). */
export const DAY_SHOWN = DAY.split("-").reverse().join("/");
export const ADMIN = { id: 1, role: "Admin", username: "admin" } as never;

export const voucher = (id: number, voucherType: string, totalAmount: string, over: Record<string, unknown> = {}) => ({
  id,
  voucherNumber: `${voucherType.slice(0, 3).toUpperCase()}-${id}`,
  voucherType,
  voucherDate: DAY,
  description: `${voucherType} desc ${id}`,
  totalAmount,
  optional: false,
  createdAt: `${DAY}T09:15:00.000Z`,
  ...over,
});

export const page = (data: unknown[], over: Record<string, unknown> = {}) => ({
  data,
  page: 1,
  pageSize: 100,
  total: data.length,
  totalPages: 1,
  hasMore: false,
  summary: {
    total: data.length,
    active: data.length,
    optional: 0,
    totalAmount: data.reduce((s: number, v) => s + Number((v as { totalAmount: string }).totalAmount), 0).toFixed(2),
  },
  ...over,
});

export const entry = (
  id: number,
  accountName: string,
  debitAmount: string,
  creditAmount: string,
  over: Record<string, unknown> = {}
) => ({
  id,
  accountName,
  debitAmount,
  creditAmount,
  narration: null,
  ...over,
});

/** Routes every Daybook render needs; `extra` adds the scenario's own. */
export function daybookApi(vouchers: unknown, extra?: RenderPageOptions["api"]): RenderPageOptions["api"] {
  return (api) => {
    api.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [] });
    api.get("/api/vouchers", vouchers as never);
    extra?.(api);
  };
}

/** Book balances per ledger account id, served by the balance endpoint the details dialog reads. */
export function ledgerBalances(balances: Record<number, string>): RenderPageOptions["api"] {
  return (api) =>
    api.get("/api/accounts/ledger/:id/balance", ({ params }) => ({ balance: balances[Number(params.id)] ?? "0" }));
}
