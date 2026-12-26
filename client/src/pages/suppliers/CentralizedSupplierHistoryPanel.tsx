import { useState } from "react";
import { OriginalSupplierArchive } from "./OriginalSupplierArchive";
import { useQuery } from "@tanstack/react-query";
import { ErrorState, LoadingState, EmptyState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCompany } from "@/contexts/CompanyContext";
import { getAppDate } from "@/lib/queryClient";
import { apiGet } from "@/lib/api/request";
import { downloadJson } from "@/lib/downloadBlob";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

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
  const [page, setPage] = useState(0);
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
        throw new Error("Historical supplier archive is unavailable");
      });
      if (
        result.targetSupplierId !== supplierId ||
        result.propertiesCompanyId !== companyId ||
        !result.displayOnly ||
        result.countsInCurrentLedger !== false
      )
        throw new Error("Archive scope mismatch");
      return result;
    },
    retry: false,
  });
  if (!enabled || hideBalances) return null;
  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border bg-card p-3 print:hidden"
      data-testid="centralized-supplier-history"
    >
      <Button
        type="button"
        variant="outline"
        className="min-h-11 whitespace-normal"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? t("suppliers.hideOriginalSupplierHistory") : t("suppliers.originalSupplierHistory")}
      </Button>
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
                <Table mobileLayout="cards">
                  <TableHeader>
                    <TableRow>
                      {["Date", "Origin / company", "Voucher", "Narration", "Debit", "Credit", "Running balance"].map(
                        (x) => (
                          <TableHead key={x}>{x}</TableHead>
                        )
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.data.continuity.rows.slice(page * 100, (page + 1) * 100).map((r) => (
                      <TableRow key={r.entryId}>
                        <TableCell>{r.bookedDate}</TableCell>
                        <TableCell>
                          {r.origin === "original-history" ? t("suppliers.original") : t("suppliers.properties")} #
                          {r.companyId}
                        </TableCell>
                        <TableCell>{r.voucherNumber}</TableCell>
                        <TableCell data-mobile-cell="wide" className="whitespace-normal [overflow-wrap:anywhere]">
                          {r.narration ?? r.description}
                        </TableCell>
                        <TableCell className="text-end tabular-nums">{r.debitUsd}</TableCell>
                        <TableCell className="text-end tabular-nums">{r.creditUsd}</TableCell>
                        <TableCell className="text-end font-semibold tabular-nums">{r.runningBalance}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex min-w-0 flex-wrap gap-2">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                  {t("suppliers.previous")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={(page + 1) * 100 >= history.data.continuity.rows.length}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t("suppliers.next")}
                </Button>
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
