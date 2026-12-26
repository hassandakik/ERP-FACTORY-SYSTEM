import { ErrorText } from "@/components/error-help/ErrorText";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Voucher } from "./types";
import {
  DEFAULT_AUDIT_REASON,
  DEFAULT_AMOUNT_REASON,
  FxCorrectionPreviewPanel,
  needsManualExplanation,
  accountKey,
  invalidateAfterFxCorrection,
  type Preview,
} from "./FxRevaluationCorrectionParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog, DaybookMessage, daybookText } from "@/i18n/catalog/daybook";

function previousDay(iso: string) {
  const base = iso.slice(0, 10);
  const ms = Date.parse(base + "T00:00:00Z");
  return Number.isFinite(ms) ? new Date(ms - 86400000).toISOString().slice(0, 10) : "";
}
async function responseData(res: Response) {
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || daybookText("daybook.fxCorrectionRequestFailed"));
  return data;
}

export function FxRevaluationCorrectionDialog({
  open,
  onOpenChange,
  voucher,
  sameDateByDefault = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voucher: Voucher;
  sameDateByDefault?: boolean;
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  const originalDate = voucher.voucherDate.slice(0, 10);
  const initialDate = sameDateByDefault ? originalDate : previousDay(voucher.voucherDate);
  const [date, setDate] = useState(initialDate);
  const [reason, setReason] = useState(sameDateByDefault ? DEFAULT_AMOUNT_REASON : DEFAULT_AUDIT_REASON);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState("");
  const [draftAmounts, setDraftAmounts] = useState<Record<string, string>>({});
  const [amountsChanged, setAmountsChanged] = useState(false);
  const hasManualAmounts = preview?.lines.some((line) => line.manuallyOverridden) ?? false;

  useEffect(() => {
    if (!open) return;
    setDate(initialDate);
    setReason(sameDateByDefault ? DEFAULT_AMOUNT_REASON : DEFAULT_AUDIT_REASON);
    setPreview(null);
    setError("");
    setFinished("");
    setDraftAmounts({});
    setAmountsChanged(false);
  }, [open, voucher.id, initialDate, sameDateByDefault]);

  async function loadPreview() {
    setBusy(true);
    setError("");
    try {
      const overrides = preview ? editedUsdLines(preview, draftAmounts) : [];
      const search = new URLSearchParams({ targetDate: date });
      if (overrides.length) search.set("overrides", JSON.stringify(overrides));
      const url = "/api/accounting/monetary-fx/revaluation/" + voucher.id + "/correction-preview?" + search.toString();
      const result = (await responseData(await apiRequest("GET", url))) as Preview;
      setPreview(result);
      setDraftAmounts(Object.fromEntries(result.lines.map((line) => [accountKey(line), line.adjustmentUsd])));
      setAmountsChanged(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("daybook.unableToPreviewFx"));
    } finally {
      setBusy(false);
    }
  }

  async function correct() {
    if (hasManualAmounts && needsManualExplanation(reason)) return;
    if (!preview?.previewKey || preview.targetDate !== date || amountsChanged) return;
    setBusy(true);
    setError("");
    try {
      const result = (await responseData(
        await apiRequest("POST", "/api/accounting/monetary-fx/revaluation/" + voucher.id + "/correct", {
          targetDate: date,
          previewKey: preview.previewKey,
          reason: reason.trim(),
          amountOverrides: preview.lines
            .filter((line) => line.manuallyOverridden)
            .map((line) => ({
              accountKind: line.accountKind,
              accountId: line.accountId,
              adjustmentUsd: line.adjustmentUsd,
            })),
        })
      )) as { reversalVoucherNumber: string; correctedVoucherNumber: string };
      setFinished(
        daybookText("daybook.postedCorrectedvouchernumberDatedDate", {
          correctedVoucherNumber: result.correctedVoucherNumber,
          date,
        }) +
          ". Reversal: " +
          result.reversalVoucherNumber +
          "."
      );
      setPreview(null);
      await invalidateAfterFxCorrection();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("daybook.couldNotPostThe"));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-[95vw] sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <CorrectFxRevaluationDialogHeader voucher={voucher} />
        <div className="space-y-4 py-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="fx-correction-original-date">{t("daybook.originalVoucherDate")}</Label>
              <Input id="fx-correction-original-date" readOnly value={voucher.voucherDate.slice(0, 10)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fx-correction-date">{t("daybook.correctAccounting")}</Label>
              <Input
                id="fx-correction-date"
                type="date"
                value={date}
                max={sameDateByDefault ? originalDate : previousDay(voucher.voucherDate)}
                disabled={busy || !!finished}
                onChange={(event) => {
                  const nextDate = event.target.value;
                  setDate(nextDate);
                  if (reason === DEFAULT_AUDIT_REASON || reason === DEFAULT_AMOUNT_REASON) {
                    setReason(nextDate === originalDate ? DEFAULT_AMOUNT_REASON : DEFAULT_AUDIT_REASON);
                  }
                  setPreview(null);
                  setDraftAmounts({});
                  setAmountsChanged(false);
                }}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="fx-correction-reason">{t("daybook.auditReason")}</Label>
            <Input
              id="fx-correction-reason"
              value={reason}
              maxLength={1000}
              disabled={busy || !!finished}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          {!finished && (
            <Button type="button" variant="outline" disabled={busy || !date} onClick={() => void loadPreview()}>
              {busy
                ? t("daybook.checking")
                : amountsChanged
                  ? t("daybook.recalculateEdited")
                  : t("daybook.previewCorrection")}
            </Button>
          )}
          {preview && (
            <FxCorrectionPreviewPanel
              preview={preview}
              draftAmounts={draftAmounts}
              disabled={busy || !!finished}
              reason={reason}
              amountsChanged={amountsChanged}
              onAmountChange={(key, value) => {
                setDraftAmounts((current) => ({ ...current, [key]: value }));
                setAmountsChanged(true);
              }}
            />
          )}
          {error && (
            <ErrorText className="text-sm text-destructive" role="alert">
              {error}
            </ErrorText>
          )}
          {finished && (
            <p className="text-sm font-medium" role="status">
              {finished}
            </p>
          )}
        </div>
        {renderDialogFooter({
          onOpenChange,
          finished,
          busy,
          preview,
          amountsChanged,
          date,
          originalDate,
          hasManualAmounts,
          reason,
          correct,
        })}
      </DialogContent>
    </Dialog>
  );
}

function CorrectFxRevaluationDialogHeader({ voucher }: { voucher: Voucher }) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("daybook.correctFxRevaluation")}</DialogTitle>
      <DialogDescription>
        {tNode("daybook.correctAccountingDate", { voucherNumber: voucher.voucherNumber })}
      </DialogDescription>
    </DialogHeader>
  );
}

function renderDialogFooter({
  onOpenChange,
  finished,
  busy,
  preview,
  amountsChanged,
  date,
  originalDate,
  hasManualAmounts,
  reason,
  correct,
}: {
  onOpenChange: (open: boolean) => void;
  finished: string;
  busy: boolean;
  preview: Preview | null;
  amountsChanged: boolean;
  date: string;
  originalDate: string;
  hasManualAmounts: boolean;
  reason: string;
  correct: () => Promise<void>;
}) {
  const unchanged = () => date === originalDate && !hasManualAmounts;
  const invalidManualReason = () => hasManualAmounts && needsManualExplanation(reason);
  return (
    <DialogFooter>
      <Button variant="outline" onClick={() => onOpenChange(false)}>
        <DaybookMessage k="daybook.close" />
      </Button>
      {!finished && (
        <Button
          disabled={
            busy ||
            preview?.status !== "ready" ||
            !preview.previewKey ||
            amountsChanged ||
            unchanged() ||
            reason.trim().length < 10 ||
            date !== preview.targetDate ||
            invalidManualReason()
          }
          onClick={() => void correct()}
        >
          {busy ? <DaybookMessage k="daybook.posting" /> : <DaybookMessage k="daybook.confirmCorrection" />}
        </Button>
      )}
    </DialogFooter>
  );
}

function editedUsdLines(currentPreview: Preview, draftAmounts: Record<string, string>) {
  return currentPreview.lines
    .filter((line) => draftAmounts[accountKey(line)] !== line.automaticAdjustmentUsd)
    .map((line) => ({
      accountKind: line.accountKind,
      accountId: line.accountId,
      adjustmentUsd: draftAmounts[accountKey(line)] ?? line.adjustmentUsd,
    }));
}
