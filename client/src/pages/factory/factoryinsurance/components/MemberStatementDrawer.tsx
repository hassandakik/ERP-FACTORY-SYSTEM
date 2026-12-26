import { labelSet } from "@/i18n/labelSet";
import type { DataTableColumn } from "@/components/ui/data-table";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
/**
 * MemberStatementDrawer — extracted sub-component.
 *
 * Extracted from FactoryInsurance.tsx during the Phase 4 god-file split.
 */
import { useMemo } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { getQueryFn } from "@/lib/queryClient";

import { useQuery } from "@tanstack/react-query";
import { Shield, FileText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { DataTable } from "@/components/ui/data-table";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { InsuranceMember, LedgerEntry } from "../types";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText, FactoryStaffMessage } from "@/i18n/catalog/factory-staff";

const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const entryColumns = defineLoadedTableColumns(
  ["date", "voucher"] as const,
  labelSet({ date: "factory-staff.date2", voucher: "factory-staff.voucher2" }, factoryStaffText),
  { date: "date", voucher: "text" },
  { date: (r: LedgerEntry) => day(r.voucherDate), voucher: (r: LedgerEntry) => r.voucherNumber }
);

function useMemberEntries(memberId: number) {
  const { selectedCompany } = useCompany();

  return useQuery<LedgerEntry[]>({
    queryKey: ["/api/insurance/members", selectedCompany?.id, memberId, "entries", selectedCompany?.role],
    placeholderData: () => undefined,
    enabled: !!selectedCompany,
    queryFn: (context) =>
      getQueryFn<LedgerEntry[]>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/insurance/members/${memberId}/entries`],
      }),
  });
}

const VOUCHER_TO_DESCRIPTION_COLUMNS: DataTableColumn<LedgerEntry>[] = [
  {
    id: "voucher",
    header: <FactoryStaffMessage k="factory-staff.voucher2" />,
    className: "font-mono text-xs",
    cell: (e) => e.voucherNumber,
  },
  {
    id: "description",
    header: <FactoryStaffMessage k="factory-staff.description" />,
    className: "text-muted-foreground text-sm max-w-xs truncate",
    cell: (e) => e.narration || e.description || "—",
  },
];

export function MemberStatementDrawer({ member, onClose }: { member: InsuranceMember; onClose: () => void }) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const { formatDisplayDate } = useDateFormat();
  const { data: entries = [], isLoading, isError, refetch } = useMemberEntries(member.id);
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    isLoading || isError ? [] : entries,
    entryColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, member.id, isLoading, isError]),
    "insurance-statement",
    t("factory-staff.insuranceStatementFilters")
  );
  const shown = isError ? entries : rules.filteredRows;
  const { totalDebit, totalCredit } = useMemo(() => {
    let totalDebit = 0;
    let totalCredit = 0;
    for (const entry of entries) {
      totalDebit += parseFloat(entry.debitAmount || "0");
      totalCredit += parseFloat(entry.creditAmount || "0");
    }
    return { totalCredit, totalDebit };
  }, [entries]);

  return (
    <Sheet open onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-2xl flex flex-col gap-0 p-0">
        <SheetHeader className="px-6 pt-6 pb-4 border-b">
          <SheetTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4" />
            {tNode("factory-staff.insuranceStatement", { name: member.name })}
          </SheetTitle>
          <p className="text-sm text-muted-foreground">
            {member.nationality && <span>{member.nationality} · </span>}
            {member.positionWorking && <span>{member.positionWorking} · </span>}
            <span>{tNode("factory-staff.started", { startDate: formatDisplayDate(member.startDate) })}</span>
          </p>
          <InsuranceStatementExportMenu member={member} entries={entries} />
        </SheetHeader>

        <div className="flex-1 overflow-auto p-6">
          {isLoading ? (
            <LoadingState className="py-12" />
          ) : isError && entries.length === 0 ? (
            <ErrorState onAction={() => void refetch()} actionLabel={t("factory-staff.tryAgain")} className="py-12" />
          ) : entries.length === 0 ? (
            <EmptyState icon={FileText} title={t("factory-staff.noEntriesPostedYet")} className="py-12" />
          ) : (
            <div className="space-y-4">
              <InsuranceStatementTotals {...{ totalCredit, totalDebit }} />

              {rules.controls}
              {rules.noMatches && (
                <p className="text-sm text-muted-foreground">{t("factory-staff.noStatementEntriesMatch")}</p>
              )}
              <DataTable
                columns={[
                  {
                    id: "date",
                    header: t("factory-staff.date2"),
                    className: "whitespace-nowrap",
                    cell: (e) => formatDisplayDate(e.voucherDate),
                  },
                  ...VOUCHER_TO_DESCRIPTION_COLUMNS,
                  {
                    id: "credit",
                    header: t("factory-staff.credit"),
                    numeric: true,
                    className: "font-mono",
                    cell: (e) =>
                      parseFloat(e.creditAmount || "0") > 0
                        ? formatDisplayUsd(parseFloat(e.creditAmount || "0"), 2)
                        : "—",
                  },
                  {
                    id: "debit",
                    header: t("factory-staff.debit"),
                    numeric: true,
                    className: "font-mono",
                    cell: (e) =>
                      parseFloat(e.debitAmount || "0") > 0
                        ? formatDisplayUsd(parseFloat(e.debitAmount || "0"), 2)
                        : "—",
                  },
                ]}
                rows={shown}
                rowKey={(e) => e.id}
                chunked
                rowProps={(e) => ({ "data-testid": `row-entry-${e.id}` })}
              />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

function InsuranceStatementTotals({ totalCredit, totalDebit }: { totalCredit: number; totalDebit: number }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-3">
      <Card>
        <CardContent className="pt-3 pb-3">
          <p className="text-xs text-muted-foreground">{t("factory-staff.totalCredited")}</p>
          <p className="text-lg font-bold">{formatDisplayUsd(totalCredit, 2)}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-3 pb-3">
          <p className="text-xs text-muted-foreground">{t("factory-staff.totalDebited")}</p>
          <p className="text-lg font-bold">{formatDisplayUsd(totalDebit, 2)}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-3 pb-3">
          <p className="text-xs text-muted-foreground">{t("factory-staff.netBalance")}</p>
          <p className="text-lg font-bold">{formatDisplayUsd(totalCredit - totalDebit, 2)}</p>
        </CardContent>
      </Card>
    </div>
  );
}

function InsuranceStatementExportMenu({ member, entries }: { member: InsuranceMember; entries: LedgerEntry[] }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { formatDisplayDate } = useDateFormat();
  return (
    <RowsExportMenu
      title={t("factory-staff.insuranceStatement2")}
      filters={[{ label: t("factory-staff.member"), value: member.name }]}
      rows={entries}
      columns={[
        { header: t("factory-staff.date2"), value: (e) => formatDisplayDate(e.voucherDate) },
        { header: t("factory-staff.voucher2"), value: (e) => e.voucherNumber },
        { header: t("factory-staff.description"), value: (e) => e.narration || e.description },
        {
          header: t("factory-staff.creditUsd"),
          value: (e) => (parseFloat(e.creditAmount || "0") > 0 ? parseFloat(e.creditAmount || "0") : null),
          type: "number",
        },
        {
          header: t("factory-staff.debitUsd"),
          value: (e) => (parseFloat(e.debitAmount || "0") > 0 ? parseFloat(e.debitAmount || "0") : null),
          type: "number",
        },
      ]}
      resource="factory.accounting"
      className="self-start"
      data-testid="button-export-insurance-statement"
    />
  );
}
