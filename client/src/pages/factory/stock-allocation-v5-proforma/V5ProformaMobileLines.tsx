import { ErrorText } from "@/components/error-help/ErrorText";
import { formatQuantity } from "@/lib/formatNumber";
import { AlertTriangle, Trash2 } from "lucide-react";
import { NumericInput } from "@/components/ui/numeric-input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { duoMobileText } from "@/i18n/iphoneDuoMobileTranslations";
import { formatNumber } from "@/lib/format/numbers";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type PricingMode = "per_bale" | "per_kg";
export type MobileProformaRow = {
  articleCode: string;
  productName: string;
  categoryName?: string;
  freeToPromise: number;
  stockAvailable: number;
  currentStock?: number;
  totalLoaded: number;
};

type Props = {
  rows: MobileProformaRow[];
  quantities: Record<string, string>;
  prices: Record<string, string>;
  kgPrices: Record<string, string>;
  pricingModes: Record<string, PricingMode>;
  onQuantityChange: (articleCode: string, value: string) => void;
  onPriceChange: (articleCode: string, value: string) => void;
  onKgPriceChange: (articleCode: string, value: string) => void;
  onModeChange: (articleCode: string, mode: PricingMode) => void;
  weightPerBale: (articleCode: string) => number;
  shortageCount: (row: MobileProformaRow, quantity: number) => number;
  multiplier?: number;
  errors?: Record<string, string>;
  existingCodes?: ReadonlySet<string>;
  onClear?: (articleCode: string) => void;
  variant: "create" | "edit";
};

/**
 * Phone-only presentation of the same controlled V5 proforma draft used by the
 * desktop table. All writes go through the existing parent handlers.
 *
 * The two layouts intentionally share state, but have distinct test IDs; only
 * one is visible at a time, including short landscape touch screens.
 */
export function V5ProformaMobileLines(props: Props) {
  const { onClear, multiplier = 1 } = props;
  const language = useOptionalApplicationLanguage()?.language ?? "en";
  const tx = (key: Parameters<typeof duoMobileText>[0]) => duoMobileText(key, language);
  return (
    <section
      className="mx-3 space-y-3 rounded-b-xl border border-t-0 bg-card p-3 md:hidden phone-land:block sm:mx-5"
      aria-label={tx(props.variant === "create" ? "createLines" : "editLines")}
      data-testid={props.variant === "create" ? "v5-create-mobile-lines" : "v5-edit-mobile-lines"}
    >
      {props.rows.map((row) => {
        const raw = props.quantities[row.articleCode] ?? "";
        const quantity = Math.max(0, Number.parseInt(raw, 10) || 0);
        const short = quantity > 0 ? props.shortageCount(row, quantity) : 0;
        const weight = props.weightPerBale(row.articleCode);
        const totalWeight = getTotalWeight(quantity, weight);
        const requested = quantity * multiplier;
        const mode = props.pricingModes[row.articleCode] ?? "per_bale";
        const error = props.errors?.[`qty_${row.articleCode}`];
        const existing = props.existingCodes?.has(row.articleCode) && quantity > 0;
        const renderVariant = () => (
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-2 text-xs">
            {props.variant === "create" && (
              <div>
                <span className="block text-muted-foreground">{tx("currentStock")}</span>
                <strong className="tabular-nums">{formatQuantity(row.currentStock ?? 0)}</strong>
              </div>
            )}
            {renderAvailableBalance(row, tx)}
            <div>
              <span className="block text-muted-foreground">{tx("totalWeight")}</span>
              <KgSection totalWeight={totalWeight} />
            </div>
            {multiplier > 1 ? (
              <div className="col-span-2">
                <span className="block text-muted-foreground">
                  {tx("expectedAcrossContainers")} · {multiplier}
                </span>
                <strong className="tabular-nums">
                  {formatQuantity(requested)} {tx("bales")}
                </strong>
              </div>
            ) : null}
          </div>
        );
        return (
          <article
            key={row.articleCode}
            className={cn(
              "min-w-0 rounded-xl border bg-background p-3 shadow-sm",
              quantity > 0 && "border-violet-500/40 bg-violet-500/[0.04]"
            )}
            data-testid={`v5-${props.variant}-mobile-line-${row.articleCode}`}
          >
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="break-words text-sm font-semibold">{row.productName}</h3>
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{row.articleCode}</p>
                {row.categoryName ? <p className="mt-1 text-xs text-muted-foreground">{row.categoryName}</p> : null}
              </div>
              {existing && onClear ? renderClearLine(row, props.variant, onClear, tx("removeLine")) : null}
            </div>
            {renderVariant()}
            <div className="mt-3 grid grid-cols-1 gap-3">
              <label className="block min-w-0 text-sm font-medium">
                {tx("quantityPerContainer")}
                {renderNumericInput({
                  raw,
                  onQuantityChange: props.onQuantityChange,
                  row,
                  tx,
                  error,
                  short,
                  variant: props.variant,
                })}
              </label>
              <div className="min-w-0">
                <span className="block text-sm font-medium">{tx("price")}</span>
                <div className="mt-1 flex min-w-0 items-center gap-2">
                  <ToggleGroup className="shrink-0" aria-label={`${tx("price")}: ${row.productName}`}>
                    {(["per_bale", "per_kg"] as const).map((nextMode) => (
                      <ToggleGroupItem
                        pressed={mode === nextMode}
                        key={nextMode}
                        onClick={() => props.onModeChange(row.articleCode, nextMode)}
                        data-testid={`v5-${props.variant}-mobile-mode-${nextMode}-${row.articleCode}`}
                      >
                        {tx(nextMode === "per_kg" ? "perKg" : "perBale")}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  <NumericInput
                    inputMode="decimal"
                    min={0}
                    step={mode === "per_kg" ? "0.001" : "0.01"}
                    value={isPerKg(mode, props, row)}
                    onChange={(event) =>
                      mode === "per_kg"
                        ? props.onKgPriceChange(row.articleCode, event.target.value)
                        : props.onPriceChange(row.articleCode, event.target.value)
                    }
                    onFocus={(event) => event.target.select()}
                    aria-label={`${tx("price")} ${tx(mode === "per_kg" ? "perKg" : "perBale")}: ${row.productName}`}
                    className="h-11 min-w-0 flex-1 text-base tabular-nums"
                    data-testid={`v5-${props.variant}-mobile-price-${row.articleCode}`}
                  />
                </div>
              </div>
            </div>
            {error ? (
              <ErrorText className="mt-2 text-xs text-destructive" role="alert">
                {error}
              </ErrorText>
            ) : null}
            {short > 0 ? (
              <p className="mt-2 flex items-center gap-1 text-xs text-warning-soft-foreground">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {props.variant === "create"
                  ? `${tx("shortBales")} ${formatQuantity(short)} ${tx("bales")}`
                  : tx("lowStock")}
              </p>
            ) : null}
          </article>
        );
      })}
      {!props.rows.length ? (
        <p className="p-6 text-center text-sm text-muted-foreground">{tx("noMatchingItems")}</p>
      ) : null}
    </section>
  );
}

function renderNumericInput({
  raw,
  onQuantityChange,
  row,
  tx,
  error,
  short,
  variant,
}: {
  raw: string;
  onQuantityChange: (articleCode: string, value: string) => void;
  row: MobileProformaRow;
  tx: (key: Parameters<typeof duoMobileText>[0]) => string;
  error: string | undefined;
  short: number;
  variant: Props["variant"];
}) {
  return (
    <NumericInput
      inputMode="numeric"
      min={0}
      value={raw}
      onChange={(event) => onQuantityChange(row.articleCode, event.target.value)}
      onFocus={(event) => event.target.select()}
      aria-label={`${tx("quantityPerContainer")}: ${row.productName}`}
      aria-invalid={Boolean(error)}
      className={cn("mt-1 h-11 w-full text-base tabular-nums", (error || short > 0) && "border-warning")}
      data-testid={`v5-${variant}-mobile-qty-${row.articleCode}`}
    />
  );
}

function renderAvailableBalance(row: MobileProformaRow, tx: (key: Parameters<typeof duoMobileText>[0]) => string) {
  return (
    <div>
      <span className="block text-muted-foreground">{tx("availableBalance")}</span>
      <strong
        className={cn("tabular-nums", row.freeToPromise < 0 ? "text-destructive" : "text-success-soft-foreground")}
      >
        {row.freeToPromise > 0 ? "+" : ""}
        {formatQuantity(row.freeToPromise)}
      </strong>
    </div>
  );
}

function renderClearLine(
  row: MobileProformaRow,
  variant: Props["variant"],
  onClear: NonNullable<Props["onClear"]>,
  label: string
) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="h-11 w-11 shrink-0 text-destructive"
      aria-label={`${label}: ${row.productName}`}
      onClick={() => onClear(row.articleCode)}
      data-testid={`v5-${variant}-mobile-clear-${row.articleCode}`}
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}

function getTotalWeight(quantity: number, weight: number) {
  return quantity > 0 && weight > 0 ? quantity * weight : 0;
}

function isPerKg(mode: PricingMode, props: Props, row: MobileProformaRow) {
  return mode === "per_kg" ? (props.kgPrices[row.articleCode] ?? "") : (props.prices[row.articleCode] ?? "");
}

function KgSection({ totalWeight }: { totalWeight: number }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <strong className="tabular-nums">
      {totalWeight
        ? t("factory-sales.kg", {
            totalWeight: String(formatNumber(totalWeight, { maximumFractionDigits: 1 })),
          })
        : "—"}
    </strong>
  );
}
