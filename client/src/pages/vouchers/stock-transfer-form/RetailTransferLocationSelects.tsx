// Extracted from ./RetailVoucherTransferForm.tsx
import { ArrowRightLeft } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type RetailPosItem } from "@/pages/pos/retailPosTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export type Location = { id: number; name: string };

export type TransferLine = { item: RetailPosItem; quantity: number; requestKey: string };

export function RetailTransferLocationSelects({
  sourceId,
  setSourceId,
  setLines,
  setSearch,
  saving,
  scanning,
  locations,
  destinationId,
  setDestinationId,
}: {
  sourceId: number | null;
  setSourceId: React.Dispatch<React.SetStateAction<number | null>>;
  setLines: React.Dispatch<React.SetStateAction<TransferLine[]>>;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  saving: boolean;
  scanning: boolean;
  locations: Location[];
  destinationId: number | null;
  setDestinationId: React.Dispatch<React.SetStateAction<number | null>>;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="inline-flex items-center gap-2 text-sm font-semibold">
        <ArrowRightLeft className="h-4 w-4" /> {t("vouchers.retailStockTransfer")}
      </span>
      <label className="flex min-w-0 items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t("vouchers.from2")}</span>
        <Select
          value={sourceId ? String(sourceId) : ""}
          onValueChange={(value) => {
            setSourceId(Number(value));
            setLines([]);
            setSearch("");
          }}
          disabled={saving || scanning}
        >
          <SelectTrigger className="w-40" data-testid="retail-transfer-source">
            <SelectValue placeholder={t("vouchers.sourceLocation")} />
          </SelectTrigger>
          <SelectContent>
            {locations.map((loc) => (
              <SelectItem key={loc.id} value={String(loc.id)}>
                {loc.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="flex min-w-0 items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t("vouchers.to")}</span>
        <Select
          value={destinationId ? String(destinationId) : ""}
          onValueChange={(value) => setDestinationId(Number(value))}
          disabled={saving}
        >
          <SelectTrigger className="w-40" data-testid="retail-transfer-destination">
            <SelectValue placeholder={t("vouchers.destinationLocation")} />
          </SelectTrigger>
          <SelectContent>
            {locations
              .filter((loc) => loc.id !== sourceId)
              .map((loc) => (
                <SelectItem key={loc.id} value={String(loc.id)}>
                  {loc.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </label>
    </div>
  );
}
