import type { IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { OptionPicker } from "./OptionPicker";

export type PriceBasis = IntelligenceConfig["pricing"]["basis"];
export interface BasisChoice {
  basis: PriceBasis | null;
  destination: string | null;
}
export const SETTINGS_BASIS: BasisChoice = { basis: null, destination: null };
const FROM_SETTINGS = "settings";

/** A destination basis is sent only once its destination is chosen. */
export function basisParams({ basis, destination }: BasisChoice) {
  if (basis === null || (basis === "destination" && !destination)) return {};
  return { basis, ...(basis === "destination" ? { destination: destination ?? undefined } : {}) };
}

export function useBasisLabels(): Record<PriceBasis, string> {
  const { t } = useModuleTranslation(factoryCatalog);
  return {
    production: t("factory.ownerIntelligence.productionPrice"),
    selling: t("factory.ownerIntelligence.sellingPrice"),
    orders: t("factory.ownerIntelligence.averageInvoicedPrice"),
    destination: t("factory.ownerIntelligence.destinationPriceList"),
  };
}

type Props = { value: BasisChoice; onChange: (value: BasisChoice) => void; destinations?: readonly string[] };

/** Which existing price list values the output. It only reads prices. */
export function PriceBasisSelect({ value, onChange, destinations }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const labels = useBasisLabels();
  const choices = (Object.keys(labels) as PriceBasis[]).filter(
    (basis) => basis !== "destination" || destinations?.length
  );
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">{t("factory.ownerIntelligence.priceBasis")}</Label>
        <Select
          value={value.basis ?? FROM_SETTINGS}
          onValueChange={(next) =>
            onChange({ basis: next === FROM_SETTINGS ? null : (next as PriceBasis), destination: null })
          }
        >
          <SelectTrigger
            className="h-9 w-72 max-w-full"
            aria-label={t("factory.ownerIntelligence.priceBasis")}
            data-testid="select-price-basis"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={FROM_SETTINGS}>{t("factory.ownerIntelligence.asSetInFactoryIntelligence")}</SelectItem>
            {choices.map((basis) => (
              <SelectItem key={basis} value={basis}>
                {labels[basis]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {value.basis === "destination" && (
        <OptionPicker
          label={t("factory.ownerIntelligence.destination")}
          placeholder={t("factory.ownerIntelligence.chooseADestination")}
          options={(destinations ?? []).map((name) => ({ value: name, label: name }))}
          selected={value.destination ? [value.destination] : []}
          onChange={([destination]) => onChange({ ...value, destination: destination ?? null })}
          className="h-9 w-56"
        />
      )}
    </div>
  );
}
