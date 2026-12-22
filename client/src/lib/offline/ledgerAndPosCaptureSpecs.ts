import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { type Spec, type CaptureSelection } from "./offlineCaptureSpecs";

export function ledgerAndPosCaptureSpecs(selected: CaptureSelection): Spec[][] {
  const result: Spec[][] = [];
  if (selected.ledgerMonthly) {
    const { accountId, year } = selected.ledgerMonthly;
    const query = new URLSearchParams({ startDate: `${year}-01-01`, endDate: `${year}-12-31` });
    result.push([
      {
        key: "ledgerMonthly",
        page: `/ledger-monthly/${accountId}`,
        url: OFFLINE_API.ledgerMonthlyPage(accountId, query),
        sourceUrl: OFFLINE_API.reports.ledgerMonthly(accountId, query),
        maxRows: 12,
        shape: "ledgerMonthly",
      },
    ]);
  }
  if (selected.ledgerPeriod) {
    const { accountId, year, month } = selected.ledgerPeriod;
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    const query = new URLSearchParams({ startDate, endDate });
    const path = `${accountId}/${year}/${month}`;
    result.push([
      {
        key: "ledgerPeriod",
        page: `/ledger-vouchers/${path}`,
        url: OFFLINE_API.ledgerPeriodPage(path, query),
        sourceUrl: OFFLINE_API.reports.ledgerPeriod(path, query),
        maxRows: 1,
        shape: "ledgerPeriod",
      },
    ]);
  }
  if (selected.posDaybook) {
    const { locationId, date } = selected.posDaybook;
    const normalQuery = new URLSearchParams({ startDate: date, endDate: date, locationId: String(locationId) });
    const sourceQuery = new URLSearchParams({ date, locationId: String(locationId) });
    result.push([
      {
        key: "posDaybook",
        page: "/pos-daybook",
        url: OFFLINE_API.vouchersPage(normalQuery),
        sourceUrl: OFFLINE_API.reports.posDaybook(sourceQuery),
        maxRows: 20_000,
        shape: "posDaybook",
      },
    ]);
  }
  return result;
}
