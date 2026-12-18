import { LedgerScope } from "./LedgerScope";
import { StockScope } from "./StockScope";
import { SalesScope } from "./SalesScope";
import { DirectoryScope } from "./DirectoryScope";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { usePreparationScope } from "./usePreparationScope";
export function OfflinePreparationScopeSelector({ disabled }: { disabled: boolean }) {
  const form = usePreparationScope();
  const {
    scope,
    setScope,
    inventory,
    setInventory,
    stockItems,
    setStockItems,
    salesDetail,
    setSalesDetail,
    saved,
    setSaved,
    inventoryReady,
    daybookReady,
    stockItemsReady,
    salesDetailReady,
    persist,
  } = form;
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
              onChange={(event) =>
                setStockItems((value) => ({ ...value, active: event.target.value as typeof value.active }))
              }
            >
              <option value="all">Active and inactive</option>
              <option value="true">Active only</option>
              <option value="false">Inactive only</option>
            </select>
          </label>
        </div>
      )}
      {stockItems.enabled && (
        <p className="text-xs text-muted-foreground">{stockItemsReady ?? "Stock Items scope not prepared yet."}</p>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={salesDetail.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesDetail((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save complete Sales Detail pages
      </label>
      {salesDetail.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs font-medium">
            Start date
            <Input
              type="date"
              value={salesDetail.startDate}
              disabled={disabled}
              onChange={(event) => setSalesDetail((value) => ({ ...value, startDate: event.target.value }))}
            />
          </label>
          <label className="text-xs font-medium">
            End date
            <Input
              type="date"
              value={salesDetail.endDate}
              disabled={disabled}
              onChange={(event) => setSalesDetail((value) => ({ ...value, endDate: event.target.value }))}
            />
          </label>
          <label className="text-xs font-medium">
            Location IDs (comma-separated; blank means all permitted)
            <Input
              value={salesDetail.locationIds}
              disabled={disabled}
              onChange={(event) => setSalesDetail((value) => ({ ...value, locationIds: event.target.value }))}
            />
          </label>
          <label className="text-xs font-medium">
            Stock group IDs (comma-separated)
            <Input
              value={salesDetail.stockGroupIds}
              disabled={disabled}
              onChange={(event) => setSalesDetail((value) => ({ ...value, stockGroupIds: event.target.value }))}
            />
          </label>
          <label className="text-xs font-medium">
            Search
            <Input
              value={salesDetail.search}
              maxLength={100}
              disabled={disabled}
              onChange={(event) => setSalesDetail((value) => ({ ...value, search: event.target.value }))}
            />
          </label>
        </div>
      )}
      {salesDetail.enabled && (
        <p className="text-xs text-muted-foreground">{salesDetailReady ?? "Sales Detail scope not prepared yet."}</p>
      )}
      <fieldset className="space-y-2 rounded border p-2">
        <legend className="px-1 text-xs font-medium">Complete authorized directories</legend>
        <DirectoryScope form={form} disabled={disabled} />
        <SalesScope form={form} disabled={disabled} />
        <StockScope form={form} disabled={disabled} />
        <LedgerScope form={form} disabled={disabled} />
      </fieldset>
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
        <span className="text-xs text-muted-foreground">{saved ? "Exact preparation scope saved." : ""}</span>
      </div>
    </section>
  );
}
