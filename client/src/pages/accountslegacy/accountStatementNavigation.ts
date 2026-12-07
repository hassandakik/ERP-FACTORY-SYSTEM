import { VOUCHER_TAB_MAP } from "./useAccountsLegacyModelConstants";

/**
 * Build an account statement deep link on the CURRENT company's Accounts route.
 * This works for ERP, Factory, Properties, and any other company types sharing
 * the Accounts view, without switching the source tab's account selection.
 */
export function buildAccountStatementTabUrl(
  currentHref: string,
  account: { accountId: number; type: string },
  period: { fromDate?: string | null; toDate?: string | null },
): string {
  const url = new URL(currentHref);
  url.searchParams.set("accountId", String(account.accountId));
  url.searchParams.set("accountType", account.type);

  if (period.fromDate) url.searchParams.set("startDate", period.fromDate);
  else url.searchParams.delete("startDate");

  if (period.toDate) url.searchParams.set("endDate", period.toDate);
  else url.searchParams.delete("endDate");

  return `${url.pathname}${url.search}${url.hash}`;
}

/** Open the voucher without replacing the current account statement. */
export async function openAccountVoucherTab(
  modePrefix: string,
  voucher: { voucherId: number; voucherType?: string | null },
  browser: Pick<Window, "open"> = window,
  fetchVoucher: typeof fetch = fetch
): Promise<void> {
  const id = voucher.voucherId;
  if (!Number.isSafeInteger(id) || id <= 0) return;
  const rawType = (voucher.voucherType || "").toLowerCase().replace(/\s+/g, "");

  if (rawType === "sales" || rawType === "pos") {
    browser.open(`${modePrefix.replace(/^\/erp/, "")}/pos/edit/${id}`, "_blank", "noopener,noreferrer");
    return;
  }

  if (rawType === "purchase") {
    // Reserve the tab during the actual click, before the asynchronous
    // purchase-order lookup, so browser popup blockers do not reject it.
    const tab = browser.open("about:blank", "_blank");
    if (!tab) return;
    tab.opener = null;
    let path = `${modePrefix}/vouchers?edit=${id}&tab=purchase`;
    try {
      const response = await fetchVoucher(`/api/vouchers/${id}/view-entries`, { credentials: "include" });
      const data = response.ok ? await response.json() : null;
      const po = data && !Array.isArray(data) ? data.purchaseOrder : null;
      if (po?.containerId) path = `${modePrefix}/containers/${po.containerId}`;
    } catch {
      // Keep the direct voucher URL as the fallback.
    }
    if (!tab.closed) tab.location.replace(path);
    return;
  }

  const tab = VOUCHER_TAB_MAP[rawType] ?? "journal";
  browser.open(`${modePrefix}/vouchers?edit=${id}&tab=${tab}`, "_blank", "noopener,noreferrer");
}
