import { Input } from "@/components/ui/input";

import type { usePreparationScope } from "./usePreparationScope";
type Props = { form: ReturnType<typeof usePreparationScope>; disabled: boolean };
function SupplierIdentity({ form }: Props) {
  const { supplierProfit, setSupplierProfit } = form;
  return (
    <>
      <label className="text-xs">
        Supplier ID
        <Input
          inputMode="numeric"
          value={supplierProfit.supplierId}
          onChange={(event) => setSupplierProfit((value) => ({ ...value, supplierId: event.target.value }))}
        />
      </label>
      <label className="text-xs">
        Group ID (optional)
        <Input
          inputMode="numeric"
          value={supplierProfit.groupId}
          onChange={(event) => setSupplierProfit((value) => ({ ...value, groupId: event.target.value }))}
        />
      </label>
    </>
  );
}
function SupplierProfitGrouping({ form }: Props) {
  const { supplierProfit, setSupplierProfit } = form;
  return (
    <>
      <label className="text-xs">
        Grouping
        <select
          className="block h-10 w-full rounded-md border bg-background px-3"
          value={supplierProfit.grouping}
          onChange={(event) =>
            setSupplierProfit((value) => ({ ...value, grouping: event.target.value as typeof value.grouping }))
          }
        >
          <option value="daily">Daily</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
      </label>
    </>
  );
}

function SupplierPeriod({ form }: Props) {
  const { supplierProfit, setSupplierProfit } = form;
  return (
    <>
      <label className="text-xs">
        Supplier Profit start date
        <Input
          type="date"
          value={supplierProfit.startDate}
          onChange={(event) => setSupplierProfit((value) => ({ ...value, startDate: event.target.value }))}
        />
      </label>
      <label className="text-xs">
        Supplier Profit end date
        <Input
          type="date"
          value={supplierProfit.endDate}
          onChange={(event) => setSupplierProfit((value) => ({ ...value, endDate: event.target.value }))}
        />
      </label>
    </>
  );
}
export function SupplierProfit({ form, disabled }: Props) {
  const { supplierProfit, setSupplierProfit } = form;
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={supplierProfit.enabled}
          disabled={disabled}
          onChange={(event) => setSupplierProfit((value) => ({ ...value, enabled: event.target.checked }))}
        />
        Save exact Supplier Profit
      </label>
      {supplierProfit.enabled && (
        <div className="grid gap-2 sm:grid-cols-3">
          <SupplierIdentity form={form} disabled={disabled} />
          <SupplierProfitGrouping form={form} disabled={disabled} />
          <SupplierPeriod form={form} disabled={disabled} />
        </div>
      )}
    </>
  );
}
