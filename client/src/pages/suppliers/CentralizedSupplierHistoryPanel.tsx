import { PaginationBar } from "@/components/PaginationBar";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import type { Dispatch, SetStateAction } from "react";
import { DataTable } from "@/components/ui/data-table";
import { useState } from "react";
import { OriginalSupplierArchive } from "./OriginalSupplierArchive";
import { useQuery } from "@tanstack/react-query";
import { ErrorState, LoadingState, EmptyState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import { getAppDate } from "@/lib/queryClient";
import { apiGet } from "@/lib/api/request";
import { downloadJson } from "@/lib/downloadBlob";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog, suppliersText } from "@/i18n/catalog/suppliers";

export type History = {
  historyDigest: string;
  history: {
    sourceSupplierId: number;
    sourceCompanyId: number;
    targetSupplierId: number;
    cutoverDate: string;
    opening: string;
    originalClosing: string;
    originalSupplier: { name: string; code: string };
    rows: Array<{
      entryId: number;
      companyName: string | null;
      companyId: number;
      voucherNumber: string;
      voucherType: string;
      bookedDate: string;
      narration: string | null;
      description: string | null;
      debit: string | null;
      credit: string | null;
      transactionCurrency: string;
      transactionDebit: string | null;
      transactionCredit: string | null;
      countsInHistoricalBalance: boolean;
      deleted: boolean;
      optional: boolean;
    }>;
    purchaseOrders: Array<{
      poId: number;
      poNumber: string;
      companyId: number;
      containerNumber: string | null;
      containerStatus: string | null;
    }>;
  };
};
type Response = {
  propertiesCompanyId: number;
  targetSupplierId: number;
  displayOnly: true;
  countsInCurrentLedger: false;
  histories: History[];
  continuityHold?: string | null;
  continuity?: {
    asOf: string;
    opening: string;
    combinedClosing: string;
    liveTargetClosing: string;
    difference: string;
    bridgeRows: Array<{ sourceSupplierId: number; voucherId: number; signedAmount: string }>;
    rows: Array<{
      entryId: number;
      origin: string;
      companyId: number;
      bookedDate: string;
      voucherNumber: string;
      description: string | null;
      narration: string | null;
      debitUsd: string;
      creditUsd: string;
      runningBalance: string;
    }>;
  } | null;
};

const SUPPLIER_HISTORY_PATH = "/api/intercompany-container-trading/supplier-history";

/** Shows or hides the original history. */
function HistoryToggleButton({ open, setOpen }: { open: boolean; setOpen: Dispatch<SetStateAction<boolean>> }) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11 whitespace-normal"
      aria-expanded={open}
      onClick={() => setOpen((current) => !current)}
    >
      {open ? t("suppliers.hideOriginalSupplierHistory") : t("suppliers.originalSupplierHistory")}
    </Button>
  );
}

/** The first hundred lines of the combined statement, and more as the reader goes down. */
function useStatementRows(response: Response | undefined, scope: string) {
  const all = response?.continuity?.rows ?? [];
  const { page, pageSize, totalPages, setPage, paginate } = useClientTablePagination(all.length, 100, scope);
  return { rows: paginate(all), bar: { page, pageSize, totalPages, total: all.length, onPageChange: setPage } };
}

export function CentralizedSupplierHistoryPanel({
  supplierId,
  hideBalances = false,
}: {
  supplierId: number;
  hideBalances?: boolean;
}) {
  const { t, tNode } = useModuleTranslation(suppliersCatalog);
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  const asOf = getAppDate();
  const companyId = selectedCompany?.id ?? 0;
  const enabled =
    hasRolePermission(selectedCompany?.role, "system.developer") &&
    selectedCompany?.companyType === "properties" &&
    supplierId > 0;
  const history = useQuery<Response>({
    queryKey: [SUPPLIER_HISTORY_PATH, companyId, supplierId, asOf],
    enabled: enabled && open && !hideBalances,
    queryFn: async () => {
      const result = await apiGet<Response>(SUPPLIER_HISTORY_PATH, {
        query: { targetSupplierId: supplierId, asOf },
      }).catch(() => {
        throw new Error(suppliersText("suppliers.historicalSupplierArchiveIs"));
      });
      if (
        result.targetSupplierId !== supplierId ||
        result.propertiesCompanyId !== companyId ||
        !result.displayOnly ||
        result.countsInCurrentLedger !== false
      )
        throw new Error(suppliersText("suppliers.archiveScopeMismatch"));
      return result;
    },
    retry: false,
  });
  const statement = useStatementRows(history.data, `${companyId}|${supplierId}`);
  if (!enabled || hideBalances) return null;
  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border bg-card p-3 print:hidden"
      data-testid="centralized-supplier-history"
    >
      <HistoryToggleButton open={open} setOpen={setOpen} />
      {open && (
        <>
          <p className="text-xs text-muted-foreground">{t("suppliers.historicalEvidenceOnlyThese")}</p>
          {history.isLoading && <LoadingState title={t("suppliers.loadingArchive")} />}
          {history.isError && (
            <ErrorState
              title={t("suppliers.historicalArchiveUnavailable")}
              description={history.error.message}
              actionLabel={t("suppliers.tryAgain")}
              onAction={() => void history.refetch()}
            />
          )}
          {history.data?.histories.length === 0 && <EmptyState title={t("suppliers.noCommittedSupplierCentralizat")} />}
          {history.data?.continuityHold && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive [overflow-wrap:anywhere]">
              {tNode("suppliers.combinedStatementHeldThe", { continuityHold: history.data.continuityHold })}
            </p>
          )}
          {history.data?.continuity && (
            <div className="min-w-0 space-y-3 rounded-lg border p-3">
              <h4 className="text-sm font-semibold">{t("suppliers.combinedSupplierStatementHisto")}</h4>
              <ContinuitySummary continuity={history.data.continuity} />
              <div
                className="max-h-80 min-w-0 overflow-auto"
                role="region"
                aria-label={t("suppliers.combinedSupplierStatement")}
                tabIndex={0}
              >
                <DataTable
                  columns={[
                    { id: "date", header: t("suppliers.date"), value: (row) => row.bookedDate },
                    {
                      id: "origin",
                      header: t("suppliers.originCompany"),
                      cell: (row) => (
                        <>
                          {row.origin === "original-history" ? t("suppliers.original") : t("suppliers.properties")} #
                          {row.companyId}
                        </>
                      ),
                    },
                    { id: "voucher", header: t("suppliers.voucher"), value: (row) => row.voucherNumber },
                    {
                      id: "narration",
                      header: t("suppliers.narration"),
                      value: (row) => row.narration ?? row.description,
                      phone: "wide",
                      className: "whitespace-normal [overflow-wrap:anywhere]",
                    },
                    { id: "debit", header: t("suppliers.debit"), value: (row) => row.debitUsd, numeric: true },
                    { id: "credit", header: t("suppliers.credit"), value: (row) => row.creditUsd, numeric: true },
                    {
                      id: "running",
                      header: t("suppliers.runningBalance"),
                      value: (row) => row.runningBalance,
                      numeric: true,
                      className: "font-semibold",
                    },
                  ]}
                  rows={statement.rows}
                  rowKey={(row) => row.entryId}
                />
              </div>
              <PaginationBar {...statement.bar} />
              <div className="flex min-w-0 flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadJson(history.data?.continuity, `supplier-continuity-${supplierId}-${asOf}.json`)
                  }
                >
                  {t("suppliers.downloadReconciledStatement")}
                </Button>
              </div>
            </div>
          )}
          {history.data?.histories.map((entry) => (
            <OriginalSupplierArchive key={entry.history.sourceSupplierId} {...entry} />
          ))}
        </>
      )}
    </section>
  );
}

function ContinuitySummary({ continuity }: { continuity: NonNullable<Response["continuity"]> }) {
  const { tNode } = useModuleTranslation(suppliersCatalog);
  return (
    <p className="text-xs">
      {tNode("suppliers.openingClosingLedgerDifference", {
        opening: continuity.opening,
        combinedClosing: continuity.combinedClosing,
        difference: continuity.difference,
        count: continuity.bridgeRows.length,
      })}
    </p>
  );
}
