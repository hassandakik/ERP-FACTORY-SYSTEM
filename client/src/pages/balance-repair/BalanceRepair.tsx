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
import { balanceRepairCatalog, BalanceRepairMessage } from "@/i18n/catalog/balance-repair";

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
      <PageHeader
        title={t("balance-repair.balanceRepairTool")}
        subtitle="Scans rent ledger amounts, voucher entries, inter-company transfer integrity, and deposit flags. Fixes drift with full undo support."
      />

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
                { id: "module", header: "Module", cell: (d) => <ModuleBadge module={d.module} /> },
                { id: "tenant", header: "Tenant", className: "font-medium", cell: (d) => d.tenantName },
                { id: "unit", header: "Unit", className: "text-muted-foreground", cell: (d) => d.unitLabel },
                { id: "period", header: "Period", cell: (d) => `${MONTHS[d.month - 1]} ${d.year}` },
                {
                  id: "stored",
                  header: "Stored Paid",
                  align: "end",
                  className: "text-muted-foreground font-mono",
                  cell: (d) => formatFixed(d.storedPaid),
                },
                {
                  id: "actual",
                  header: "Actual Paid",
                  align: "end",
                  className: "font-mono",
                  cell: (d) => formatFixed(d.computedPaid),
                },
                {
                  id: "drift",
                  header: "Drift",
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
      {phase === "scanned" && scan && scan.orphanedTransfers.length > 0 && (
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
                { id: "from", header: "From", className: "font-medium", cell: (d) => d.fromCompanyName },
                { id: "to", header: "To", className: "font-medium", cell: (d) => d.toCompanyName },
                {
                  id: "description",
                  header: "Description",
                  className: "text-muted-foreground text-sm max-w-xs truncate",
                  cell: (d) => d.description || "—",
                },
                { id: "date", header: "Date", className: "text-muted-foreground", cell: (d) => d.transferDate },
                {
                  id: "amount",
                  header: "Amount",
                  align: "end",
                  className: "font-mono",
                  cell: (d) => formatFixed(d.amount),
                },
                {
                  id: "side",
                  header: "Broken Side",
                  cell: (d) => (
                    <Badge variant="outline">
                      {d.orphanedSide === "FROM" ? t("balance-repair.sourceSide") : t("balance-repair.destinationSide")}
                    </Badge>
                  ),
                },
                { id: "issue", header: "Issue", cell: (d) => <IssueBadge issue={d.issue} /> },
              ]}
              rows={scan.orphanedTransfers}
              rowKey={(d) => d.transferId}
              rowProps={(d) => ({ "data-testid": `row-orphan-${d.transferId}` })}
            />
          </CardContent>
        </Card>
      )}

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
            {applied.ledger} ledger row{applied.ledger !== 1 ? "s" : ""} &middot; {applied.vouchers} voucher
            {applied.vouchers !== 1 ? "s" : ""} re-posted &middot; {applied.orphans} orphaned transfer
            {applied.orphans !== 1 ? "s" : ""} cleaned &middot; {applied.deposits} deposit flag
            {applied.deposits !== 1 ? "s" : ""} fixed. Click{" "}
            <strong>
              <BalanceRepairMessage k="balance-repair.undoRepair" />
            </strong>{" "}
            to revert all changes.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  );
}
