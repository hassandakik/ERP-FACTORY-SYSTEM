import { formatFixed } from "@/lib/format";
import { getErrorDetails } from "@shared/errorUtils";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/ui/data-table";
import { apiRequest } from "@/lib/queryClient";
import { Loader2, AlertTriangle, CheckCircle2, ScanSearch, Wrench, Undo2, Building2, Link2Off } from "lucide-react";
import { IssueBadge, MONTHS, ModuleBadge, useBalanceRepairState } from "./useBalanceRepairState";
import { BalanceRepairMissingEntriesCard } from "./BalanceRepairMissingEntriesCard";
import { BalanceRepairDepositMismatchesCard } from "./BalanceRepairDepositMismatchesCard";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { balanceRepairCatalog, BalanceRepairMessage, balanceRepairText } from "@/i18n/catalog/balance-repair";

// ── Main ───────────────────────────────────────────────────────────────────
export default function BalanceRepair() {
  const { t, tNode } = useModuleTranslation(balanceRepairCatalog);
  const { applied, applyFixes, phase, runScan, scan, setApplied, setPhase, setScan, setUndoRun, undoRun, toast } =
    useBalanceRepairState();

  async function undoFixes() {
    if (!undoRun) return;
    setPhase("undoing");
    try {
      const res = await apiRequest("POST", "/api/admin/repair-balances/undo", {
        repairRunId: undoRun.repairRunId,
        snapshot: undoRun.snapshot,
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      setUndoRun(null);
      setApplied(null);
      setScan(null);
      setPhase("idle");
      toast({ title: t("balance-repair.undoComplete"), description: t("balance-repair.allChangesReverted") });
    } catch (e) {
      toast({ title: t("balance-repair.undoFailed"), description: getErrorDetails(e).message, variant: "destructive" });
      setPhase("applied");
    }
  }

  const busy = ["scanning", "applying", "undoing"].includes(phase);
  const total = scan?.totalDiscrepancies ?? 0;

  const renderCardContent = () => (
    <CardContent className="flex flex-wrap gap-3">
      <Button variant="outline" onClick={voidAsync(runScan)} disabled={busy} data-testid="button-scan-balances">
        {phase === "scanning" ? (
          <Loader2 className="me-2 h-4 w-4 animate-spin" />
        ) : (
          <ScanSearch className="me-2 h-4 w-4" />
        )}
        {t("balance-repair.scanIssues")}
      </Button>
      {phase === "scanned" && total > 0 && (
        <Button onClick={voidAsync(applyFixes)} disabled={busy} data-testid="button-apply-fixes">
          {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Wrench className="me-2 h-4 w-4" />}
          {tNode("balance-repair.applyFixes", { count: Number(total), total })}
        </Button>
      )}
      {phase === "applied" && undoRun && (
        <Button variant="outline" onClick={voidAsync(undoFixes)} disabled={busy} data-testid="button-undo-repair">
          {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Undo2 className="me-2 h-4 w-4" />}
          {t("balance-repair.undoRepair")}
        </Button>
      )}
    </CardContent>
  );
  return (
    <div className="p-4 md:p-6 w-full min-w-0 max-w-full space-y-6">
      <PageHeader title={t("balance-repair.balanceRepairTool")} subtitle={t("balance-repair.scansRentLedgerAmounts")} />

      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          {tNode("balance-repair.toolChecksFourAreas", {
            strong: <strong>{t("balance-repair.rentLedgerPaid")}</strong>,
            strong2: <strong>{t("balance-repair.missingDebitCredit")}</strong>,
            strong3: <strong>{t("balance-repair.orphanedInterCompany")}</strong>,
            strong4: <strong>{t("balance-repair.tenantGuarantee")}</strong>,
          })}
        </AlertDescription>
      </Alert>
      {/* Actions */}
      <Card>
        <CardHeader>
          <CardTitle>{t("balance-repair.runRepairAudit")}</CardTitle>
          <CardDescription>{t("balance-repair.scanFirstPreviewAll")}</CardDescription>
        </CardHeader>
        {renderCardContent()}
      </Card>

      {/* Applied summary */}
      {renderRepairSummary(phase, applied)}

      {/* All clear */}
      {phase === "scanned" && scan && total === 0 && (
        <Card>
          <CardContent className="flex items-center gap-3 py-6">
            <CheckCircle2 className="h-6 w-6 text-success-soft-foreground shrink-0" />
            <p className="text-sm">{t("balance-repair.allChecksPassedNo")}</p>
          </CardContent>
        </Card>
      )}

      {/* Section 1: Ledger drift */}
      {phase === "scanned" && scan && scan.ledgerDrifts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              {t("balance-repair.rentLedgerDrift")}
              <Badge variant="destructive" className="ms-1">
                {scan.ledgerDrifts.length}
              </Badge>
            </CardTitle>
            <CardDescription>{t("balance-repair.storedPaidAmount")}</CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={[
                { id: "module", header: t("balance-repair.module"), cell: (d) => <ModuleBadge module={d.module} /> },
                {
                  id: "tenant",
                  header: t("balance-repair.tenant"),
                  className: "font-medium",
                  cell: (d) => d.tenantName,
                },
                {
                  id: "unit",
                  header: t("balance-repair.unit"),
                  className: "text-muted-foreground",
                  cell: (d) => d.unitLabel,
                },
                { id: "period", header: t("balance-repair.period"), cell: (d) => `${MONTHS[d.month - 1]} ${d.year}` },
                {
                  id: "stored",
                  header: t("balance-repair.storedPaid"),
                  align: "end",
                  className: "text-muted-foreground font-mono",
                  cell: (d) => formatFixed(d.storedPaid),
                },
                {
                  id: "actual",
                  header: t("balance-repair.actualPaid"),
                  align: "end",
                  className: "font-mono",
                  cell: (d) => formatFixed(d.computedPaid),
                },
                {
                  id: "drift",
                  header: t("balance-repair.drift"),
                  align: "end",
                  cell: (d) => <Badge variant="destructive">{formatFixed(d.diff)}</Badge>,
                },
              ]}
              rows={scan.ledgerDrifts}
              rowKey={(d) => d.id}
              rowProps={(d) => ({ "data-testid": `row-ledger-drift-${d.id}` })}
            />
          </CardContent>
        </Card>
      )}

      {/* Section 2: Missing voucher entries */}
      {renderMissingVoucherEntries(phase, scan)}

      {/* Section 3: Orphaned transfer sides */}
      {phase === "scanned" && scan && scan.orphanedTransfers.length > 0 && <BrokenTransfersCard scan={scan} />}

      {/* Section 4: Deposit flag mismatches */}
      {renderDepositMismatches(phase, scan)}
    </div>
  );
}

function renderDepositMismatches(
  phase: ReturnType<typeof useBalanceRepairState>["phase"],
  scan: ReturnType<typeof useBalanceRepairState>["scan"]
) {
  return (
    phase === "scanned" &&
    scan &&
    scan.depositFlagMismatches.length > 0 && <BalanceRepairDepositMismatchesCard scan={scan} />
  );
}

function renderMissingVoucherEntries(
  phase: ReturnType<typeof useBalanceRepairState>["phase"],
  scan: ReturnType<typeof useBalanceRepairState>["scan"]
) {
  return (
    phase === "scanned" &&
    scan &&
    scan.voucherEntryMissing.length > 0 && <BalanceRepairMissingEntriesCard scan={scan} />
  );
}

function renderRepairSummary(
  phase: ReturnType<typeof useBalanceRepairState>["phase"],
  applied: ReturnType<typeof useBalanceRepairState>["applied"]
) {
  const t = balanceRepairText;
  return (
    phase === "applied" &&
    applied && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success-soft-foreground" />
            <BalanceRepairMessage k="balance-repair.repairApplied" />
          </CardTitle>
          <CardDescription>
            {[
              t("balance-repair.ledgerRows", { count: applied.ledger }),
              t("balance-repair.vouchersReposted", { count: applied.vouchers }),
              t("balance-repair.orphansCleaned", { count: applied.orphans }),
              t("balance-repair.depositFlagsFixed", { count: applied.deposits }),
            ].join(" · ")}
            .{" "}
            <BalanceRepairMessage
              k="balance-repair.undoToRevertAll"
              params={{ undo: <strong>{t("balance-repair.undoRepair")}</strong> }}
            />
          </CardDescription>
        </CardHeader>
      </Card>
    )
  );
}

function BrokenTransfersCard({ scan }: { scan: NonNullable<ReturnType<typeof useBalanceRepairState>["scan"]> }) {
  const { t } = useModuleTranslation(balanceRepairCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Link2Off className="h-5 w-5" />
          {t("balance-repair.orphanedTransfer")}
          <Badge variant="destructive" className="ms-1">
            {scan.orphanedTransfers.length}
          </Badge>
        </CardTitle>
        <CardDescription>{t("balance-repair.theseInterCompany")}</CardDescription>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={[
            {
              id: "from",
              header: t("balance-repair.from"),
              className: "font-medium",
              cell: (d) => d.fromCompanyName,
            },
            { id: "to", header: t("balance-repair.to"), className: "font-medium", cell: (d) => d.toCompanyName },
            {
              id: "description",
              header: t("balance-repair.description"),
              className: "text-muted-foreground text-sm max-w-xs truncate",
              cell: (d) => d.description || "—",
            },
            {
              id: "date",
              header: t("balance-repair.date"),
              className: "text-muted-foreground",
              cell: (d) => d.transferDate,
            },
            {
              id: "amount",
              header: t("balance-repair.amount"),
              align: "end",
              className: "font-mono",
              cell: (d) => formatFixed(d.amount),
            },
            {
              id: "side",
              header: t("balance-repair.brokenSide"),
              cell: (d) => (
                <Badge variant="outline">
                  {d.orphanedSide === "FROM" ? t("balance-repair.sourceSide") : t("balance-repair.destinationSide")}
                </Badge>
              ),
            },
            { id: "issue", header: t("balance-repair.issue"), cell: (d) => <IssueBadge issue={d.issue} /> },
          ]}
          rows={scan.orphanedTransfers}
          rowKey={(d) => d.transferId}
          rowProps={(d) => ({ "data-testid": `row-orphan-${d.transferId}` })}
        />
      </CardContent>
    </Card>
  );
}
