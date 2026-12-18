import { Input } from "@/components/ui/input";

import type { usePreparationScope } from "./usePreparationScope";
type Props = {form:ReturnType<typeof usePreparationScope>;disabled:boolean};
export function DirectoryScope(props:Props){return <>
<DirectorySelection {...props}/>
<FinancialDates {...props}/>
</>;}
function DirectorySelection({form,disabled}:Props){
const {singleCapture,setSingleCapture,setSaved,singleCaptureReady}=form;
return <>
{(
        [
          ["containers", "Containers"],
          ["accounts", "Accounts"],
          ["parties", "Parties"],
          ["posCustomers", "POS Customers"],
        ] as const
      ).map(([key, label]) => (
        <label className="flex items-center gap-2 text-sm" key={key}>
          <input
            type="checkbox"
            checked={singleCapture[key]}
            disabled={disabled}
            onChange={(event) => {
              setSaved(false);
              setSingleCapture((value) => ({ ...value, [key]: event.target.checked }));
            }}
          />
          Save {label}
          {singleCaptureReady.includes(key) ? <span className="text-xs text-muted-foreground">ready</span> : null}
        </label>
      ))}
<label className="block text-xs font-medium max-w-xs">
        Price List location ID (blank means do not prepare)
        <Input
          inputMode="numeric"
          value={singleCapture.priceListLocationId}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSingleCapture((value) => ({ ...value, priceListLocationId: event.target.value }));
          }}
        />
      </label>
{singleCaptureReady.includes("priceList") ? (
        <p className="text-xs text-muted-foreground">Price List ready</p>
      ) : null}
<label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={singleCapture.combinedInventory}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSingleCapture((value) => ({ ...value, combinedInventory: event.target.checked }));
          }}
        />
        Save complete Combined Inventory
        {singleCaptureReady.includes("combinedInventory") ? (
          <span className="text-xs text-muted-foreground">ready</span>
        ) : null}
      </label>
</>;}

function FinancialDates({form,disabled}:Props){
const {singleCapture,setSingleCapture,setSaved,singleCaptureReady}=form;
return <>
<label className="block text-xs font-medium max-w-xs">
        Net Position as-of date (blank means do not prepare)
        <Input
          type="date"
          value={singleCapture.netPositionToDate}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSingleCapture((value) => ({ ...value, netPositionToDate: event.target.value }));
          }}
        />
      </label>
{singleCaptureReady.includes("netPosition") ? (
        <p className="text-xs text-muted-foreground">Net Position ready</p>
      ) : null}
<div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs font-medium">
          Net Profit start date (leave both blank to skip)
          <Input
            type="date"
            value={singleCapture.netProfitStartDate}
            disabled={disabled}
            onChange={(event) => {
              setSaved(false);
              setSingleCapture((value) => ({ ...value, netProfitStartDate: event.target.value }));
            }}
          />
        </label>
        <label className="block text-xs font-medium">
          Net Profit end date
          <Input
            type="date"
            value={singleCapture.netProfitEndDate}
            disabled={disabled}
            onChange={(event) => {
              setSaved(false);
              setSingleCapture((value) => ({ ...value, netProfitEndDate: event.target.value }));
            }}
          />
        </label>
      </div>
{singleCaptureReady.includes("netProfit") ? (
        <p className="text-xs text-muted-foreground">Net Profit and Analytics statement ready</p>
      ) : null}
</>;}
