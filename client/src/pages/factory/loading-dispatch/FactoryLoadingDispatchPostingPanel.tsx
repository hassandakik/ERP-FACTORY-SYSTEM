/**
 * Phase 4 — controlled trip financial finalization and posted-voucher history.
 * A POST affects Factory customer accounts, not ERP supplier PO imports.
 */
import { CheckCircle2, ClipboardCheck, Loader2, RotateCcw, ShieldAlert } from "lucide-react";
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
import { ExportButton } from "@/components/export/ReportExportMenu";
import {
  useFactoryLoadingDispatchPosting,
  roleCanPost,
  errorText,
  type Props,
} from "./useFactoryLoadingDispatchPosting";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

const dollars = (n: string | undefined) => {
  const value = Number(n ?? "");
  return Number.isFinite(value) ? formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
};
export default function FactoryLoadingDispatchPostingPanel({ orderId, dispatchId, companyId, status, role }: Props) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const dispatchPosting = useFactoryLoadingDispatchPosting(orderId, dispatchId, companyId, role, status);
  const {
    mode,
    setMode,
    enabled,
    preview,
    history,
    financialStatus,
    canPost,
    mutation,
    submitDisabled,
    exportingInvoice,
    exportTripInvoice,
  } = dispatchPosting;
  const existingPostings = history.data?.postings ?? [];

  if (!roleCanPost(role)) return null;
  const renderPreviewError = () =>
    enabled &&
    preview.isError && (
      <p className="rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
        {errorText(preview.error)}
      </p>
    );
  return (
    <>
      <Card className="border-success-soft-border bg-white dark:bg-card" data-testid="dispatch-trip-financial-posting">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t("factory-loading.tripAccounting")}</h3>
            <Badge variant="outline">{financialStatus}</Badge>
          </div>
          {!enabled && (
            <p className="rounded-lg bg-muted p-3 text-xs">{t("factory-loading.endDispatchBeforeFinancial")}</p>
          )}
          {renderPreviewError()}
          {enabled && preview.data?.sourceError && (
            <p className="rounded-lg bg-warning-soft p-3 text-xs text-warning-soft-foreground">
              {preview.data.sourceError.message}
            </p>
          )}
          {enabled && preview.data?.totals && (
            <div className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <span>{t("factory-loading.customerReceivable")}</span>
              <span className="font-mono font-semibold">$ {dollars(preview.data.totals.customerTotal)}</span>
            </div>
          )}
          {canPost && (
            <Button
              type="button"
              className="w-full"
              disabled={mutation.isPending}
              onClick={() => {
                setMode("post");
              }}
              data-testid="dispatch-trip-financial-finalize-button"
            >
              <ClipboardCheck className="me-2 h-4 w-4" /> {t("factory-loading.financiallyFinalizeTrip")}
            </Button>
          )}
          {financialStatus === "POSTED" && (
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-xs text-success-soft-foreground">
                <CheckCircle2 className="h-4 w-4" /> {t("factory-loading.postedToCustomerLedger")}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  setMode("reverse");
                }}
                data-testid="dispatch-trip-financial-reverse-button"
              >
                <RotateCcw className="me-1.5 h-4 w-4" /> {t("factory-loading.reversePosting")}
              </Button>
            </div>
          )}
          {["POSTED", "CONSOLIDATED"].includes(financialStatus) && (
            <div className="grid gap-2">
              <InvoiceWithCostsChargesSection
                exportingInvoice={exportingInvoice}
                exportTripInvoice={exportTripInvoice}
              />
              <ExportButton
                className="w-full"
                busy={exportingInvoice}
                variant="outline"
                label={t("factory-loading.invoiceWithoutCostsCharges")}
                onClick={() => void exportTripInvoice(false)}
                data-testid="dispatch-export-trip-invoice-without-costs"
              />
            </div>
          )}
          {financialStatus === "CONSOLIDATED" && (
            <p className="text-xs text-muted-foreground">{t("factory-loading.thisTripBelongsTo")}</p>
          )}
          {enabled && history.isPending && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("factory-loading.loadingPostingHistory")}
            </p>
          )}
          {existingPostings.length > 0 && (
            <details className="border-t pt-3">
              <summary className="cursor-pointer text-xs font-semibold">
                {tNode("factory-loading.postingHistory", { count: existingPostings.length })}
              </summary>
              <div className="mt-2 space-y-2">
                {existingPostings.slice(0, 8).map((p, i) => (
                  <div key={i} className="rounded-lg bg-muted/40 p-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span>{tNode("factory-loading.revision", { kind: p.kind, revision: p.revision })}</span>
                      <span>$ {dollars(p.amount)}</span>
                    </div>
                    <p className="break-words text-[11px] text-muted-foreground">
                      {tNode("factory-loading.vouchers", {
                        value:
                          Array.isArray(p.voucherIds) && p.voucherIds.length
                            ? p.voucherIds.join(", ")
                            : t("factory-loading.noMonetaryVoucher"),
                      })}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </CardContent>
      </Card>

      <DispatchFinancialConfirmation
        mode={mode}
        setMode={setMode}
        preview={preview}
        mutation={mutation}
        submitDisabled={submitDisabled}
      />
    </>
  );
}

function DispatchFinancialConfirmation({
  mode,
  setMode,
  preview,
  mutation,
  submitDisabled,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchPosting>,
  "mode" | "setMode" | "preview" | "mutation" | "submitDisabled"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Dialog
      open={mode !== null}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) setMode(null);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === "post"
              ? t("factory-loading.financiallyFinalizeThisTruck")
              : t("factory-loading.reverseThisTripS")}
          </DialogTitle>
          <DialogDescription>
            {mode === "post"
              ? t("factory-loading.thisActionPostsReal")
              : t("factory-loading.thisCreatesMirrorJournals")}
          </DialogDescription>
        </DialogHeader>
        <PostingPreviewTotals mode={mode} preview={preview} />
        <p className="text-xs text-muted-foreground">
          {tNode("factory-loading.confirmThatYouReviewed", {
            value: mode === "reverse" && t("factory-loading.correctionsAfterErpExport"),
          })}
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => setMode(null)}>
            {t("factory-loading.cancel")}
          </Button>
          <Button type="button" disabled={submitDisabled} onClick={() => mutation.mutate()}>
            {mutation.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {mode === "post" ? t("factory-loading.confirmFinancialFinalization") : t("factory-loading.confirmReversal")}
          </Button>
        </DialogFooter>
        {mutation.isError && (
          <p className="flex items-start gap-2 text-xs text-destructive">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            {errorText(mutation.error)}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PostingPreviewTotals({
  mode,
  preview,
}: Pick<ReturnType<typeof useFactoryLoadingDispatchPosting>, "mode" | "preview">) {
  const { tNode } = useModuleTranslation(factoryLoadingCatalog);
  if (mode !== "post" || !preview.data?.totals) return null;
  return (
    <div className="space-y-1 rounded-lg border p-3 text-sm">
      <p>
        {tNode("factory-loading.signedBales", { baleCount: <strong>{preview.data.source?.baleCount ?? "—"}</strong> })}
      </p>
      <p>
        {tNode("factory-loading.goods2", { dollars: <strong>$ {dollars(preview.data.totals.goodsSubtotal)}</strong> })}
      </p>
      <p>
        {tNode("factory-loading.billableCharges2", {
          dollars: <strong>$ {dollars(preview.data.totals.billableChargesTotal)}</strong>,
        })}
      </p>
      <p>
        {tNode("factory-loading.discounts2", {
          dollars: <strong>$ {dollars(preview.data.totals.discountTotal)}</strong>,
        })}
      </p>
      <p>
        {tNode("factory-loading.internalExpenses", {
          dollars: <strong>$ {dollars(preview.data.totals.internalExpenseTotal)}</strong>,
        })}
      </p>
      <p className="border-t pt-2 font-semibold">
        {tNode("factory-loading.factoryCustomerReceivable", { dollars: dollars(preview.data.totals.customerTotal) })}
      </p>
    </div>
  );
}

function InvoiceWithCostsChargesSection({
  exportingInvoice,
  exportTripInvoice,
}: {
  exportingInvoice: boolean;
  exportTripInvoice: (includeCosts: boolean) => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <ExportButton
      className="w-full"
      busy={exportingInvoice}
      label={t("factory-loading.invoiceWithCostsCharges")}
      onClick={() => void exportTripInvoice(true)}
      data-testid="dispatch-export-trip-invoice-with-costs"
    />
  );
}
