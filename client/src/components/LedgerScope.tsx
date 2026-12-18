import { Input } from "@/components/ui/input";

import type { usePreparationScope } from "./usePreparationScope";
export function LedgerScope({form,disabled}:{form:ReturnType<typeof usePreparationScope>;disabled:boolean}){
const {locationMovements,setLocationMovements,ledgerMonthly,setLedgerMonthly,ledgerPeriod,setLedgerPeriod,posDaybook,setPosDaybook,setSaved,singleCaptureReady}=form;
return (<>
<SearchScope form={form} disabled={disabled}/>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={locationMovements.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Location Stock Movements month</label>
        {locationMovements.enabled && <div className="grid gap-2 sm:grid-cols-4">
          <label className="text-xs">Movement location ID<Input inputMode="numeric" value={locationMovements.locationId} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, locationId: event.target.value })); }} /></label>
          <label className="text-xs">Movement stock item ID<Input inputMode="numeric" value={locationMovements.stockItemId} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, stockItemId: event.target.value })); }} /></label>
          <label className="text-xs">Movement year<Input inputMode="numeric" value={locationMovements.year} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, year: event.target.value })); }} /></label>
          <label className="text-xs">Movement month<Input inputMode="numeric" value={locationMovements.month} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, month: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("locationStockMovements") ? <p className="text-xs text-muted-foreground">Location Stock Movements ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ledgerMonthly.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerMonthly((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Account Monthly Summary</label>
        {ledgerMonthly.enabled && <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Monthly summary account ID<Input inputMode="numeric" value={ledgerMonthly.accountId} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerMonthly((value) => ({ ...value, accountId: event.target.value })); }} /></label>
          <label className="text-xs">Calendar year<Input inputMode="numeric" value={ledgerMonthly.year} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerMonthly((value) => ({ ...value, year: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("ledgerMonthly") ? <p className="text-xs text-muted-foreground">Account Monthly Summary ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ledgerPeriod.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerPeriod((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Account Period Summary</label>
        {ledgerPeriod.enabled && <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">Period summary account ID<Input inputMode="numeric" value={ledgerPeriod.accountId} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerPeriod((value) => ({ ...value, accountId: event.target.value })); }} /></label>
          <label className="text-xs">Year<Input inputMode="numeric" value={ledgerPeriod.year} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerPeriod((value) => ({ ...value, year: event.target.value })); }} /></label>
          <label className="text-xs">Month<Input inputMode="numeric" value={ledgerPeriod.month} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerPeriod((value) => ({ ...value, month: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("ledgerPeriod") ? <p className="text-xs text-muted-foreground">Account Period Summary ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={posDaybook.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setPosDaybook((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact POS Daybook day</label>
        {posDaybook.enabled && <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Permitted POS location ID<Input inputMode="numeric" value={posDaybook.locationId} disabled={disabled} onChange={(event) => { setSaved(false); setPosDaybook((value) => ({ ...value, locationId: event.target.value })); }} /></label>
          <label className="text-xs">POS Daybook date<Input type="date" value={posDaybook.date} disabled={disabled} onChange={(event) => { setSaved(false); setPosDaybook((value) => ({ ...value, date: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("posDaybook") ? <p className="text-xs text-muted-foreground">POS Daybook ready</p> : null}
</>);
}

function SearchScope({form,disabled}:{form:ReturnType<typeof usePreparationScope>;disabled:boolean}){
const {stockQueryPage,setStockQueryPage,offloadSearch,setOffloadSearch,setSaved,singleCaptureReady}=form;
return <>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={stockQueryPage.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setStockQueryPage((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Stock Query page</label>
        {stockQueryPage.enabled && <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Stock Query page<Input inputMode="numeric" value={stockQueryPage.page} disabled={disabled} onChange={(event) => { setSaved(false); setStockQueryPage((value) => ({ ...value, page: event.target.value })); }} /></label>
          <label className="text-xs">Stock Query search<Input value={stockQueryPage.search} maxLength={100} disabled={disabled} onChange={(event) => { setSaved(false); setStockQueryPage((value) => ({ ...value, search: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("stockQueryPage") ? <p className="text-xs text-muted-foreground">Exact Stock Query page ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={offloadSearch.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setOffloadSearch((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Offload Search</label>
        {offloadSearch.enabled ? <label className="block max-w-xs text-xs">Offload search<Input value={offloadSearch.query} minLength={2} maxLength={100} disabled={disabled} onChange={(event) => { setSaved(false); setOffloadSearch((value) => ({ ...value, query: event.target.value })); }} /></label> : null}
        {singleCaptureReady.includes("offloadSearch") ? <p className="text-xs text-muted-foreground">Exact Offload Search ready</p> : null}
</>;}
