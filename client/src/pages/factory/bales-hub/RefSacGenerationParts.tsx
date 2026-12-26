import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./RefSacGenerationForm.tsx to keep each function within the architecture size targets.
import { useRef, useState, type FormEvent } from "react";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatKg } from "@/lib/formatNumber";
import { formatUsd } from "@/lib/moneyDisplay";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
import {
  decimalUnits,
  formatDecimalUnits,
  refSacBatchTotals,
  refSacDraft,
  refSacGenerateBody,
  type RefSacDraft,
  type RefSacGenerate,
} from "@shared/factoryRefSacContracts";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

export type Draft = RefSacDraft & { key: number };

function requestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function useRefSacGenerationForm(
  companyId: number,
  remainingWeightKg: string,
  pending: boolean,
  onGenerate: (body: RefSacGenerate) => Promise<void>
) {
  const nextKey = useRef(1);
  const blank = (): Draft => ({ key: nextKey.current++, weightKg: "", sellingPrice: "" });
  const [drafts, setDrafts] = useState<Draft[]>(() => [{ key: 0, weightKg: "", sellingPrice: "" }]);
  const [attempt, setAttempt] = useState<RefSacGenerate | null>(null);
  const [localError, setLocalError] = useState("");
  const inFlight = useRef(false);
  const parsed = drafts.map(({ weightKg, sellingPrice }) => refSacDraft.safeParse({ weightKg, sellingPrice }));
  const allValid = parsed.every((item) => item.success);
  const valid = parsed.flatMap((item) => (item.success ? [item.data] : []));
  const totals = refSacBatchTotals(valid);
  const remaining = decimalUnits(remainingWeightKg, 3) - decimalUnits(totals.weightKg, 3);
  const exceeds = remaining < 0n;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || pending || (!attempt && (!allValid || exceeds))) return;
    inFlight.current = true;
    setLocalError("");
    try {
      const body =
        attempt ?? refSacGenerateBody.parse({ expectedCompanyId: companyId, requestId: requestId(), sacks: valid });
      setAttempt(body);
      await onGenerate(body);
      setAttempt(null);
      setDrafts([blank()]);
    } catch {
      setLocalError(factoryStockText("factory-stock.theBatchWasNotConfirmed"));
    } finally {
      inFlight.current = false;
    }
  }

  function startNew() {
    setAttempt(null);
    setLocalError("");
    setDrafts([blank()]);
  }

  return { drafts, setDrafts, blank, attempt, localError, allValid, totals, remaining, exceeds, submit, startNew };
}

type SackRowProps = {
  draft: Draft;
  index: number;
  only: boolean;
  onChange: (key: number, field: keyof RefSacDraft, value: string) => void;
  onRemove: (key: number) => void;
};

export function RefSacSackRow({ draft, index, only, onChange, onRemove }: SackRowProps) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 rounded-md border p-2">
      <div className="min-w-0 space-y-1">
        <Label htmlFor={"ref-sac-weight-" + draft.key}>{tNode("factory-stock.sackKg", { value: index + 1 })}</Label>
        <Input
          id={"ref-sac-weight-" + draft.key}
          className="h-11 text-base"
          inputMode="decimal"
          required
          value={draft.weightKg}
          onChange={(event) => onChange(draft.key, "weightKg", event.target.value)}
        />
      </div>
      <div className="min-w-0 space-y-1">
        <Label htmlFor={"ref-sac-price-" + draft.key}>{t("factory-stock.price2")}</Label>
        <Input
          id={"ref-sac-price-" + draft.key}
          className="h-11 text-base"
          inputMode="decimal"
          required
          value={draft.sellingPrice}
          onChange={(event) => onChange(draft.key, "sellingPrice", event.target.value)}
        />
      </div>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        aria-label={t("factory-stock.removeSack", { value: String(index + 1) })}
        disabled={only}
        onClick={() => onRemove(draft.key)}
      >
        {t("factory-stock.remove")}
      </Button>
    </div>
  );
}

export function RefSacBatchTotals({
  weightKg,
  sellingValue,
  remaining,
  exceeds,
}: {
  weightKg: string;
  sellingValue: string;
  remaining: bigint;
  exceeds: boolean;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const projection = useUsdReportProjection();
  return (
    <div className="grid grid-cols-2 gap-3 rounded-md bg-muted/40 p-3 sm:grid-cols-3" aria-live="polite">
      <div>
        <p className="text-xs text-muted-foreground">{t("factory-stock.draftWeight")}</p>
        <strong className="tabular-nums">{formatKg(weightKg, 3, 3)}</strong>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("factory-stock.sellingValue")}</p>
        <strong className="tabular-nums">{formatUsd(sellingValue)}</strong>
        {projection.currencyCode !== "USD" && (
          <p className="text-xs text-muted-foreground">
            {tNode("factory-stock.viewEquivalent", { projection: formatProjectedUsd(projection, sellingValue) })}
          </p>
        )}
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("factory-stock.remainingAfterBatch")}</p>
        <strong className={exceeds ? "tabular-nums text-destructive" : "tabular-nums"}>
          {formatKg(formatDecimalUnits(remaining, 3), 3, 3)}
        </strong>
      </div>
    </div>
  );
}

export function RefSacBatchMessages({
  showExceeds,
  showInvalid,
  localError,
}: {
  showExceeds: boolean;
  showInvalid: boolean;
  localError: string;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      {showExceeds && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("factory-stock.thisBatchExceedsThe")}
        </ErrorText>
      )}
      {showInvalid && <p className="text-sm text-muted-foreground">{t("factory-stock.eachSackNeedsPositive")}</p>}
      {localError && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {localError}
        </ErrorText>
      )}
    </>
  );
}

export function RefSacBatchActions({
  pending,
  retrying,
  submitDisabled,
  onStartNew,
}: {
  pending: boolean;
  retrying: boolean;
  submitDisabled: boolean;
  onStartNew: () => void;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="submit" className="min-h-11" disabled={submitDisabled}>
        {pending ? t("factory-stock.saving") : retrying ? t("factory-stock.retrySameBatch") : t("factory-stock.save")}
      </Button>
      {retrying && !pending && (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={voidAsync(async () => {
            const title = t("factory-stock.checkTheCurrentSack");
            if (await confirmAction({ title })) onStartNew();
          })}
        >
          {t("factory-stock.discardDraftStartNew")}
        </Button>
      )}
    </div>
  );
}
