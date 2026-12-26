import { balanceRepairText } from "@/i18n/catalog/balance-repair";
// Extracted from ./BalanceRepair.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { errorToast } from "@/lib/errorToast";
import { apiRequest } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { balanceRepairCatalog } from "@/i18n/catalog/balance-repair";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ── Types ──────────────────────────────────────────────────────────────────
interface LedgerDrift {
  id: number;
  contractId: number;
  year: number;
  month: number;
  module: string;
  tenantName: string;
  unitLabel: string;
  storedPaid: number;
  computedPaid: number;
  diff: number;
}

interface VoucherEntryMissing {
  paymentId: number;
  voucherId: number;
  contractId: number;
  module: string;
  tenantName: string;
  unitLabel: string;
  amount: number;
  paymentDate: string;
  cashAccountName: string;
  unitType: string;
  issue: "EMPTY_VOUCHER" | "SOFT_DELETED_VOUCHER";
}

interface OrphanedTransfer {
  transferId: number;
  description: string;
  amount: number;
  transferDate: string;
  fromCompanyName: string;
  toCompanyName: string;
  orphanedSide: "FROM" | "TO";
  orphanedVoucherId: number;
  issue: "SOFT_DELETED" | "EMPTY_ENTRIES";
}

export interface DepositFlagMismatch {
  contractId: number;
  tenantName: string;
  unitLabel: string;
  module: string;
  guaranteeAmount: number;
  voucherAmount?: number;
  flagValue: boolean;
  voucherExists: boolean;
  issue: "STALE_FLAG" | "MISSING_FLAG" | "AMOUNT_MISMATCH";
}

interface ScanResult {
  ledgerDrifts: LedgerDrift[];
  voucherEntryMissing: VoucherEntryMissing[];
  orphanedTransfers: OrphanedTransfer[];
  depositFlagMismatches: DepositFlagMismatch[];
  totalDiscrepancies: number;
}

type Phase = "idle" | "scanning" | "scanned" | "applying" | "applied" | "undoing";

export function ModuleBadge({ module }: { module: string }) {
  const { t } = useModuleTranslation(balanceRepairCatalog);
  const label =
    module === "ERP"
      ? t("balance-repair.erpShops")
      : module === "FACTORY"
        ? t("balance-repair.factory")
        : t("balance-repair.properties");
  return <Badge variant="secondary">{label}</Badge>;
}

export function IssueBadge({ issue }: { issue: string }) {
  const { t } = useModuleTranslation(balanceRepairCatalog);
  const labels: Record<string, string> = {
    STALE_FLAG: t("balance-repair.noLedgerEntry2"),
    MISSING_FLAG: t("balance-repair.flagNotSet"),
    AMOUNT_MISMATCH: t("balance-repair.amountMismatch"),
    EMPTY_VOUCHER: t("balance-repair.voucherHasNoEntries"),
    SOFT_DELETED_VOUCHER: t("balance-repair.voucherWasDeleted"),
    SOFT_DELETED: t("balance-repair.voucherSoftDeleted"),
    EMPTY_ENTRIES: t("balance-repair.voucherHasNoEntries"),
  };
  return <Badge variant="destructive">{labels[issue] ?? issue}</Badge>;
}

export function useBalanceRepairState() {
  const { t } = useModuleTranslation(balanceRepairCatalog);
  const { toast } = useToast();
  const [phase, setPhase] = useState<Phase>("idle");
  const [scan, setScan] = useState<ScanResult | null>(null);
  // The run apply recorded (its id identifies it to undo) and the snapshot it returned.
  const [undoRun, setUndoRun] = useState<{ repairRunId: number; snapshot: unknown } | null>(null);
  const [applied, setApplied] = useState<{
    ledger: number;
    vouchers: number;
    orphans: number;
    deposits: number;
  } | null>(null);

  async function runScan() {
    setPhase("scanning");
    setScan(null);
    setUndoRun(null);
    setApplied(null);
    try {
      const res = await apiRequest("GET", "/api/admin/repair-balances/scan");
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      const data: ScanResult = await res.json();
      setScan(data);
      setPhase("scanned");
      toast({
        title: t("balance-repair.scanComplete"),
        description: scanSummary(data),
      });
    } catch (e) {
      toast({ title: t("balance-repair.scanFailed"), description: getErrorDetails(e).message, variant: "destructive" });
      setPhase("idle");
    }
  }

  async function applyFixes() {
    setPhase("applying");
    try {
      const res = await apiRequest("POST", "/api/admin/repair-balances/apply", {});
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      const data = await res.json();
      setUndoRun({ repairRunId: data.repairRunId, snapshot: data.snapshot });
      setApplied({
        ledger: data.ledgerFixed,
        vouchers: data.voucherEntriesFixed,
        orphans: data.orphansFixed,
        deposits: data.depositsFixed,
      });
      setScan(null);
      setPhase("applied");
      toast({
        title: t("balance-repair.fixesApplied"),
        description: t("balance-repair.ledgerRowSVoucher", {
          ledgerFixed: data.ledgerFixed,
          voucherEntriesFixed: data.voucherEntriesFixed,
          orphansFixed: data.orphansFixed,
          depositsFixed: data.depositsFixed,
        }),
      });
    } catch (e) {
      toast(errorToast(t("balance-repair.repairFailed"), getErrorDetails(e).message));
      setPhase("scanned");
    }
  }
  return { applied, applyFixes, phase, runScan, scan, setApplied, setPhase, setScan, setUndoRun, undoRun, toast };
}

function scanSummary(data: { totalDiscrepancies: number }): string {
  return data.totalDiscrepancies === 0
    ? balanceRepairText("balance-repair.noDiscrepanciesFoundEverything")
    : balanceRepairText("balance-repair.foundIssues", {
        count: Number(data.totalDiscrepancies),
        totalDiscrepancies: data.totalDiscrepancies,
      });
}
