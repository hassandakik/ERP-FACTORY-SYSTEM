// Extracted from ./HistoricalAccounting.tsx to keep that module under the source-size cap.
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import type { Workpaper, Stock } from "./useHistoricalAccountingStateTypes";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { historicalCatalog, historicalText } from "@/i18n/catalog/historical";

async function read<T>(url: string): Promise<T> {
  const r = await fetch(url, { credentials: "include" });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.message ?? historicalText("historical.historicalAccountingReportUnav"));
  return body as T;
}

export function useHistoricalAccountingState() {
  const { t } = useModuleTranslation(historicalCatalog);
  const [location] = useLocation();
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const origin = location.startsWith("/factory/")
    ? "/factory"
    : location.startsWith("/properties/")
      ? "/properties"
      : "";
  const [asOf, setAsOf] = useState("");
  const [from, setFrom] = useState("");
  const [section, setSection] = useState<"trial" | "timeline" | "matching" | "stock" | "limits">("trial");
  const [search, setSearch] = useState("");
  const [includeZero, setIncludeZero] = useState(false);
  const [showRetired, setShowRetired] = useState(true);
  const params = new URLSearchParams();
  if (asOf) params.set("asOfDate", asOf);
  if (from) params.set("fromDate", from);
  const report = useQuery<Workpaper>({
    queryKey: ["/api/accounting/history/report", companyId, asOf, from],
    queryFn: () => read("/api/accounting/history/report?" + params.toString()),
    enabled: !!companyId,
    retry: false,
  });
  const stock = useQuery<Stock>({
    queryKey: ["/api/accounting/history/erp-stock", companyId, asOf],
    queryFn: () => read("/api/accounting/history/erp-stock?asOfDate=" + asOf),
    enabled: !!companyId && section === "stock" && !!asOf,
    retry: false,
  });
  const selected = report.data;
  const accounts = useMemo(() => buildAccounts(selected, includeZero, search), [selected, includeZero, search]);
  const vouchers = useMemo(
    () => selected?.postingEvidence.documents.filter((v) => showRetired || !v.deleted_on) ?? [],
    [selected, showRetired]
  );
  const links = [
    [t("historical.bankCashFx"), origin + "/accounting/monetary-fx"],
    [t("historical.rentalAccounting"), origin + "/accounting/rentals"],
    [t("historical.intercompany"), origin + "/accounting/consolidation"],
    ...(origin === ""
      ? [
          [t("historical.erpInventoryAudit"), "/accounting/erp-inventory"],
          [t("historical.factoryProductionAudit"), "/accounting/factory-production"],
        ]
      : []),
    ...(origin === "/factory" ? [[t("historical.factoryProductionAudit"), "/factory/accounting/production"]] : []),
  ];
  return {
    accounts,
    asOf,
    from,
    includeZero,
    links,
    report,
    search,
    section,
    selected,
    setAsOf,
    setFrom,
    setIncludeZero,
    setSearch,
    setSection,
    setShowRetired,
    showRetired,
    stock,
    vouchers,
  };
}

export type HistoricalState = ReturnType<typeof useHistoricalAccountingState>;
/** Cards below the period card show only once its report has loaded. */
export type SelectedReport = { selected: NonNullable<HistoricalState["selected"]> };

function buildAccounts(
  selected: Workpaper | undefined,
  includeZero: boolean,
  search: string
): {
  kind: string;
  id: number | null;
  code: string | null;
  name: string;
  accountType: string | null;
  openingDebit: string;
  openingCredit: string;
  periodDebit: string;
  periodCredit: string;
  closingDebit: string;
  closingCredit: string;
  deleted: boolean;
}[] {
  return (
    selected?.balance.rows.filter(
      (r) =>
        (includeZero || Math.abs(Number(r.closingDebit)) + Math.abs(Number(r.closingCredit)) > 0.005) &&
        (!search ||
          [r.name, r.code, r.kind, r.accountType].some((v) =>
            String(v ?? "")
              .toLowerCase()
              .includes(search.toLowerCase())
          ))
    ) ?? []
  );
}

export function HistoricalAccountingSection({
  vouchers,
}: Pick<ReturnType<typeof useHistoricalAccountingState>, "vouchers">) {
  const { t } = useModuleTranslation(historicalCatalog);
  return (
    <div className="max-h-[520px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
      <MobileCardsTable data-mobile-card-density="compact" className="w-full text-sm">
        <thead>
          <tr className="border-b text-start">
            <th className="p-2">{t("historical.voucher")}</th>
            <th className="p-2">{t("historical.effective")}</th>
            <th className="p-2">{t("historical.recorded")}</th>
            <th className="p-2">{t("historical.retired")}</th>
            <th className="p-2 text-end">{t("historical.bookedDrCrUsd")}</th>
            <th className="p-2">{t("historical.evidence")}</th>
          </tr>
        </thead>
        <tbody>
          {vouchers.map((v) => (
            <tr key={v.id} className="border-b align-top">
              <td className="p-2">
                {v.voucher_number}
                <div className="text-xs">
                  {v.voucher_type} · {v.source_module ?? t("historical.legacy")} · {v.currency}
                </div>
              </td>
              <td className="p-2">{v.booked_on}</td>
              <td className="p-2">{v.created_on}</td>
              <td className="p-2">{v.deleted_on ?? "—"}</td>
              <td className="p-2 text-end tabular-nums">
                {v.debit_base} / {v.credit_base}
              </td>
              <td className="p-2">
                {v.late_created ? t("historical.enteredLaterEffectiveEarlier") : ""}
                {v.later_retired && <div>{t("historical.retiredAfterAsOf")}</div>}
                {!v.posted_now && <div className="text-muted-foreground">{t("historical.notInCurrentLive")}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}

type TrialAccount = ReturnType<typeof useHistoricalAccountingState>["accounts"][number];

/**
 * Historical trial balance rules over the complete report rows. Opening,
 * activity and closing debit/credit columns are amounts and are never filter
 * options; the report totals above the table keep the full balance.
 */
export const historicalTrialColumns = defineLoadedTableColumns(
  ["account", "kind", "accountType"] as const,
  {
    get account() {
      return historicalText("historical.account");
    },
    get kind() {
      return historicalText("historical.kind");
    },
    get accountType() {
      return historicalText("historical.type");
    },
  },
  { account: "text", kind: "text", accountType: "text" },
  {
    account: (r: TrialAccount) => `${r.code ?? r.kind}: ${r.name}`,
    kind: (r: TrialAccount) => r.kind || null,
    accountType: (r: TrialAccount) => r.accountType || null,
  }
);

export function HistoricalTrialBalanceTable({
  accounts,
  scope,
}: Pick<ReturnType<typeof useHistoricalAccountingState>, "accounts"> & {
  /** Changes with company and period, so a new report starts with no rules. */
  scope: string;
}) {
  const { t } = useModuleTranslation(historicalCatalog);
  const rules = useToolbarColumnRules(
    accounts,
    historicalTrialColumns,
    scope,
    "historical-trial",
    t("historical.trialBalanceColumnFilters")
  );
  return (
    <>
      {rules.controls}
      {rules.noMatches && <p className="p-2 text-sm text-muted-foreground">{t("historical.noAccountsMatchThese")}</p>}
      <div className="max-h-[660px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
        <MobileCardsTable data-mobile-card-density="compact" className="w-full text-sm">
          <thead>
            <tr className="border-b text-start">
              <th className="p-2">{t("historical.account")}</th>
              <th className="p-2">{t("historical.kindType")}</th>
              <th className="p-2 text-end">{t("historical.openingDr")}</th>
              <th className="p-2 text-end">{t("historical.openingCr")}</th>
              <th className="p-2 text-end">{t("historical.activityDr")}</th>
              <th className="p-2 text-end">{t("historical.activityCr")}</th>
              <th className="p-2 text-end">{t("historical.closingDr")}</th>
              <th className="p-2 text-end">{t("historical.closingCr")}</th>
            </tr>
          </thead>
          <tbody>
            {rules.filteredRows.map((r, i) => (
              <tr
                key={r.kind + ":" + r.id + ":" + i}
                className="border-b"
                data-testid={"row-historical-trial-" + r.kind + "-" + r.id}
              >
                <td className="p-2">
                  {r.code ?? r.kind}: {r.name}
                </td>
                <td className="p-2">
                  {r.kind}
                  <div className="text-xs text-muted-foreground">{r.accountType}</div>
                </td>
                {(
                  [
                    r.openingDebit,
                    r.openingCredit,
                    r.periodDebit,
                    r.periodCredit,
                    r.closingDebit,
                    r.closingCredit,
                  ] as string[]
                ).map((v, j) => (
                  <td key={j} className="p-2 text-end tabular-nums">
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
      </div>
    </>
  );
}
