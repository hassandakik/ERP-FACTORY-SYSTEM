import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { getVerifiedOfflineReadScope } from "@/lib/offline/offlineReadCache";
import {
  loadOfflinePreparationSelections,
  saveOfflinePreparationSelections,
  type DaybookPreparationSelection,
} from "@/lib/offline/offlinePreparationSelections";
import { readPreparedInventorySelection } from "@/lib/offline/prepareSelectedInventoryPages";
import { readPreparedDaybookSelection } from "@/lib/offline/prepareSelectedDaybookPages";
import { readPreparedStockItemSelection } from "@/lib/offline/prepareSelectedStockItemPages";

const initial = (): DaybookPreparationSelection => ({
  enabled: false,
  startDate: getAppDate(),
  endDate: getAppDate(),
  sort: "desc",
  hideHistoricalOtw: true,
  pageSize: 100,
});

export function OfflinePreparationScopeSelector({ disabled }: { disabled: boolean }) {
  const [scope, setScope] = useState<DaybookPreparationSelection>(initial);
  const [inventory, setInventory] = useState({ enabled: true, locationId: "", pageSize: 100 as 100 | 250 });
  const [stockItems, setStockItems] = useState({ enabled: false, search: "", active: "all" as "all" | "true" | "false", pageSize: 100 as 100 | 250 });
  const [saved, setSaved] = useState(false);
  const [inventoryReady, setInventoryReady] = useState<string | null>(null);
  const [daybookReady, setDaybookReady] = useState<string | null>(null);
  const [stockItemsReady, setStockItemsReady] = useState<string | null>(null);

  useEffect(() => {
    const actor = getVerifiedOfflineReadScope();
    const existing = actor ? loadOfflinePreparationSelections(actor) : null;
    if (existing) {
      setScope(existing.daybook);
      setInventory({
        enabled: existing.inventory.enabled,
        locationId: existing.inventory.locationId === null ? "" : String(existing.inventory.locationId),
        pageSize: existing.inventory.pageSize,
      });
      setStockItems(existing.stockItems);
    }
    if (actor) void readPreparedInventorySelection(actor).then((value) => setInventoryReady(value ? `${value.pages} pages ready` : null));
    if (actor) void readPreparedDaybookSelection(actor).then((value) => setDaybookReady(value ? `${value.pages} pages ready` : null));
    if (actor) void readPreparedStockItemSelection(actor).then((value) => setStockItemsReady(value ? `${value.pages} pages ready` : null));
  }, []);

  const persist = () => {
    const actor = getVerifiedOfflineReadScope();
    if (!actor) return setSaved(false);
    try {
      saveOfflinePreparationSelections(actor, scope, {
        enabled: inventory.enabled,
        locationId: inventory.locationId ? Number(inventory.locationId) : null,
        pageSize: inventory.pageSize,
      }, stockItems);
      setSaved(true);
    } catch {
      setSaved(false);
    }
  };

  return (
    <section className="rounded-md border p-3 space-y-3" aria-label="Choose offline data scope">
      <div>
        <h4 className="text-sm font-semibold">Choose bounded data to prepare</h4>
        <p className="text-xs text-muted-foreground">
          Exact dates and filters stay separate. This records a requested scope only; it stays pending until every page
          can be downloaded under one authoritative dataset revision.
        </p>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={scope.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setScope((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save Daybook for an exact date range
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={inventory.enabled}
          disabled={disabled}
          onChange={(event) => setInventory((value) => ({ ...value, enabled: event.target.checked }))}
        />
        Save complete Inventory pages
      </label>
      {inventory.enabled && (
        <label className="text-xs font-medium block max-w-xs">
          Location ID (blank means all permitted locations)
          <Input
            inputMode="numeric"
            value={inventory.locationId}
            disabled={disabled}
            onChange={(event) => setInventory((value) => ({ ...value, locationId: event.target.value }))}
          />
        </label>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={stockItems.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockItems((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save complete Stock Items pages
      </label>
      {stockItems.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs font-medium">
            Search (blank means all items)
            <Input
              value={stockItems.search}
              maxLength={100}
              disabled={disabled}
              onChange={(event) => setStockItems((value) => ({ ...value, search: event.target.value }))}
            />
          </label>
          <label className="text-xs font-medium">
            Status
            <select
              className="block h-10 w-full rounded-md border bg-background px-3"
              value={stockItems.active}
              disabled={disabled}
              onChange={(event) => setStockItems((value) => ({ ...value, active: event.target.value as typeof value.active }))}
            >
              <option value="all">Active and inactive</option>
              <option value="true">Active only</option>
              <option value="false">Inactive only</option>
            </select>
          </label>
        </div>
      )}
      {stockItems.enabled && <p className="text-xs text-muted-foreground">{stockItemsReady ?? "Stock Items scope not prepared yet."}</p>}
      {inventory.enabled && (
        <p className="text-xs text-muted-foreground">{inventoryReady ?? "Inventory scope not prepared yet."}</p>
      )}
      {scope.enabled && (
        <p className="text-xs text-muted-foreground">{daybookReady ?? "Daybook scope not prepared yet."}</p>
      )}
      {scope.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs font-medium">
            Start date
            <Input
              type="date"
              value={scope.startDate}
              disabled={disabled}
              onChange={(event) => {
                setSaved(false);
                setScope((value) => ({ ...value, startDate: event.target.value }));
              }}
            />
          </label>
          <label className="text-xs font-medium">
            End date
            <Input
              type="date"
              value={scope.endDate}
              disabled={disabled}
              onChange={(event) => {
                setSaved(false);
                setScope((value) => ({ ...value, endDate: event.target.value }));
              }}
            />
          </label>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={persist}>
          Save preparation scope
        </Button>
        <span className="text-xs text-muted-foreground">
          {saved ? "Exact preparation scope saved." : ""}
        </span>
      </div>
    </section>
  );
}
