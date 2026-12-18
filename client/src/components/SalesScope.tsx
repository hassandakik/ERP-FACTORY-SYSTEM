import { SupplierProfit } from "./SupplierProfitScope";
import { Input } from "@/components/ui/input";

import type { usePreparationScope } from "./usePreparationScope";
type Props = { form: ReturnType<typeof usePreparationScope>; disabled: boolean };
export function SalesScope(props: Props) {
  return (
    <>
      <SupplierProfit {...props} />
      <SalesComparison {...props} />
      <SalesSummary {...props} />
    </>
  );
}
function SalesComparison({ form, disabled }: Props) {
  const { salesComparison, setSalesComparison } = form;
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={salesComparison.enabled}
          disabled={disabled}
          onChange={(event) => setSalesComparison((value) => ({ ...value, enabled: event.target.checked }))}
        />
        Save exact Sales Comparison
      </label>
      {salesComparison.enabled && (
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">
            Company codes (comma-separated)
            <Input
              value={salesComparison.companyCodes}
              onChange={(event) => setSalesComparison((value) => ({ ...value, companyCodes: event.target.value }))}
            />
          </label>
          <label className="text-xs">
            Comparison start date
            <Input
              type="date"
              value={salesComparison.startDate}
              onChange={(event) => setSalesComparison((value) => ({ ...value, startDate: event.target.value }))}
            />
          </label>
          <label className="text-xs">
            Comparison end date
            <Input
              type="date"
              value={salesComparison.endDate}
              onChange={(event) => setSalesComparison((value) => ({ ...value, endDate: event.target.value }))}
            />
          </label>
        </div>
      )}
    </>
  );
}

function SummaryDates({ form, disabled }: Props) {
  const { salesSummary, setSalesSummary, setSaved } = form;
  return (
    <>
      <label className="text-xs">
        Sales Summary start date
        <Input
          type="date"
          value={salesSummary.startDate}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, startDate: event.target.value }));
          }}
        />
      </label>
      <label className="text-xs">
        Sales Summary end date
        <Input
          type="date"
          value={salesSummary.endDate}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, endDate: event.target.value }));
          }}
        />
      </label>
    </>
  );
}
function SummaryGrouping({ form, disabled }: Props) {
  const { salesSummary, setSalesSummary, setSaved } = form;
  return (
    <>
      <label className="text-xs">
        Sales Summary grouping
        <select
          className="block h-10 w-full rounded-md border bg-background px-3"
          value={salesSummary.grouping}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, grouping: event.target.value as typeof value.grouping }));
          }}
        >
          <option value="daily">Daily</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
      </label>
      <label className="text-xs">
        Sales Summary profit filter
        <select
          className="block h-10 w-full rounded-md border bg-background px-3"
          value={salesSummary.profitFilter}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({
              ...value,
              profitFilter: event.target.value as typeof value.profitFilter,
            }));
          }}
        >
          <option value="all">All</option>
          <option value="positive">Positive profit</option>
          <option value="negative">Negative profit</option>
        </select>
      </label>
    </>
  );
}
function SummaryFilters({ form, disabled }: Props) {
  const { salesSummary, setSalesSummary, setSaved } = form;
  return (
    <>
      <label className="text-xs">
        Sales Summary search
        <Input
          value={salesSummary.search}
          maxLength={100}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, search: event.target.value }));
          }}
        />
      </label>
      <label className="text-xs">
        Sales Summary location IDs
        <Input
          value={salesSummary.locationIds}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, locationIds: event.target.value }));
          }}
        />
      </label>
      <label className="text-xs">
        Sales Summary stock group IDs
        <Input
          value={salesSummary.stockGroupIds}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, stockGroupIds: event.target.value }));
          }}
        />
      </label>
    </>
  );
}
function SalesSummaryMergeView({ form, disabled }: Props) {
  const { salesSummary, setSalesSummary, setSaved } = form;
  return (
    <>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={salesSummary.mergeView}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, mergeView: event.target.checked }));
          }}
        />
        Merge cash and credit sales
      </label>
    </>
  );
}

function SalesSummary({ form, disabled }: Props) {
  const { salesSummary, setSalesSummary, setSaved, singleCaptureReady } = form;
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={salesSummary.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save exact Sales Summary
      </label>
      {salesSummary.enabled && (
        <div className="grid gap-2 sm:grid-cols-3">
          <SummaryDates form={form} disabled={disabled} />
          <SummaryGrouping form={form} disabled={disabled} />
          <SummaryFilters form={form} disabled={disabled} />
          <SalesSummaryMergeView form={form} disabled={disabled} />
        </div>
      )}
      {singleCaptureReady.includes("salesSummary") ? (
        <p className="text-xs text-muted-foreground">Sales Summary ready</p>
      ) : null}
    </>
  );
}
