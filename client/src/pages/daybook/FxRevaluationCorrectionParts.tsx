import { ErrorText } from "@/components/error-help/ErrorText";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatUsd } from "@/lib/moneyDisplay";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookText, daybookCatalog } from "@/i18n/catalog/daybook";
import { refreshListsAndWait } from "@/lib/refreshGroups";

export type Preview = {
  status: "ready" | "blocked";
  originalVoucherNumber: string;
  originalDate: string;
  targetDate: string;
  reversalDate: string;
  originalUsdTotal: string;
  correctedUsdTotal: string;
  netGainUsd: string;
  lines: {
    accountKind: "ledger" | "bank" | "customer";
    accountId: number;
    accountName: string;
    currency: string;
    adjustmentUsd: string;
    automaticAdjustmentUsd: string;
    manuallyOverridden: boolean;
  }[];
  blockers: string[];
  previewKey: string | null;
};

export const DEFAULT_AUDIT_REASON = "FX revaluation posted on the wrong business date";
export const DEFAULT_AMOUNT_REASON = "Manual USD FX revaluation adjustment";
export function needsManualExplanation(reason: string) {
  const note = reason.trim();
  return note.length < 20 || note === DEFAULT_AUDIT_REASON || note === DEFAULT_AMOUNT_REASON;
}

export function accountKey(line: Preview["lines"][number]) {
  return line.accountKind + ":" + line.accountId;
}

const FX_CORRECTION_AFFECTED_PATHS = [
  API.vouchers.root.path,
  API.daybook.root.path,
  "/api/accounts",
  API.ledgerAccounts.list.path,
  API.bankAccounts.list.path,
  API.customers.list.path,
  "/api/stats",
  "/api/accounting/monetary-fx",
  "/api/factory/net-position",
];

/** Refetch every list and balance a posted FX date correction can change. */
export function invalidateAfterFxCorrection() {
  return refreshListsAndWait([
    {
      predicate: (query) => {
        const key = JSON.stringify(query.queryKey);
        return FX_CORRECTION_AFFECTED_PATHS.some((path) => key.includes(path));
      },
    },
  ]);
}

function UsdTotal({ label, amount }: { label: string; amount: string }) {
  return (
    <span>
      {label} <strong>{formatUsd(amount)}</strong>
    </span>
  );
}

function AdjustmentLines({
  preview,
  draftAmounts,
  disabled,
  onAmountChange,
}: {
  preview: Preview;
  draftAmounts: Record<string, string>;
  disabled: boolean;
  onAmountChange: (key: string, value: string) => void;
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <div className="max-h-64 space-y-2 overflow-y-auto">
      {preview.lines.map((line) => {
        const key = accountKey(line);
        return (
          <div className="grid grid-cols-[1fr_9rem] items-center gap-3 border-t py-2" key={key}>
            <div className="min-w-0">
              <Label htmlFor={"fx-usd-" + key}>
                {line.accountName} ({line.currency})
              </Label>
              <p className="text-xs text-muted-foreground">
                {preview.targetDate === preview.originalDate ? t("daybook.postedUsd") : t("daybook.calculatedUsd")}{" "}
                {line.automaticAdjustmentUsd}
              </p>
            </div>
            <Input
              id={"fx-usd-" + key}
              type="text"
              inputMode="decimal"
              aria-label={daybookText("daybook.usdAdjustmentForAccountname", { accountName: line.accountName })}
              value={draftAmounts[key] ?? line.adjustmentUsd}
              disabled={disabled || preview.status !== "ready"}
              onChange={(event) => onAmountChange(key, event.target.value)}
            />
          </div>
        );
      })}
    </div>
  );
}

/** The previewed correction: USD totals, editable per-account adjustments, and what still blocks posting. */
export function FxCorrectionPreviewPanel({
  preview,
  draftAmounts,
  disabled,
  reason,
  amountsChanged,
  onAmountChange,
}: {
  preview: Preview;
  draftAmounts: Record<string, string>;
  disabled: boolean;
  reason: string;
  amountsChanged: boolean;
  onAmountChange: (key: string, value: string) => void;
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  const hasManualAmounts = preview.lines.some((line) => line.manuallyOverridden);
  return (
    <div className="space-y-3 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap gap-4">
        <UsdTotal label={t("daybook.original")} amount={preview.originalUsdTotal} />
        <UsdTotal label={t("daybook.recalculated")} amount={preview.correctedUsdTotal} />
        <UsdTotal label={t("daybook.fxGainLoss")} amount={preview.netGainUsd} />
      </div>
      <div className="space-y-1">
        <p className="font-medium">{t("daybook.editUsdAdjustments")}</p>
        <p className="text-muted-foreground">{t("daybook.positiveDebit")}</p>
      </div>
      <AdjustmentLines
        preview={preview}
        draftAmounts={draftAmounts}
        disabled={disabled}
        onAmountChange={onAmountChange}
      />
      {hasManualAmounts && <p className="text-muted-foreground">{t("daybook.manualUsdAdjustments")}</p>}
      {hasManualAmounts && needsManualExplanation(reason) && (
        <p className="text-warning-soft-foreground" role="alert">
          {t("daybook.updateAuditReason")}
        </p>
      )}
      {amountsChanged && (
        <p role="status" className="text-warning-soft-foreground">
          {t("daybook.amountsChangedClick")}
        </p>
      )}
      {preview.blockers.length > 0 && (
        <ErrorText role="alert" className="space-y-1 text-destructive">
          {preview.blockers.map((blocker, index) => (
            <p key={index}>{blocker}</p>
          ))}
        </ErrorText>
      )}
      {preview.status === "ready" && <p className="text-muted-foreground">{t("daybook.noForeignCurrency")}</p>}
    </div>
  );
}
