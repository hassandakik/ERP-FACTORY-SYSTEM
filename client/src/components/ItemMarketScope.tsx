import { Input } from "@/components/ui/input";

import type { usePreparationScope } from "./usePreparationScope";
type Props = { form: ReturnType<typeof usePreparationScope>; disabled: boolean };
function MarketDates({ form, disabled }: Props) {
  const { itemMarket, setItemMarket, setSaved } = form;
  return (
    <>
      <label className="text-xs">
        Item Market start date
        <Input
          type="date"
          value={itemMarket.startDate}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setItemMarket((value) => ({ ...value, startDate: event.target.value }));
          }}
        />
      </label>
      <label className="text-xs">
        Item Market end date
        <Input
          type="date"
          value={itemMarket.endDate}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setItemMarket((value) => ({ ...value, endDate: event.target.value }));
          }}
        />
      </label>
    </>
  );
}
function MarketFilters({ form, disabled }: Props) {
  const { itemMarket, setItemMarket, setSaved } = form;
  return (
    <>
      <label className="text-xs">
        Item Market stock group names
        <Input
          value={itemMarket.stockGroupNames}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setItemMarket((value) => ({ ...value, stockGroupNames: event.target.value }));
          }}
        />
      </label>
      <label className="text-xs">
        Item Market search
        <Input
          value={itemMarket.search}
          maxLength={100}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setItemMarket((value) => ({ ...value, search: event.target.value }));
          }}
        />
      </label>
    </>
  );
}
export function ItemMarket({ form, disabled }: Props) {
  const { itemMarket, setItemMarket, setSaved, singleCaptureReady } = form;
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={itemMarket.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setItemMarket((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save exact active-company Item Market
      </label>
      {itemMarket.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <MarketDates form={form} disabled={disabled} />
          <MarketFilters form={form} disabled={disabled} />
        </div>
      )}
      {singleCaptureReady.includes("itemMarket") ? (
        <p className="text-xs text-muted-foreground">Item Market ready</p>
      ) : null}
    </>
  );
}
