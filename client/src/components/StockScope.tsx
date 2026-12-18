import { ItemMarket } from "./ItemMarketScope";
import { Input } from "@/components/ui/input";

import type { usePreparationScope } from "./usePreparationScope";
type Props = { form: ReturnType<typeof usePreparationScope>; disabled: boolean };
export function StockScope(props: Props) {
  return (
    <>
      <OpeningStock {...props} />
      <TransferHistory {...props} />
      <StockInSales {...props} />
      <ItemMarket {...props} />
    </>
  );
}
function OpeningStock({ form, disabled }: Props) {
  const { openingStock, setOpeningStock, setSaved, singleCaptureReady } = form;
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={openingStock.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setOpeningStock((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save Opening Stock summary and grouped detail
      </label>
      {openingStock.enabled ? (
        <label className="block max-w-xs text-xs font-medium">
          Opening Stock location IDs
          <Input
            value={openingStock.locationIds}
            disabled={disabled}
            placeholder="Blank means all permitted locations"
            onChange={(event) => {
              setSaved(false);
              setOpeningStock((value) => ({ ...value, locationIds: event.target.value }));
            }}
          />
        </label>
      ) : null}
      {singleCaptureReady.includes("openingStock") ? (
        <p className="text-xs text-muted-foreground">Opening Stock ready</p>
      ) : null}
    </>
  );
}

function TransferHistory({ form, disabled }: Props) {
  const { transferHistory, setTransferHistory, setSaved, singleCaptureReady } = form;
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={transferHistory.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setTransferHistory((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save exact Stock Transfer History
      </label>
      {transferHistory.enabled ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">
            Transfer History start date
            <Input
              type="date"
              value={transferHistory.startDate}
              disabled={disabled}
              onChange={(event) => {
                setSaved(false);
                setTransferHistory((value) => ({ ...value, startDate: event.target.value }));
              }}
            />
          </label>
          <label className="text-xs">
            Transfer History end date
            <Input
              type="date"
              value={transferHistory.endDate}
              disabled={disabled}
              onChange={(event) => {
                setSaved(false);
                setTransferHistory((value) => ({ ...value, endDate: event.target.value }));
              }}
            />
          </label>
        </div>
      ) : null}
      {singleCaptureReady.includes("transferHistory") ? (
        <p className="text-xs text-muted-foreground">Stock Transfer History ready</p>
      ) : null}
    </>
  );
}

function StockSalesDates({ form, disabled }: Props) {
  const { stockInSales, setStockInSales, setSaved } = form;
  return (
    <>
      <label className="text-xs">
        Stock &amp; Sales start date
        <Input
          type="date"
          value={stockInSales.startDate}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockInSales((value) => ({ ...value, startDate: event.target.value }));
          }}
        />
      </label>
      <label className="text-xs">
        Stock &amp; Sales end date
        <Input
          type="date"
          value={stockInSales.endDate}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockInSales((value) => ({ ...value, endDate: event.target.value }));
          }}
        />
      </label>
    </>
  );
}
function StockInSalesGrouping({ form, disabled }: Props) {
  const { stockInSales, setStockInSales, setSaved } = form;
  return (
    <>
      <label className="text-xs">
        Stock &amp; Sales grouping
        <select
          className="block h-10 w-full rounded-md border bg-background px-3"
          value={stockInSales.grouping}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockInSales((value) => ({ ...value, grouping: event.target.value as typeof value.grouping }));
          }}
        >
          <option value="daily">Daily</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
      </label>
    </>
  );
}

function StockSalesFilters({ form, disabled }: Props) {
  const { stockInSales, setStockInSales, setSaved } = form;
  return (
    <>
      <label className="text-xs">
        Stock &amp; Sales location IDs
        <Input
          value={stockInSales.locationIds}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockInSales((value) => ({ ...value, locationIds: event.target.value }));
          }}
        />
      </label>
      <label className="text-xs">
        Stock &amp; Sales stock group IDs
        <Input
          value={stockInSales.stockGroupIds}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockInSales((value) => ({ ...value, stockGroupIds: event.target.value }));
          }}
        />
      </label>
      <label className="text-xs">
        Stock &amp; Sales search
        <Input
          value={stockInSales.search}
          maxLength={100}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockInSales((value) => ({ ...value, search: event.target.value }));
          }}
        />
      </label>
    </>
  );
}
function StockInSales({ form, disabled }: Props) {
  const { stockInSales, setStockInSales, setSaved, singleCaptureReady } = form;
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={stockInSales.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockInSales((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save exact Stock &amp; Sales summary
      </label>
      {stockInSales.enabled && (
        <div className="grid gap-2 sm:grid-cols-3">
          <StockSalesDates form={form} disabled={disabled} />
          <StockInSalesGrouping form={form} disabled={disabled} />
          <StockSalesFilters form={form} disabled={disabled} />
        </div>
      )}
      {singleCaptureReady.includes("stockInSales") ? (
        <p className="text-xs text-muted-foreground">Stock &amp; Sales ready</p>
      ) : null}
    </>
  );
}
