// Extracted from ./CreateTransferDialog.tsx
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { NewTransferItem } from "../types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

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
  return (
    <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
      <div className="space-y-1">
        <label htmlFor="transfer-source-location" className="text-xs font-medium text-muted-foreground">
          From (Source)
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
            <SelectValue placeholder="Select location…" />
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
          To (Destination)
        </label>
        <Select value={destId} onValueChange={setDestId} disabled={!sourceId}>
          <SelectTrigger id="transfer-dest-location" data-testid="select-dest-location">
            <SelectValue placeholder="Select location…" />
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
