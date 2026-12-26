/**
 * Phase 8 — manually finalize ONE Factory invoice after signed Phase 7 approval.
 * Never uses legacy /finalize or creates an ERP PO import button.
 */
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileCheck2, FileText, Loader2, ShieldCheck } from "lucide-react";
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
import { apiRequest, queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useToast } from "@/hooks/use-toast";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

type OriginalCharge = { id: number; name: string; amount: string; alreadyPosted: boolean };
interface InvoicePreview {
  finalized: boolean;
  ready: boolean;
  blockingReasons: string[];
  fingerprint: string;
  invoiceNumber: string | null;
  tripCount?: number;
  goodsSubtotal?: string;
  tripBillableCharges?: string;
  tripDiscounts?: string;
  tripCustomerTotal?: string;
  originalOrderCharges?: string;
  finalInvoiceTotal?: string;
  physicalBales?: number;
  totalCost?: string;
  postCOGS?: boolean;
  originalCharges?: OriginalCharge[];
  finalization?: {
    finalInvoiceTotal?: string;
    tripCount?: number;
    voucherIds?: number[];
    goodsSubtotal?: string;
    includedPostingIds?: string[];
    shippedBales?: number;
    customerReceivableReposted?: boolean;
  } | null;
  orderConsistent?: boolean;
}
interface Props {
  orderId: number;
  companyId: number | null | undefined;
  signedFingerprint: string;
  isSupervisor: boolean;
  onFinalized: () => void;
}
const money = (v: string | undefined) =>
  formatNumber(Number(v ?? 0), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : factoryLoadingText("factory-loading.unableToFinalizeCombined");
export default function FactoryDispatchCombinedInvoicePanel(props: Props) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const { isSupervisor } = props;
  const { dialog, setDialog, preview, value, canFinalize, mutation } = useCombinedInvoice(props);
  return (
    <>
      <Card className="border-indigo-200 dark:border-indigo-800/50" data-testid="combined-dispatch-invoice-panel">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <FileText className="mt-0.5 h-5 w-5 text-indigo-600" />
              <div>
                <h3 className="text-sm font-bold">{t("factory-loading.oneCombinedCustomerInvoice")}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{t("factory-loading.consolidateEverySignedTruck")}</p>
              </div>
            </div>
            <Badge variant="outline">
              {value?.finalized ? t("factory-loading.finalized") : t("factory-loading.awaitingFinalInvoice")}
            </Badge>
          </div>
          {preview.isPending && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.loadingApprovedInvoiceTotals")}
            </p>
          )}
          {preview.isError && (
            <p className="rounded-lg border border-warning-soft-border p-3 text-xs text-warning-soft-foreground">
              <AlertTriangle className="me-1 inline h-4 w-4" />
              {errorText(preview.error)}
            </p>
          )}
          {value?.finalized && (
            <div className="space-y-2 rounded-lg bg-success-soft p-3 text-xs">
              <p className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />
                {tNode("factory-loading.invoiceFinalized", { invoiceNumber: value.invoiceNumber })}
              </p>
              <p className="font-mono text-base font-bold">$ {money(value.finalization?.finalInvoiceTotal)}</p>
              <p>
                {tNode("factory-loading.tripsShippedBales", {
                  tripCount: value.finalization?.tripCount ?? 0,
                  shippedBales: value.finalization?.shippedBales ?? 0,
                })}
              </p>
              <p className="text-muted-foreground">{t("factory-loading.alreadyPostedTruckReceivables")}</p>
              {value.orderConsistent === false && (
                <p className="text-destructive">{t("factory-loading.warningInvoiceRecordDoes")}</p>
              )}
            </div>
          )}
          {value && !value.finalized && (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-muted/60 p-3">
                  <p className="text-muted-foreground">{t("factory-loading.combinedTrips")}</p>
                  <p className="mt-1 font-semibold">{value.tripCount ?? "—"}</p>
                </div>
                <div className="rounded-lg bg-muted/60 p-3">
                  <p className="text-muted-foreground">{t("factory-loading.actuallyShippedBales")}</p>
                  <p className="mt-1 font-semibold">{value.physicalBales ?? "—"}</p>
                </div>
              </div>
              <div className="space-y-1 rounded-lg border p-3 text-xs">
                <div className="flex justify-between">
                  <span>{t("factory-loading.alreadyPostedTripCustomer")}</span>
                  <strong className="font-mono">$ {money(value.tripCustomerTotal)}</strong>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>{t("factory-loading.dispatchChargesIncludedAbove")}</span>
                  <span className="font-mono">
                    $ {money((Number(value.tripBillableCharges ?? 0) - Number(value.tripDiscounts ?? 0)).toFixed(2))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>{t("factory-loading.originalOrderChargesNot")}</span>
                  <strong className="font-mono">$ {money(value.originalOrderCharges)}</strong>
                </div>
                <div className="flex justify-between border-t pt-2">
                  <span className="font-bold">{t("factory-loading.oneFinalInvoice")}</span>
                  <strong className="font-mono">$ {money(value.finalInvoiceTotal)}</strong>
                </div>
                <p className="text-[11px] text-muted-foreground">{t("factory-loading.oneCombinedDispatchCharge")}</p>
              </div>
              {Boolean(value.originalCharges?.length) && (
                <div className="space-y-1 text-xs">
                  <p className="font-semibold">{t("factory-loading.originalLoadingChargesCounted")}</p>
                  {value.originalCharges?.map((c) => (
                    <div className="flex justify-between gap-2" key={c.id}>
                      <span>
                        {c.name}
                        {c.alreadyPosted ? ` ${t("factory-loading.alreadyPosted")}` : ""}
                      </span>
                      <span className="font-mono">$ {money(c.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              {Boolean(value.blockingReasons?.length) && (
                <div className="rounded-lg border border-warning-soft-border p-3 text-xs text-warning-soft-foreground">
                  <p className="font-semibold">{t("factory-loading.cannotFinalizeYet")}</p>
                  {value.blockingReasons.map((r) => (
                    <p key={r}>• {r}</p>
                  ))}
                </div>
              )}
              {isSupervisor && (
                <Button
                  type="button"
                  className="w-full"
                  onClick={() => setDialog(true)}
                  disabled={!canFinalize || mutation.isPending}
                  data-testid="button-finalize-combined-factory-invoice"
                >
                  <FileCheck2 className="me-2 h-4 w-4" /> {t("factory-loading.finalizeOneCombinedInvoice")}
                </Button>
              )}
              <p className="flex items-start gap-2 text-[11px] text-muted-foreground">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                {t("factory-loading.finalizationMarksOnlySigned")}
              </p>
            </>
          )}
        </CardContent>
      </Card>
      <Dialog
        open={dialog}
        onOpenChange={(open) => {
          if (!mutation.isPending) setDialog(open);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("factory-loading.finalizeOneCustomerInvoice")}</DialogTitle>
            <DialogDescription>{t("factory-loading.thisActionIsFinal")}</DialogDescription>
          </DialogHeader>
          <p className="text-sm">{t("factory-loading.byConfirmingYouApprove")}</p>
          <DialogFooter>
            <Button variant="outline" disabled={mutation.isPending} onClick={() => setDialog(false)}>
              {t("factory-loading.cancel")}
            </Button>
            <Button
              disabled={!canFinalize || mutation.isPending}
              onClick={() => mutation.mutate()}
              data-testid="button-confirm-combined-invoice"
            >
              {mutation.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {t("factory-loading.confirmFinalInvoice")}
            </Button>
          </DialogFooter>
          {mutation.isError && <p className="text-xs text-destructive">{errorText(mutation.error)}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}

function useCombinedInvoice({ orderId, companyId, signedFingerprint, isSupervisor, onFinalized }: Props) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  const [dialog, setDialog] = useState(false);
  const base = "/api/factory/customer-orders/" + orderId + "/loading-dispatches/combined-invoice";
  const preview = useQuery<InvoicePreview>({
    queryKey: companyQueryKey(base + "/preview", companyId),
    queryFn: async () => {
      const r = await fetch(base + "/preview", { credentials: "include", cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("factory-loading.cannotLoadFinalCombined"));
      return d as InvoicePreview;
    },
    enabled: Boolean(companyId) && Boolean(signedFingerprint),
    staleTime: 10000,
    refetchOnWindowFocus: false,
  });
  const value = preview.data;
  const canFinalize = Boolean(
    isSupervisor && !value?.finalized && value?.ready && value.fingerprint === signedFingerprint
  );
  const mutation = useMutation({
    mutationFn: async () => {
      if (!dialog || !canFinalize) {
        throw new Error(t("factory-loading.reviewAndConfirmThe"));
      }
      const result = await apiRequest("POST", base + "/finalize", {
        expectedFingerprint: signedFingerprint,
        reason: "Combined invoice finalization confirmed by the operator",
        confirm: true,
        confirmNoDuplicateReceivable: true,
        confirmTripChargesReviewed: true,
      });
      return result.json() as Promise<{
        invoiceNumber: string;
        invoiceTotal: string;
        tripCount: number;
        replayed: boolean;
        canonicalDocumentFrozen: boolean;
        message: string;
      }>;
    },
    onSuccess: (result) => {
      setDialog(false);
      void queryClient.invalidateQueries({ queryKey: companyQueryKey(base + "/preview", companyId) });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(
          "/api/factory/customer-orders/" + orderId + "/loading-dispatches/order-reconciliation",
          companyId
        ),
      });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey("/api/factory/customer-orders/" + orderId, companyId),
      });
      onFinalized();
      toast({
        title: t("factory-loading.oneCombinedInvoiceFinalized", { invoiceNumber: String(result.invoiceNumber) }),
        description: result.message,
      });
    },
    onError: (error) => {
      void preview.refetch();
      toast({
        title: t("factory-loading.combinedInvoiceNotFinalized"),
        description: errorText(error),
        variant: "destructive",
      });
    },
  });
  return { dialog, setDialog, preview, value, canFinalize, mutation };
}
