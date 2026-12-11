// Extracted from ./CreateTransferDialog.tsx
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { NewTransferItem } from "../types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function TransferLocationSelects({
  sourceId,
  setSourceId,
  setItems,
  setItemSearch,
  myLocations,
  destId,
  setDestId,
  destOptions,
}: {
  sourceId: string;
  setSourceId: Dispatch<SetStateAction<string>>;
  setItems: Dispatch<SetStateAction<NewTransferItem[]>>;
  setItemSearch: Dispatch<SetStateAction<string>>;
  myLocations: { id: number; name: string }[];
  destId: string;
  setDestId: Dispatch<SetStateAction<string>>;
  destOptions: { id: number; name: string }[];
}) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
      <div className="space-y-1">
        <label htmlFor="transfer-source-location" className="text-xs font-medium text-muted-foreground">
          {t("pos.transferLocationSelects.fromSource")}
        </label>
        <Select
          value={sourceId}
          onValueChange={(v) => {
            setSourceId(v);
            setItems([]);
            setItemSearch("");
          }}
        >
          <SelectTrigger id="transfer-source-location" data-testid="select-source-location">
            <SelectValue placeholder={t("pos.transferLocationSelects.selectLocation")} />
          </SelectTrigger>
          <SelectContent>
            {myLocations.map((l) => (
              <SelectItem key={l.id} value={String(l.id)}>
                {l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <label htmlFor="transfer-dest-location" className="text-xs font-medium text-muted-foreground">
          {t("pos.transferLocationSelects.toDestination")}
        </label>
        <Select value={destId} onValueChange={setDestId} disabled={!sourceId}>
          <SelectTrigger id="transfer-dest-location" data-testid="select-dest-location">
            <SelectValue placeholder={t("pos.transferLocationSelects.selectLocation")} />
          </SelectTrigger>
          <SelectContent>
            {destOptions.map((l) => (
              <SelectItem key={l.id} value={String(l.id)}>
                {l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
