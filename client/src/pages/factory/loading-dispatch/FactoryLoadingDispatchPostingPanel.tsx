/**
 * Phase 4 — controlled trip financial finalization and posted-voucher history.
 * A POST affects Factory customer accounts, not ERP supplier PO imports.
 */
import { CheckCircle2, ClipboardCheck, Loader2, RotateCcw, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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

const dollars = (n: string | undefined) => {
  const value = Number(n ?? "");
  return Number.isFinite(value) ? formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
};
export default function FactoryLoadingDispatchPostingPanel({ orderId, dispatchId, companyId, status, role }: Props) {
  const dispatchPosting = useFactoryLoadingDispatchPosting(orderId, dispatchId, companyId, role, status);
  const {
    mode,
    setMode,
    confirmed,
    setConfirmed,
    reason,
    setReason,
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
  const renderPreviewError = () => enabled && preview.isError && (
      <p className="rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
        {errorText(preview.error)}
      </p>
    );
  return (
    <>
      <Card className="border-success-soft-border bg-white dark:bg-card" data-testid="dispatch-trip-financial-posting">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Trip accounting</h3>
            <Badge variant="outline">{financialStatus}</Badge>
          </div>
          {!enabled && <p className="rounded-lg bg-muted p-3 text-xs">End Dispatch before financial finalization.</p>}
          {renderPreviewError()}
          {enabled && preview.data?.sourceError && (
            <p className="rounded-lg bg-warning-soft p-3 text-xs text-warning-soft-foreground">
              {preview.data.sourceError.message}
            </p>
          )}
          {enabled && preview.data?.totals && (
            <div className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <span>Customer receivable</span>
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
                setConfirmed(false);
              }}
              data-testid="dispatch-trip-financial-finalize-button"
            >
              <ClipboardCheck className="me-2 h-4 w-4" /> Financially Finalize Trip
            </Button>
          )}
          {financialStatus === "POSTED" && (
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-xs text-success-soft-foreground">
                <CheckCircle2 className="h-4 w-4" /> Posted to customer ledger.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  setMode("reverse");
                  setConfirmed(false);
                  setReason("");
                }}
                data-testid="dispatch-trip-financial-reverse-button"
              >
                <RotateCcw className="me-1.5 h-4 w-4" /> Reverse posting
              </Button>
            </div>
          )}
          {["POSTED", "CONSOLIDATED"].includes(financialStatus) && (
            <div className="grid gap-2">
              <ExportButton
                className="w-full"
                busy={exportingInvoice}
                label="Invoice with costs & charges"
                onClick={() => void exportTripInvoice(true)}
                data-testid="dispatch-export-trip-invoice-with-costs"
              />
              <ExportButton
                className="w-full"
                busy={exportingInvoice}
                variant="outline"
                label="Invoice without costs & charges"
                onClick={() => void exportTripInvoice(false)}
                data-testid="dispatch-export-trip-invoice-without-costs"
              />
            </div>
          )}
          {financialStatus === "CONSOLIDATED" && (
            <p className="text-xs text-muted-foreground">
              This trip belongs to the one combined Factory invoice and cannot be reversed independently.
            </p>
          )}
          {enabled && history.isPending && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading posting history…
            </p>
          )}
          {existingPostings.length > 0 && (
            <details className="border-t pt-3">
              <summary className="cursor-pointer text-xs font-semibold">
                Posting history ({existingPostings.length})
              </summary>
              <div className="mt-2 space-y-2">
                {existingPostings.slice(0, 8).map((p, i) => (
                  <div key={i} className="rounded-lg bg-muted/40 p-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span>
                        {p.kind} · Revision {p.revision}
                      </span>
                      <span>$ {dollars(p.amount)}</span>
                    </div>
                    <p className="break-words text-[11px] text-muted-foreground">
                      Vouchers:{" "}
                      {Array.isArray(p.voucherIds) && p.voucherIds.length
                        ? p.voucherIds.join(", ")
                        : "No monetary voucher"}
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
        confirmed={confirmed}
        setConfirmed={setConfirmed}
        reason={reason}
        setReason={setReason}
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
  confirmed,
  setConfirmed,
  reason,
  setReason,
  preview,
  mutation,
  submitDisabled,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchPosting>,
  "mode" | "setMode" | "confirmed" | "setConfirmed" | "reason" | "setReason" | "preview" | "mutation" | "submitDisabled"
>) {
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
            {mode === "post" ? "Financially finalize this truck?" : "Reverse this trip's accounting?"}
          </DialogTitle>
          <DialogDescription>
            {mode === "post"
              ? "This action posts real vouchers to the Factory customer receivable and charge accounts. The truck's signed bales and charges will be locked."
              : "This creates mirror journals instead of deleting old vouchers. An exported or consolidated trip cannot be reversed here."}
          </DialogDescription>
        </DialogHeader>
        <PostingPreviewTotals mode={mode} preview={preview} />
        {mode === "reverse" && (
          <div className="space-y-2">
            <Label htmlFor="dispatch-financial-reversal-reason">Reversal reason</Label>
            <Textarea
              id="dispatch-financial-reversal-reason"
              rows={3}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this posted trip must be corrected…"
            />
            <p className="text-[11px] text-muted-foreground">
              Corrections after ERP export or consolidated invoicing require a linked cross-company correction instead.
            </p>
          </div>
        )}
        <label className="flex items-start gap-2 rounded-lg border p-3 text-xs">
          <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
          <span>I have reviewed the amounts and understand this affects real Factory accounting records.</span>
        </label>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => setMode(null)}>
            Cancel
          </Button>
          <Button type="button" disabled={submitDisabled} onClick={() => mutation.mutate()}>
            {mutation.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {mode === "post" ? "Confirm Financial Finalization" : "Confirm Reversal"}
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
  if (mode !== "post" || !preview.data?.totals) return null;
  return (
    <div className="space-y-1 rounded-lg border p-3 text-sm">
      <p>
        Signed bales: <strong>{preview.data.source?.baleCount ?? "—"}</strong>
      </p>
      <p>
        Goods: <strong>$ {dollars(preview.data.totals.goodsSubtotal)}</strong>
      </p>
      <p>
        Billable charges: <strong>$ {dollars(preview.data.totals.billableChargesTotal)}</strong>
      </p>
      <p>
        Discounts: <strong>$ {dollars(preview.data.totals.discountTotal)}</strong>
      </p>
      <p>
        Internal expenses: <strong>$ {dollars(preview.data.totals.internalExpenseTotal)}</strong>
      </p>
      <p className="border-t pt-2 font-semibold">
        Factory customer receivable: $ {dollars(preview.data.totals.customerTotal)}
      </p>
    </div>
  );
}
