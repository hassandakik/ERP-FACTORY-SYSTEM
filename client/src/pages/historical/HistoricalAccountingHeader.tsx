// Extracted from ./HistoricalAccounting.tsx
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import type { Workpaper } from "@/pages/historical/useHistoricalAccountingStateTypes";
import type { useHistoricalAccountingState } from "./useHistoricalAccountingState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { historicalCatalog, historicalText } from "@/i18n/catalog/historical";

export const prettify = (s: string) => s.replaceAll("_", " ").replace(/\b\w/g, (k) => k.toUpperCase());

export function HistoricalAccountingHeader({
  selected,
  section,
  from,
  asOf,
  accounts,
  vouchers,
}: {
  selected: Workpaper | undefined;
  section: "trial" | "timeline" | "matching" | "stock" | "limits";
  from: string;
  asOf: string;
  accounts: ReturnType<typeof useHistoricalAccountingState>["accounts"];
  vouchers: ReturnType<typeof useHistoricalAccountingState>["vouchers"];
}) {
  const { t } = useModuleTranslation(historicalCatalog);
  return (
    <PageHeader
      title={t("historical.historicalAccountingAsOf")}
      subtitle={t("historical.retrospectiveCompanyLedgerAt")}
    >
      {selected && section === "trial" && (
        <RowsExportMenu
          title={t("historical.historicalTrialBalance")}
          period={{ from, to: asOf }}
          rows={accounts}
          columns={[
            { header: t("historical.account"), value: (r) => `${r.code ?? r.kind}: ${r.name}` },
            { header: t("historical.kind"), value: (r) => r.kind },
            { header: t("historical.type"), value: (r) => r.accountType },
            { header: t("historical.openingDr"), value: (r) => r.openingDebit, type: "number" },
            { header: t("historical.openingCr"), value: (r) => r.openingCredit, type: "number" },
            { header: t("historical.activityDr"), value: (r) => r.periodDebit, type: "number" },
            { header: t("historical.activityCr"), value: (r) => r.periodCredit, type: "number" },
            { header: t("historical.closingDr"), value: (r) => r.closingDebit, type: "number" },
            { header: t("historical.closingCr"), value: (r) => r.closingCredit, type: "number" },
          ]}
          resource="erp.accounts"
          data-testid="button-export-historical-accounting"
        />
      )}
      {selected && section === "timeline" && (
        <RowsExportMenu
          title={t("historical.historicalPostingChronology")}
          period={{ from, to: asOf }}
          rows={vouchers}
          columns={chronologyColumns()}
          resource="erp.accounts"
          data-testid="button-export-historical-accounting"
        />
      )}
      {selected && section === "matching" && (
        <RowsExportMenu
          title={t("historical.historicalReconciliationEviden")}
          period={{ from, to: asOf }}
          rows={selected.reconciliationEvidence.items}
          columns={[
            { header: t("historical.source"), value: (r) => prettify(r.source) },
            { header: t("historical.count"), value: (r) => r.total, type: "number" },
            { header: t("historical.recordedAfterward"), value: (r) => r.recordedAfterAsOf, type: "number" },
            { header: t("historical.currentlyVoided"), value: (r) => r.voidedCurrently, type: "number" },
            { header: t("historical.voidedAfterward"), value: (r) => r.voidedAfterAsOf, type: "number" },
          ]}
          resource="erp.accounts"
          data-testid="button-export-historical-accounting"
        />
      )}
    </PageHeader>
  );
}

function chronologyColumns(): readonly import("@/components/export/RowsExportMenu").RowsExportColumn<{
  id: number;
  voucher_number: string;
  voucher_type: string;
  booked_on: string;
  created_on: string;
  deleted_on: string | null;
  currency: string;
  source_module: string | null;
  debit_base: string;
  credit_base: string;
  posted_now: boolean;
  late_created: boolean;
  later_retired: boolean;
}>[] {
  return [
    { header: historicalText("historical.voucher"), value: (v) => v.voucher_number },
    {
      header: historicalText("historical.type"),
      value: (v) => `${v.voucher_type} · ${v.source_module ?? "legacy"} · ${v.currency}`,
    },
    { header: historicalText("historical.effective"), value: (v) => v.booked_on },
    { header: historicalText("historical.recorded"), value: (v) => v.created_on },
    { header: historicalText("historical.retired"), value: (v) => v.deleted_on },
    { header: historicalText("historical.bookedDrUsd"), value: (v) => v.debit_base, type: "number" },
    { header: historicalText("historical.bookedCrUsd"), value: (v) => v.credit_base, type: "number" },
    {
      header: historicalText("historical.evidence"),
      value: (v) =>
        [
          v.late_created ? historicalText("historical.enteredLaterEffectiveEarlier") : "",
          v.later_retired ? historicalText("historical.retiredAfterAsOf") : "",
          !v.posted_now ? historicalText("historical.notInCurrentLive") : "",
        ]
          .filter(Boolean)
          .join("; "),
    },
  ];
}
