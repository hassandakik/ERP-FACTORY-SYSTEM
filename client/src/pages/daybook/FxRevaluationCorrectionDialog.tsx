import { ErrorText } from "@/components/error-help/ErrorText";
import { z } from "zod";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { daybookCatalog, daybookText } from "@/i18n/catalog/daybook";
import { FormDialog } from "@/components/form-dialog/FormDialog";

const correctionSchema = z.object({ date: z.string(), reason: z.string() });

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

type PostedCorrection = { reversalVoucherNumber: string; correctedVoucherNumber: string };

/** Names the corrected voucher and the one that reversed the original. */
const postedText = (result: PostedCorrection, date: string) =>
  daybookText("daybook.postedCorrectedvouchernumberDatedDate", {
    correctedVoucherNumber: result.correctedVoucherNumber,
    date,
  }) +
  ". Reversal: " +
  result.reversalVoucherNumber +
  ".";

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
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  const originalDate = voucher.voucherDate.slice(0, 10);
  const initialDate = sameDateByDefault ? originalDate : previousDay(voucher.voucherDate);
  const initialReason = sameDateByDefault ? DEFAULT_AMOUNT_REASON : DEFAULT_AUDIT_REASON;
  const form = useFormDialogForm(correctionSchema, { date: initialDate, reason: initialReason });
  const [date, setDate] = useFormDialogValue(form, "date");
  const [reason, setReason] = useFormDialogValue(form, "reason");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState("");
  const [draftAmounts, setDraftAmounts] = useState<Record<string, string>>({});
  const [amountsChanged, setAmountsChanged] = useState(false);
  const hasManualAmounts = preview?.lines.some((line) => line.manuallyOverridden) ?? false;

  useEffect(() => {
    if (!open) return;
    form.reset({ date: initialDate, reason: initialReason });
    setPreview(null);
    setError("");
    setFinished("");
    setDraftAmounts({});
    setAmountsChanged(false);
  }, [open, voucher.id, initialDate, initialReason, form]);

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
      )) as PostedCorrection;
      setFinished(postedText(result, date));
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
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      contentClassName="w-full max-w-[95vw] sm:max-w-2xl max-h-[90vh] overflow-y-auto"
      form={form}
      title={t("daybook.correctFxRevaluation")}
      description={tNode("daybook.correctAccountingDate", { voucherNumber: voucher.voucherNumber })}
      resetValues={() => form.getValues()}
      onSubmit={correct}
      submit={{
        label: t("daybook.confirmCorrection"),
        pendingLabel: t("daybook.posting"),
        disabled: !readyToCorrect({ preview, amountsChanged, date, originalDate, hasManualAmounts, reason }),
        hidden: !!finished,
      }}
      cancel={{ label: t("daybook.close") }}
      pending={busy}
      submitKey="none"
      confirmDiscard={false}
    >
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
    </FormDialog>
  );
}

/** The correction can be posted: a fresh, complete preview of a real change, with a reason. */
function readyToCorrect({
  preview,
  amountsChanged,
  date,
  originalDate,
  hasManualAmounts,
  reason,
}: {
  preview: Preview | null;
  amountsChanged: boolean;
  date: string;
  originalDate: string;
  hasManualAmounts: boolean;
  reason: string;
}) {
  if (preview?.status !== "ready" || !preview.previewKey || amountsChanged || date !== preview.targetDate) return false;
  if (date === originalDate && !hasManualAmounts) return false;
  return reason.trim().length >= 10 && !(hasManualAmounts && needsManualExplanation(reason));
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
