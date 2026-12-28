import type { Location } from "./FactoryInvoiceCreateTypes";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MapPin } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export const labelFor = (htmlFor: string) => ({ htmlFor, className: "text-sm font-medium mb-1 block" });
const DATE_INPUT = { id: "invoice-create-date", type: "date" } as const;

export function StockLocationField({
  selectedLocationId,
  setSelectedLocationId,
  locations,
}: {
  selectedLocationId: string;
  setSelectedLocationId: (value: string) => void;
  locations: Location[];
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div>
      <label htmlFor="invoice-create-location" className="text-sm font-medium mb-1 block">
        <MapPin className="inline h-3 w-3 me-1" />
        {t("factory-sales.pickingLocation")}
      </label>
      <Select value={selectedLocationId} onValueChange={setSelectedLocationId}>
        <SelectTrigger id="invoice-create-location" data-testid="select-location">
          <SelectValue placeholder={t("factory-sales.selectLocation")} />
        </SelectTrigger>
        <SelectContent>
          {locations.map((loc) => (
            <SelectItem key={loc.id} value={loc.id.toString()} data-testid={`select-location-option-${loc.id}`}>
              {loc.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function OrderDateField({ orderDate, onChange }: { orderDate: string; onChange: (date: string) => void }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div>
      <label {...labelFor("invoice-create-date")}>{t("factory-sales.date")}</label>
      <Input
        {...DATE_INPUT}
        value={orderDate}
        onChange={(e) => onChange(e.target.value)}
        data-testid="input-order-date"
      />
    </div>
  );
}
