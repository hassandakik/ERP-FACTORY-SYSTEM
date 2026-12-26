import type { DataTableColumn } from "@/components/ui/data-table";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  convergenceReconciliationCatalog,
  convergenceReconciliationText,
  ConvergenceReconciliationMessage,
} from "@/i18n/catalog/convergence-reconciliation";

interface ConvergenceDiscrepancy {
  domain: "accounting" | "inventory";
  identity: string;
  code: string;
  expected: string;
  actual: string;
}

interface ConvergenceReport {
  companyId: number;
  accountingSnapshots: number;
  stockSnapshots: number;
  discrepancies: ConvergenceDiscrepancy[];
  clean: boolean;
}

interface RejectedEvidence {
  code: string;
  message: string;
}

const CONVERGENCE_RECONCILIATION_COLUMNS: DataTableColumn<ConvergenceDiscrepancy>[] = [
  {
    id: "domain",
    get header() {
      return convergenceReconciliationText("convergence-reconciliation.domain");
    },
    cell: (entry) => (
      <Badge variant={entry.domain === "accounting" ? "default" : "secondary"}>
        {entry.domain === "accounting" ? (
          <ConvergenceReconciliationMessage k="convergence-reconciliation.accounting" />
        ) : (
          <ConvergenceReconciliationMessage k="convergence-reconciliation.inventory" />
        )}
      </Badge>
    ),
  },
  {
    id: "record",
    get header() {
      return convergenceReconciliationText("convergence-reconciliation.record");
    },
    className: "font-mono text-xs in-data-[mobile-cards=true]:break-all",
    cell: (entry) => entry.identity,
  },
  {
    id: "finding",
    get header() {
      return convergenceReconciliationText("convergence-reconciliation.finding");
    },
    className: "font-mono text-xs in-data-[mobile-cards=true]:break-all",
    cell: (entry) => entry.code,
  },
  {
    id: "expected",
    get header() {
      return convergenceReconciliationText("convergence-reconciliation.expected");
    },
    numeric: true,
    className: "font-mono text-xs",
    cell: (entry) => entry.expected,
  },
  {
    id: "recorded",
    get header() {
      return convergenceReconciliationText("convergence-reconciliation.recorded");
    },
    numeric: true,
    className: "font-mono text-xs",
    cell: (entry) => entry.actual,
  },
];

/**
 * The convergence report, for the active company.
 *
 * The active company comes from the session on the server; there is no company
 * selector here, because the endpoint takes no companyId and adding one would
 * be the first step towards pointing this at another tenant's books.
 *
 * The reconciler compares what each document claims against the evidence
 * behind it — voucher against ledger entries against the Daybook mirror, stock
 * documents against the canonical movement journal — and reports what
 * disagrees. It never repairs anything, and this screen offers no way to: a
 * discrepancy is a fact to investigate, and a correction belongs in the
 * posting or reversal service that leaves its own evidence.
 *
 * The endpoint fails closed on evidence it cannot trust — a duplicated Daybook
 * mirror, a row that crossed a company boundary — answering 409 rather than a
 * clean report with the bad rows dropped. That case is shown as its own state
 * below, because "we could not trust the evidence" and "everything agrees" must
 * never look alike.
 *
 * That last rule is why the report is gated on `!rejected` and not merely on
 * `data`. A rejected *refresh* leaves the previous successful report in the
 * query cache while setting the error, so rendering on `data` alone would put
 * "Everything agrees" directly underneath "Evidence could not be trusted" — the
 * two states side by side, with the reassuring one describing a reconciliation
 * that no longer holds.
 */
export default function ConvergenceReconciliation() {
  const { t } = useModuleTranslation(convergenceReconciliationCatalog);
  const { data, error, isFetching, refetch } = useQuery<ConvergenceReport>({
    queryKey: ["/api/admin/convergence-reconciliation"],
    retry: false,
    staleTime: 60_000,
  });

  const rejected = readRejectedEvidence(error);
  const discrepancies = data?.discrepancies ?? [];
  const accountingCount = discrepancies.filter((entry) => entry.domain === "accounting").length;
  const inventoryCount = discrepancies.filter((entry) => entry.domain === "inventory").length;

  return (
    <div className="space-y-4 sm:p-4" data-testid="page-convergence-reconciliation">
      <PageHeader
        title={t("convergence-reconciliation.convergenceReconciliation")}
        subtitle={t("convergence-reconciliation.checkDocumentsAgainstThe")}
      >
        <Button
          variant="outline"
          onClick={voidAsync(() => refetch())}
          disabled={isFetching}
          data-testid="button-refresh"
        >
          <RefreshCw className={`me-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          {t("convergence-reconciliation.refresh")}
        </Button>
      </PageHeader>

      {rejected && <EvidenceRejectedCard rejected={rejected} />}

      {!rejected && data && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card data-testid="card-status">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  {t("convergence-reconciliation.status")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {data.clean ? (
                  <span className="flex items-center gap-2 font-medium text-success-soft-foreground">
                    <CheckCircle2 className="h-5 w-5" /> {t("convergence-reconciliation.everythingAgrees")}
                  </span>
                ) : (
                  <span className="flex items-center gap-2 font-medium text-destructive">
                    <AlertTriangle className="h-5 w-5" />
                    <span>{t("convergence-reconciliation.toInvestigate")}</span>
                    <span data-testid="text-discrepancy-count">{discrepancies.length}</span>
                  </span>
                )}
              </CardContent>
            </Card>

            <Card data-testid="card-accounting-snapshots">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  {t("convergence-reconciliation.vouchersChecked")}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold">{data.accountingSnapshots}</CardContent>
            </Card>

            <Card data-testid="card-stock-snapshots">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  {t("convergence-reconciliation.stockDocumentsChecked")}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold">{data.stockSnapshots}</CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-3">
                {t("convergence-reconciliation.discrepancies")}
                {discrepancies.length > 0 && (
                  <>
                    <Badge variant="outline" data-testid="badge-accounting-count">
                      <span>{t("convergence-reconciliation.accounting")}</span>
                      <span className="ms-1">{accountingCount}</span>
                    </Badge>
                    <Badge variant="outline" data-testid="badge-inventory-count">
                      <span>{t("convergence-reconciliation.inventory")}</span>
                      <span className="ms-1">{inventoryCount}</span>
                    </Badge>
                  </>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {discrepancies.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground" data-testid="text-no-discrepancies">
                  {t("convergence-reconciliation.everyDocumentCheckedAgrees")}
                </p>
              ) : (
                <DataTable
                  columns={CONVERGENCE_RECONCILIATION_COLUMNS}
                  rows={discrepancies}
                  rowKey={(entry) => `${entry.identity}:${entry.code}`}
                  rowProps={(entry) => ({ "data-testid": `row-${entry.identity}` })}
                  data-testid="table-discrepancies"
                />
              )}
            </CardContent>
          </Card>

          <p className="text-xs text-muted-foreground" data-testid="text-read-only-notice">
            {t("convergence-reconciliation.thisReportNeverChanges")}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * The 409 the endpoint answers with when it refuses to trust what it read.
 * Anything else is left to the ordinary error path.
 */
function readRejectedEvidence(error: unknown): RejectedEvidence | null {
  if (!error || typeof error !== "object") return null;
  const candidate = error as { status?: number; code?: unknown; message?: unknown };
  if (candidate.status !== 409) return null;

  const code = typeof candidate.code === "string" ? candidate.code : "CONVERGENCE_EVIDENCE_REJECTED";
  const message = typeof candidate.message === "string" ? candidate.message : "";
  return { code, message };
}

function EvidenceRejectedCard({ rejected }: { rejected: RejectedEvidence }) {
  const { t } = useModuleTranslation(convergenceReconciliationCatalog);
  return (
    <Card className="border-destructive/40" data-testid="card-evidence-rejected">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-destructive">
          <ShieldAlert className="h-5 w-5" /> {t("convergence-reconciliation.evidenceCouldNotBe")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p className="text-muted-foreground">{t("convergence-reconciliation.theReconciliationStoppedInstea")}</p>
        <p>
          <span className="font-mono text-xs">{rejected.code}</span>
        </p>
        <p>{rejected.message}</p>
      </CardContent>
    </Card>
  );
}
