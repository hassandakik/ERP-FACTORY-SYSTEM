// Extracted from ./GroupConsolidationAccounting.tsx
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { label } from "./GroupConsolidationAccountingTypes";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Consolidation } from "@/pages/group-consolidation/GroupConsolidationAccountingTypes";
import type { useGroupConsolidationAccountingState } from "./useGroupConsolidationAccountingState";
import type { TransferReport } from "@/pages/group-consolidation/GroupConsolidationAccountingTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { groupConsolidationCatalog, groupConsolidationText } from "@/i18n/catalog/group-consolidation";

const EXPORT_BUTTON = { resource: "erp.accounts", "data-testid": "button-export-consolidation" } as const;

const kind = (value: string | undefined) =>
  value === "supplier"
    ? groupConsolidationText("group-consolidation.supplier")
    : groupConsolidationText("group-consolidation.ledger");

export function GroupConsolidationAccountingHeader({
  report,
  tab,
  from,
  asOf,
  onlyIssues,
  financialRows,
  transfers,
  companyName,
}: {
  report: UseQueryResult<Consolidation, Error>;
  tab: "pairs" | "trial" | "transfers" | "workpaper";
  from: string;
  asOf: string;
  onlyIssues: boolean;
  financialRows: ReturnType<typeof useGroupConsolidationAccountingState>["financialRows"];
  transfers: UseQueryResult<TransferReport, Error>;
  companyName: (id: number) => string;
}) {
  const { t: mt } = useModuleTranslation(groupConsolidationCatalog);
  return (
    <PageHeader
      title={mt("group-consolidation.intercompanyConsolidation")}
      subtitle={mt("group-consolidation.usdLedgerWorkpaperAcross")}
    >
      {report.data && tab === "pairs" && (
        <RowsExportMenu
          title={mt("group-consolidation.intercompanyPairs2")}
          period={{ from, to: asOf }}
          rows={report.data.pairs.filter((p) => !onlyIssues || p.status !== "matched" || p.reason)}
          columns={[
            { header: mt("group-consolidation.companies"), value: (p) => p.companyNames.join(" ↔ ") },
            { header: mt("group-consolidation.receivableUsd"), value: (p) => p.receivables, type: "number" },
            { header: mt("group-consolidation.payableUsd"), value: (p) => p.payables, type: "number" },
            { header: mt("group-consolidation.matchedUsd"), value: (p) => p.matchedUsd, type: "number" },
            { header: mt("group-consolidation.appliedUsd"), value: (p) => p.appliedUsd, type: "number" },
            { header: mt("group-consolidation.residualUsd"), value: (p) => p.differenceUsd, type: "number" },
            {
              header: mt("group-consolidation.review"),
              value: (p) => [label(p.status), p.reason].filter(Boolean).join(" — "),
            },
          ]}
          {...EXPORT_BUTTON}
        />
      )}
      {report.data && tab === "trial" && (
        <RowsExportMenu
          title={mt("group-consolidation.consolidatedTrialBalance")}
          period={{ from, to: asOf }}
          rows={financialRows}
          columns={[
            { header: mt("group-consolidation.company"), value: (r) => r.companyName },
            { header: mt("group-consolidation.account"), value: (r) => `${r.code ?? r.accountKind}: ${r.name}` },
            { header: mt("group-consolidation.class"), value: (r) => r.financialClass },
            { header: mt("group-consolidation.bookedUsd"), value: (r) => r.bookedUsd, type: "number" },
            { header: mt("group-consolidation.periodMovement"), value: (r) => r.periodMovementUsd, type: "number" },
            { header: mt("group-consolidation.elimination"), value: (r) => r.eliminationUsd, type: "number" },
            { header: mt("group-consolidation.adjustedUsd"), value: (r) => r.adjustedUsd, type: "number" },
          ]}
          {...EXPORT_BUTTON}
        />
      )}
      {transfers.data && tab === "transfers" && (
        <RowsExportMenu
          title={mt("group-consolidation.intercompanyTransfers")}
          period={{ from, to: asOf }}
          rows={transfers.data.rows.filter((t) => !onlyIssues || t.status !== "matched")}
          columns={transferColumns(companyName)}
          {...EXPORT_BUTTON}
        />
      )}
      {report.data && tab === "workpaper" && (
        <RowsExportMenu
          title={mt("group-consolidation.eliminationWorkpaper2")}
          period={{ from, to: asOf }}
          rows={report.data.eliminations}
          columns={[
            {
              header: mt("group-consolidation.debitInternalPayable"),
              value: (e) => `${companyName(e.debitCompanyId)} · ${kind(e.debitAccountKind)} #${e.debitAccountId}`,
            },
            {
              header: mt("group-consolidation.creditInternalReceivable"),
              value: (e) => `${companyName(e.creditCompanyId)} · ${kind(e.creditAccountKind)} #${e.creditAccountId}`,
            },
            { header: mt("group-consolidation.usdEachSide"), value: (item) => item.amountUsd, type: "number" },
          ]}
          {...EXPORT_BUTTON}
        />
      )}
    </PageHeader>
  );
}

function transferColumns(
  companyName: (id: number) => string
): readonly import("@/components/export/RowsExportMenu").RowsExportColumn<
  import("./GroupConsolidationAccountingTypes").Transfer
>[] {
  return [
    { header: groupConsolidationText("group-consolidation.transfer"), value: (t) => `#${t.transferId} · ${t.type}` },
    { header: groupConsolidationText("group-consolidation.date"), value: (t) => t.transferDate },
    { header: groupConsolidationText("group-consolidation.fromCompany"), value: (t) => companyName(t.fromCompanyId) },
    { header: groupConsolidationText("group-consolidation.toCompany"), value: (t) => companyName(t.toCompanyId) },
    {
      header: groupConsolidationText("group-consolidation.sourceUsd"),
      value: (t) => t.amountSourceUsd,
      type: "number",
    },
    {
      header: groupConsolidationText("group-consolidation.fromVoucher"),
      value: (t) =>
        t.fromVoucherId
          ? (t.fromVoucherNumber ?? "#" + t.fromVoucherId)
          : groupConsolidationText("group-consolidation.missing"),
    },
    {
      header: groupConsolidationText("group-consolidation.fromIntercoGl"),
      value: (t) => t.sourceSideUsd ?? groupConsolidationText("group-consolidation.missing"),
    },
    {
      header: groupConsolidationText("group-consolidation.toVoucher"),
      value: (t) =>
        t.toVoucherId
          ? (t.toVoucherNumber ?? "#" + t.toVoucherId)
          : groupConsolidationText("group-consolidation.missing"),
    },
    {
      header: groupConsolidationText("group-consolidation.toIntercoGl"),
      value: (t) => t.destinationSideUsd ?? groupConsolidationText("group-consolidation.missing"),
    },
    { header: groupConsolidationText("group-consolidation.status"), value: (t) => label(t.status) },
    { header: groupConsolidationText("group-consolidation.explanation"), value: (t) => t.explanation },
  ];
}
