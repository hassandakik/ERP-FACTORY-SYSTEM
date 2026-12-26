/**
 * Phase 7 — order-wide, supervisor-signed reconciliation.
 * Mounted on the EXISTING All Trips comparison page (not a separate menu).
 */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileCheck2, Loader2, ShieldCheck, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import FactoryDispatchCombinedInvoicePanel from "./FactoryDispatchCombinedInvoicePanel";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

export interface DispatchOrderReconciliation {
  orderId: number;
  loadingStatus: string;
  fingerprint: string;
  ready: boolean;
  blockingReasons: string[];
  summary: {
    originalLoadedBales: number;
    physicallyScannedBales: number;
    signedFinancialBales: number;
    unshippedBales: number;
    unexpectedScans: number;
    duplicateScans: number;
    goodsSubtotal: string;
    billableChargesTotal: string;
    discountTotal: string;
    customerTotal: string;
    existingOrderChargeTotal: string;
    tripCount: number;
    postedTrips: number;
    openTrips: number;
  };
  trips: Array<{
    dispatchId: string;
    dispatchNumber: number;
    physicalStatus: string;
    financialStatus: string;
    physicallyScannedBales: number;
    postedBales: number;
    goodsSubtotal: string;
    billableChargesTotal: string;
    discountTotal: string;
    customerTotal: string;
    postingId: string | null;
    erpPoFileStatus: "GENERATED_NOT_CONFIRMED_IMPORTED" | "NOT_GENERATED";
    exportedPoNumber: string | null;
  }>;
  includedPostingIds: string[];
  warnings: string[];
  approval: null | {
    fingerprint: string;
    approvedAt: string;
    approvedByUserId: string;
    reason: string;
    includedPostingIds: string[];
    customerTotal: string;
  };
  approvalCurrent: boolean;
  canApprove: boolean;
}
interface Props {
  value: DispatchOrderReconciliation | null;
  loading: boolean;
  error: string | null;
  orderId: number;
  companyId: number | null | undefined;
  isSupervisor: boolean;
  onRefresh: () => void;
}
const currency = (s: string) => {
  const n = Number(s);
  return Number.isFinite(n) ? formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
};
const errText = (e: unknown) =>
  e instanceof Error ? e.message : factoryLoadingText("factory-loading.couldNotApproveOrder");
export default function FactoryDispatchOrderFinancialReview({
  value,
  loading,
  error,
  orderId,
  companyId,
  isSupervisor,
  onRefresh,
}: Props) {
  const { t: mt } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: async () => {
      if (!value || !value.ready || !value.canApprove || !isSupervisor || !open) {
        throw new Error(mt("factory-loading.refreshAndReviewAll"));
      }
      const res = await apiRequest(
        "POST",
        "/api/factory/customer-orders/" + orderId + "/loading-dispatches/order-reconciliation/approve",
        {
          expectedFingerprint: value.fingerprint,
          reason: "Order-wide reconciliation confirmed by supervisor.",
          confirm: true,
        }
      );
      return res.json() as Promise<{ approved: boolean; replayed: boolean }>;
    },
    onSuccess: () => {
      setOpen(false);
      onRefresh();
      toast({
        title: mt("factory-loading.allTruckReconciliationApproved"),
        description: mt("factory-loading.aSignedOrderWide"),
      });
    },
    onError: (e) => {
      onRefresh();
      toast({ title: mt("factory-loading.approvalRefused"), description: errText(e), variant: "destructive" });
    },
  });
  const renderDialogDescription = () => (
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>{mt("factory-loading.approveAllTruckTrips")}</DialogTitle>
        <DialogDescription>{mt("factory-loading.everyPhysicalScanFinancially")}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => setOpen(false)}>
          {mt("factory-loading.cancel")}
        </Button>
        <Button
          type="button"
          disabled={mutation.isPending || !isSupervisor || !value?.ready || !value?.canApprove}
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
          {mt("factory-loading.confirm")}
        </Button>
      </DialogFooter>
      {mutation.isError && <p className="text-xs text-destructive">{errText(mutation.error)}</p>}
    </DialogContent>
  );
  return (
    <>
      <Card
        className="border-blue-200 bg-white dark:border-blue-700/40 dark:bg-card"
        data-testid="all-truck-financial-reconciliation"
      >
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <CombinedOrderReconciliationSection />
            {approvalBadge(value)}
          </div>
          {loading && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> {mt("factory-loading.comparingPostedFinancialEviden")}
            </p>
          )}
          {error && (
            <p className="rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
              <AlertTriangle className="me-1.5 inline h-4 w-4" />
              {error}
            </p>
          )}
          {value && (
            <>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {(
                  [
                    [mt("factory-loading.tripsFinalized"), value.summary.postedTrips + " / " + value.summary.tripCount],
                    [mt("factory-loading.pendingLoadingBales"), String(value.summary.originalLoadedBales)],
                    [mt("factory-loading.verifiedTruckScans"), String(value.summary.physicallyScannedBales)],
                    [mt("factory-loading.unshippedRemaining"), String(value.summary.unshippedBales)],
                  ] as const
                ).map(([label, number]) => (
                  <div key={label} className="rounded-lg bg-muted/50 p-3">
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                    <p className="mt-1 font-mono text-sm font-bold">{number}</p>
                  </div>
                ))}
              </div>
              <AllShippedGoodsSection value={value} />
              <DispatchSection value={value} />
              {value.blockingReasons.length > 0 && (
                <div className="space-y-1 rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
                  <p className="font-semibold">{mt("factory-loading.resolveBeforeSigning")}</p>
                  {value.blockingReasons.map((message) => (
                    <p key={message}>• {message}</p>
                  ))}
                </div>
              )}
              {value.warnings.map((msg) => (
                <p key={msg} className="flex items-start gap-2 text-[11px] text-muted-foreground">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning-soft-foreground" />
                  {msg}
                </p>
              ))}
              {value.approval && (
                <FactoryDispatchCombinedInvoicePanel
                  orderId={orderId}
                  companyId={companyId}
                  signedFingerprint={value.approval.fingerprint}
                  isSupervisor={isSupervisor}
                  onFinalized={onRefresh}
                />
              )}
              {approvalDetails(value)}
              {isSupervisor && !value.approval && (
                <Button
                  type="button"
                  className="w-full"
                  disabled={!value.canApprove || mutation.isPending}
                  onClick={() => {
                    setOpen(true);
                  }}
                  data-testid="button-sign-dispatch-order-reconciliation"
                >
                  <FileCheck2 className="me-2 h-4 w-4" />
                  {mt("factory-loading.approveAllTruckReconciliation")}
                </Button>
              )}
              {!value.approval && value.ready && !isSupervisor && (
                <p className="text-xs text-muted-foreground">{mt("factory-loading.adminOwnerOrDeveloper")}</p>
              )}
              <p className="flex items-start gap-2 border-t pt-3 text-[11px] text-muted-foreground">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                {mt("factory-loading.signingFreezesTheMatched")}
              </p>
            </>
          )}
        </CardContent>
      </Card>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!mutation.isPending) setOpen(v);
        }}
      >
        {renderDialogDescription()}
      </Dialog>
    </>
  );
}
function approvalBadge(value: DispatchOrderReconciliation | null | undefined) {
  return value?.approval ? (
    <Badge variant="outline">
      {value.approvalCurrent ? (
        <FactoryLoadingMessage k="factory-loading.signedLocked" />
      ) : (
        <FactoryLoadingMessage k="factory-loading.signedSourceChanged" />
      )}
    </Badge>
  ) : (
    <Badge variant="outline">
      {value?.ready ? (
        <FactoryLoadingMessage k="factory-loading.readyForApproval" />
      ) : (
        <FactoryLoadingMessage k="factory-loading.reviewRequired" />
      )}
    </Badge>
  );
}
function approvalDetails(value: DispatchOrderReconciliation) {
  return (
    value.approval && (
      <div
        className={
          "rounded-lg border p-3 text-xs " +
          (value.approvalCurrent
            ? "border-success-soft-border bg-emerald-50/70 dark:bg-emerald-950/20"
            : "border-destructive-soft-border bg-destructive-soft")
        }
      >
        <p className="flex items-center gap-2 font-semibold">
          {value.approvalCurrent ? (
            <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-destructive-soft-foreground" />
          )}
          {value.approvalCurrent ? (
            <FactoryLoadingMessage k="factory-loading.reconciliationSigned" />
          ) : (
            <FactoryLoadingMessage k="factory-loading.signedEvidenceIsNo" />
          )}
        </p>
        <p className="mt-1 text-muted-foreground">
          <FactoryLoadingMessage
            k="factory-loading.approved"
            params={{ value: new Date(value.approval.approvedAt).toLocaleString(), reason: value.approval.reason }}
          />
        </p>
        <p className="mt-1 font-mono text-[10px] text-muted-foreground break-all">
          <FactoryLoadingMessage k="factory-loading.fingerprint" params={{ fingerprint: value.approval.fingerprint }} />
        </p>
      </div>
    )
  );
}

function DispatchSection({ value }: { value: NonNullable<Props["value"]> }) {
  const { tNode: mtNode, t: mt } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="max-h-72 space-y-2 overflow-y-auto">
      {value.trips.map((t) => (
        <div
          key={t.dispatchId}
          className="rounded-lg border p-3 text-xs"
          data-testid={"order-reconciliation-trip-" + t.dispatchId}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold">
              <Truck className="h-4 w-4" />
              {mtNode("factory-loading.dispatch", {
                dispatchNumber: String(t.dispatchNumber).padStart(3, "0"),
              })}
            </span>
            <Badge variant="outline">{t.financialStatus}</Badge>
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-2 text-muted-foreground">
            <span>
              {mtNode("factory-loading.scannedBilledBales", {
                physicallyScannedBales: t.physicallyScannedBales,
                postedBales: t.postedBales,
              })}
            </span>
            <span>{mtNode("factory-loading.customer2", { currency: currency(t.customerTotal) })}</span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {mtNode("factory-loading.physicalPostErpPo", {
              physicalStatus: t.physicalStatus,
              postingId: t.postingId ?? mt("factory-loading.notPosted"),
              value:
                t.erpPoFileStatus === "GENERATED_NOT_CONFIRMED_IMPORTED"
                  ? mt("factory-loading.excelGeneratedErpImport")
                  : mt("factory-loading.notYetExported"),
            })}
          </p>
        </div>
      ))}
    </div>
  );
}

function AllShippedGoodsSection({ value }: { value: NonNullable<Props["value"]> }) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="space-y-1 rounded-lg border p-3 text-xs">
      <div className="flex justify-between gap-2">
        <span>{mt("factory-loading.allShippedGoods")}</span>
        <span className="font-mono">$ {currency(value.summary.goodsSubtotal)}</span>
      </div>
      <div className="flex justify-between gap-2">
        <span>{mt("factory-loading.tripCustomerBillableCharges")}</span>
        <span className="font-mono">+ $ {currency(value.summary.billableChargesTotal)}</span>
      </div>
      <div className="flex justify-between gap-2">
        <span>{mt("factory-loading.tripCustomerDiscounts")}</span>
        <span className="font-mono">− $ {currency(value.summary.discountTotal)}</span>
      </div>
      <div className="flex justify-between gap-2 border-t pt-2 font-semibold">
        <span>{mt("factory-loading.combinedPostedCustomerReceivab")}</span>
        <span className="font-mono">$ {currency(value.summary.customerTotal)}</span>
      </div>
      {Number(value.summary.existingOrderChargeTotal) > 0 && (
        <p className="pt-1 text-[11px] text-warning-soft-foreground">
          {mtNode("factory-loading.separateOriginalLoadingCharges", {
            currency: currency(value.summary.existingOrderChargeTotal),
          })}
        </p>
      )}
    </div>
  );
}

function CombinedOrderReconciliationSection() {
  const { t: mt } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex items-start gap-2">
      <ClipboardCheck className="mt-0.5 h-5 w-5 text-blue-600" />
      <div>
        <h2 className="text-base font-bold">{mt("factory-loading.combinedOrderReconciliation")}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{mt("factory-loading.oneOriginalLoadingAll")}</p>
      </div>
    </div>
  );
}
