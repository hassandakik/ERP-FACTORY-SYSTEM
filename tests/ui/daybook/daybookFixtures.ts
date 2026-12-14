/** Shared fake data for the Daybook page tests. */
import { format } from "date-fns";
import type { RenderPageOptions } from "../pageHarness";
import type { FakeHandler, FakeRequest } from "../fakeApi";

type FakeReply = Awaited<ReturnType<Extract<FakeHandler, (request: FakeRequest) => unknown>>>;

// The Daybook opens on the local "today", so the fixtures must use it too.
const TODAY = new Date();
export const DAY = format(TODAY, "yyyy-MM-dd");
/** The same day as the Daybook displays it. */
export const DAY_LABEL = format(TODAY, "dd/MM/yyyy");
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
    const toDaybookPage = (payload: unknown): FakeReply => {
      if (!payload || typeof payload !== "object" || !("data" in payload) || !Array.isArray(payload.data))
        return payload as FakeReply;
      const source = payload as ReturnType<typeof page>;
      return {
        items: source.data.map((data) => ({ _type: "voucher", data })),
        page: source.page,
        limit: source.pageSize,
        total: source.total,
        totalPages: source.totalPages,
        hasNextPage: source.hasMore,
        summary: source.summary,
      };
    };
    api.get(
      "/api/daybook",
      typeof vouchers === "function"
        ? async (request) => toDaybookPage(await (vouchers as (request: unknown) => unknown)(request))
        : toDaybookPage(vouchers)
    );
    extra?.(api);
  };
}

/** Book balances per ledger account id, served by the balance endpoint the details dialog reads. */
export function ledgerBalances(balances: Record<number, string>): RenderPageOptions["api"] {
  return (api) =>
    api.get("/api/accounts/ledger/:id/balance", ({ params }) => ({ balance: balances[Number(params.id)] ?? "0" }));
}
