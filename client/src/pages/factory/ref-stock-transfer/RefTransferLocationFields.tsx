import { Input } from "@/components/ui/input";
import type { RefTransferOptions } from "./refTransferShared";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function RefTransferLocationFields({
  options,
  markLost,
  source,
  destination,
  notes,
  onSource,
  onDestination,
  onNotes,
}: {
  options: RefTransferOptions;
  markLost: boolean;
  source: string;
  destination: string;
  notes: string;
  onSource: (value: string) => void;
  onDestination: (value: string) => void;
  onNotes: (value: string) => void;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const selectClass = "block w-full rounded-md border bg-background p-2";
  const toOption = (l: { id: number; name: string }) => (
    <option key={l.id} value={l.id}>
      {l.name}
    </option>
  );
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="space-y-1 text-sm">
          {markLost ? t("factory-stock.lastKnownLocationOptional") : t("factory-stock.fromLocation")}
          <select className={selectClass} value={source} onChange={(e) => onSource(e.target.value)}>
            <option value="">{markLost ? t("factory-stock.allLocations") : t("factory-stock.selectSource")}</option>
            {options.locations.map(toOption)}
          </select>
        </label>
        {!markLost && (
          <label className="space-y-1 text-sm">
            {t("factory-stock.toLocation")}
            <select className={selectClass} value={destination} onChange={(e) => onDestination(e.target.value)}>
              <option value="">{t("factory-stock.selectDestination")}</option>
              {options.locations.filter((l) => String(l.id) !== source).map(toOption)}
            </select>
          </label>
        )}
        <label className="space-y-1 text-sm">
          {t("factory-stock.businessDate")}
          <Input value={options.businessDate} readOnly />
        </label>
      </div>
      <label className="block space-y-1 text-sm">
        {t("factory-stock.notes")}
        <Input maxLength={500} value={notes} onChange={(e) => onNotes(e.target.value)} />
      </label>
    </>
  );
}
