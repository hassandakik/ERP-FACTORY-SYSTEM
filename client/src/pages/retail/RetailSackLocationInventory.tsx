import {SackReportExcelButton} from "./SackReportExcelButton";
import {useCan} from "@/hooks/useCan";
import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {useCompany} from "@/contexts/CompanyContext";
import {getJson,type Location} from "./retailInventoryTypes";
import type {SupplierOption} from "./retailSupplierImportTypes";
import {RetailSackOffloadDialog} from "./RetailSackOffloadDialog";

type Status="remaining"|"receiving"|"available"|"in_transit"|"sold"|"discarded"|"all";
type Filters={sackId:string;sackIds:string;sackReference:string;locationId:string;supplierId:string;search:string;status:Status;
 category:string;brand:string;size:string;color:string};
type Row={key:string;sackId:number;sackReference:string;sackCode:string;supplierId:number;receivedDate:string;
 originalLocationId:number;locationId:number;rowNumber:number;variantId:number;barcode:string;status:Exclude<Status,"remaining"|"all">;
 name:string;category:string;brand:string;size:string;color:string;sku:string;originalQuantity:number;
 quantity:number;remainingQuantity:number;value:string;remainingValue:string;averageCost:string};
type Result={rows:Row[];total:number;nextOffset:number|null;asOf:string;summary:{
 receivingQuantity:number;availableQuantity:number;inTransitQuantity:number;inTransitValue:string;soldQuantity:number;discardedQuantity:number;remainingQuantity:number;
 remainingValue:string;receivingValue:string;availableValue:string;soldValue:string;discardedValue:string};
 facets:Record<"category"|"brand"|"size"|"color",string[]>};
type SackOption={id:number;reference:string;code:string;supplierId:number};
const url="/api/retail/sack-location-inventory";
const defaults=(locationId="",reference=""):Filters=>({sackId:"",sackIds:"",sackReference:reference,locationId,supplierId:"",search:"",status:"remaining",
 category:"",brand:"",size:"",color:""});
const selectClass="h-10 w-full rounded-md border border-input bg-background px-2 text-sm";
const statusLabel={receiving:"Receiving — not offloaded",available:"Available — offloaded",in_transit:"In transit",sold:"Sold",discarded:"Discarded"};
const pieces=(n:number)=>n.toLocaleString();
const usd=(s:string)=>"USD "+s;

export function RetailSackLocationInventory({companyId,locations,initialLocation="",initialReference="",onBack}:{
 companyId:number;locations:Location[];initialLocation?:string;initialReference?:string;onBack:()=>void;
}){
 const {selectedCompany,isCheckingCompanySession}=useCompany();
 const active=selectedCompany?.id===companyId&&!isCheckingCompanySession;
 const unrestricted=active&&selectedCompany.companyType==="retail"&&selectedCompany.assignedLocationId==null&&["Admin","Developer","Owner"].includes(selectedCompany.role??"");
 const intakeAccess=useCan("retail.stock_imports","view",{featureKey:"act_import_data",legacyAllowed:unrestricted});
 const costAccess=useCan("retail.stock_items","view",{featureKey:"fld_cost_price",legacyAllowed:unrestricted});
 const excelAccess=useCan("retail.stock_items","export",{featureKey:"exp_excel",legacyAllowed:unrestricted});
 const [sackLabels,setSackLabels]=useState<Record<string,string>>({});
 const [draft,setDraft]=useState(()=>defaults(initialLocation,initialReference));
 const [filters,setFilters]=useState(()=>defaults(initialLocation,initialReference));
 const [offset,setOffset]=useState(0);
 const [optionSearch,setOptionSearch]=useState("");
 const [optionOffset,setOptionOffset]=useState(0);
 const [selectedSacks,setSelectedSacks]=useState<number[]>([]);
 const [offloadIds,setOffloadIds]=useState<number[]>([]);
 const set=(patch:Partial<Filters>)=>setDraft(previous=>({...previous,...patch}));
 const applied=new URLSearchParams({companyId:String(companyId)});
 for(const [k,v] of Object.entries(filters))if(v.trim())applied.set(k,v.trim());
 const parameters=new URLSearchParams(applied);parameters.set("offset",String(offset));parameters.set("limit","50");
 const draftIds=draft.sackIds?draft.sackIds.split(","):draft.sackId?[draft.sackId]:[];
 const inventory=useQuery<Result>({
   queryKey:["retail-sack-location-inventory",companyId,parameters.toString()],
   queryFn:({signal})=>getJson(url+"?"+parameters.toString(),signal),enabled:active,retry:false,staleTime:0,
 });
 const options=useQuery<{rows:SackOption[];nextOffset:number|null}>({
   queryKey:["retail-sack-location-options",companyId,optionSearch,optionOffset],
   queryFn:({signal})=>getJson(url+"/options?"+new URLSearchParams({companyId:String(companyId),search:optionSearch,offset:String(optionOffset),limit:"50"}),signal),
   enabled:active,retry:false,
 });
 const suppliers=useQuery<SupplierOption[]>({
   queryKey:["retail-supplier-import-suppliers",companyId],queryFn:({signal})=>getJson("/api/suppliers",signal),enabled:active,
 });
 const locationName=(id:number)=>locations.find(l=>l.id===id)?.name??`Historical location #${id}`;
 const supplierName=(id:number)=>{const s=suppliers.data?.find(s=>s.id===id);return s?.legalName||s?.name||s?.code||`Supplier #${id}`;};
 const apply=()=>{setSelectedSacks([]);setOffset(0);setFilters({...draft,sackReference:draft.sackReference.trim(),search:draft.search.trim()});};
 const data=inventory.data;
 const summary=data?.summary;
 const pageReceivingIds=[...new Set((data?.rows??[]).filter(r=>r.status==="receiving"&&r.remainingQuantity>0).map(r=>r.sackId))];
 const toggleSack=(id:number)=>setSelectedSacks(p=>p.includes(id)?p.filter(n=>n!==id):p.length<50?[...p,id]:p);
 const changed=JSON.stringify(draft)!==JSON.stringify(filters);
 if(!active)return <div className="rounded border p-4">Verifying active company…</div>;
 return <section className="space-y-4" aria-label="Exact sack location inventory">
   <div className="flex flex-wrap items-center justify-between gap-2">
     <div><h2 className="text-lg font-semibold">Location Inventory — by sack</h2>
       <p className="text-sm text-muted-foreground">Exact tracked batch quantities and original cost. Ordinary supplier receipts without batch provenance are excluded.</p></div>
     <div className="flex flex-wrap gap-2"><SackReportExcelButton companyId={companyId} path={url+"/export?"+applied} subject="sack location inventory"
       allowed={intakeAccess.allowed&&costAccess.allowed&&excelAccess.allowed} disabled={!data?.total||inventory.isFetching||inventory.isError}/>
       <Button variant="outline" onClick={()=>void inventory.refetch()} disabled={inventory.isFetching}>Refresh</Button>
       <Button variant="outline" onClick={onBack}>All product inventory</Button></div>
   </div>
   <div className="rounded-lg border bg-card p-4 space-y-3">
     <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
       <label className="text-sm">Current location<select className={selectClass} value={draft.locationId} onChange={e=>set({locationId:e.target.value})}>
         <option value="">All locations</option>{locations.map(l=><option key={l.id} value={l.id}>{l.name}{l.active===false?" (inactive)":""}</option>)}</select></label>
       <label className="text-sm">Stock status<select className={selectClass} value={draft.status} onChange={e=>set({status:e.target.value as Status})}>
         <option value="remaining">Remaining stock</option><option value="receiving">Receiving only</option><option value="available">Available only</option>
         <option value="in_transit">In transit</option><option value="all">All statuses / history</option><option value="sold">Sold history</option><option value="discarded">Discarded history</option></select></label>
       <label className="text-sm">Supplier<select className={selectClass} value={draft.supplierId} onChange={e=>set({supplierId:e.target.value})}>
         <option value="">All suppliers</option>{suppliers.data?.map(s=><option key={s.id} value={s.id}>{supplierName(s.id)}</option>)}</select></label>
       <label className="text-sm">Exact sack reference<Input maxLength={191} value={draft.sackReference} placeholder="Original reference or SACK-ID"
         onChange={e=>set({sackReference:e.target.value,sackId:"",sackIds:""})}/></label>
       <label className="text-sm sm:col-span-2">Find item, SKU or barcode<Input value={draft.search} maxLength={240} onChange={e=>set({search:e.target.value})}/></label>
       {(["category","brand","size","color"] as const).map(field=>{
         const values=[...new Set([...(data?.facets[field]??[]),draft[field]].filter(Boolean))];
         return <label className="text-sm capitalize" key={field}>{field}<select className={selectClass} value={draft[field]} onChange={e=>set({[field]:e.target.value})}>
           <option value="">All {field==="category"?"categories":field+"s"}</option>{values.map(v=><option key={v} value={v}>{v}</option>)}</select></label>;
       })}
     </div>
     <div className="space-y-2 border-t pt-3">
       <p className="text-sm font-medium">Filter by submitted sacks</p>
       <div className="flex flex-wrap items-center gap-2">
         <Input className="max-w-xs" value={optionSearch} maxLength={191} placeholder="Search sack references"
           onChange={e=>{setOptionSearch(e.target.value);setOptionOffset(0);}}/>
         <select className={selectClass+" max-w-md"} value="" aria-label="Add a sack to the filter" disabled={draftIds.length>=200} onChange={e=>{
           const id=e.target.value;
           if(!id||draftIds.includes(id))return;
           const choice=options.data?.rows.find(s=>String(s.id)===id);
           if(choice)setSackLabels(previous=>({...previous,[id]:choice.reference}));
           set({sackId:"",sackIds:[...draftIds,id].join(","),sackReference:""});
         }}><option value="">Add a sack…</option>
           {options.data?.rows.map(s=><option value={s.id} key={s.id} disabled={draftIds.includes(String(s.id))}>{s.reference} · {s.code}</option>)}
         </select>
         <Button size="sm" variant="outline" disabled={!optionOffset} onClick={()=>setOptionOffset(Math.max(0,optionOffset-50))}>Previous sacks</Button>
         <Button size="sm" variant="outline" disabled={options.data?.nextOffset==null} onClick={()=>setOptionOffset(options.data?.nextOffset??0)}>Next sacks</Button>
       </div>
       {!!draftIds.length&&<div className="flex flex-wrap items-center gap-2" aria-label="Sacks in filter">
         {draftIds.map(id=>{const label=sackLabels[id]??options.data?.rows.find(s=>String(s.id)===id)?.reference??"Sack #"+id;
           return <Button key={id} size="sm" variant="outline" aria-label={"Remove "+label+" from filter"}
             onClick={()=>set({sackId:"",sackIds:draftIds.filter(value=>value!==id).join(",")})}>{label} ×</Button>;
         })}
         <Button size="sm" variant="ghost" onClick={()=>set({sackId:"",sackIds:""})}>Clear sack filter</Button>
       </div>}
       {options.isError&&<p role="alert" className="text-sm text-destructive">Sack options unavailable. Enter the exact reference instead.</p>}
     </div>
     <div className="flex gap-2"><Button onClick={apply}>Apply filters</Button><Button variant="outline" onClick={()=>{const f=defaults();setDraft(f);setFilters(f);setOffset(0);setSelectedSacks([]);}}>Clear filters</Button>
       {changed&&<span className="self-center text-xs text-muted-foreground">Unapplied filter changes</span>}</div>
   </div>
   {inventory.isError?<div role="alert" className="rounded border p-4 text-sm text-destructive">{inventory.error.message}</div>:inventory.isLoading?<p>Loading exact sack inventory…</p>:data&&summary&&<>
     <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
       {[
         ["Remaining pieces",pieces(summary.remainingQuantity)],["Remaining cost",usd(summary.remainingValue)],
         ["Receiving pieces",pieces(summary.receivingQuantity)],["Available pieces",pieces(summary.availableQuantity)],["In transit",pieces(summary.inTransitQuantity??0)],
       ].map(([label,value])=><div className="rounded-lg border bg-card p-3" key={label}><p className="text-xs text-muted-foreground">{label}</p>
         <strong className="block text-xl tabular-nums break-words">{value}</strong></div>)}
     </div>
     <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
       <span>Receiving cost: {usd(summary.receivingValue)}</span><span>Available cost: {usd(summary.availableValue)}</span>
       {["sold","discarded","all"].includes(filters.status)&&<><span>Sold: {pieces(summary.soldQuantity)} · {usd(summary.soldValue)} original cost</span>
         <span>Discarded: {pieces(summary.discardedQuantity)} · {usd(summary.discardedValue)} original cost</span></>}
     </div>
     <p className="text-xs text-muted-foreground">Totals include every matching row, not just the current page. History does not count as remaining stock.</p>
     <div className="flex flex-wrap gap-2 items-center">
       <Button variant="outline" size="sm" disabled={!pageReceivingIds.length||inventory.isFetching} onClick={()=>setSelectedSacks(p=>[...new Set([...p,...pageReceivingIds])].slice(0,50))}>Select receiving sacks on page</Button>
       <Button variant="outline" size="sm" disabled={!selectedSacks.length} onClick={()=>setSelectedSacks([])}>Clear selection</Button>
       <Button disabled={!selectedSacks.length||inventory.isFetching} onClick={()=>setOffloadIds([...selectedSacks])}>Offload {selectedSacks.length} selected sacks</Button>
       <span className="text-xs text-muted-foreground">Select up to 50 sacks; review all remaining pieces before transfer.</span>
     </div>
     <div className="overflow-x-auto rounded-lg border bg-card"><table className="w-full text-left text-sm">
       <thead className="bg-muted/40"><tr><th className="p-2">Select</th><th className="p-2">Sack / origin</th><th>Item / barcode</th><th>Current or last location</th><th>Status</th>
         <th className="text-right">Pieces</th><th className="text-right">Remaining</th><th className="text-right">Unit cost</th><th className="p-2 text-right">Remaining cost</th></tr></thead>
       <tbody>{data.rows.map(r=><tr key={r.key} className="border-t">
         <td className="p-2">{r.status==="receiving"&&r.remainingQuantity>0&&<input type="checkbox" aria-label={"Select sack "+r.sackReference} checked={selectedSacks.includes(r.sackId)} disabled={!selectedSacks.includes(r.sackId)&&selectedSacks.length>=50} onChange={()=>toggleSack(r.sackId)}/>}</td>
         <td className="p-2"><Button variant="ghost" className="h-auto p-0 underline underline-offset-2" onClick={()=>{const f={...filters,sackId:String(r.sackId),sackIds:"",sackReference:"",status:"all" as const};setDraft(f);setFilters(f);setOffset(0);setSelectedSacks([]);}}>{r.sackReference}</Button>
           <span className="block text-xs text-muted-foreground">{r.sackCode} · {r.receivedDate}</span><span className="block text-xs">{supplierName(r.supplierId)} · From {locationName(r.originalLocationId)}</span>
           <Button variant="ghost" size="sm" className="h-auto p-0 underline underline-offset-2" onClick={()=>setOffloadIds([r.sackId])}>{r.status==="receiving"?"Offload sack":"Movement history"}</Button></td>
         <td className="py-2">{r.name}<span className="block text-xs text-muted-foreground">{r.category} · {r.brand} · {r.size} / {r.color}</span>
           <span className="block text-xs">{r.barcode}{r.sku?" · "+r.sku:""}</span></td>
         <td>{locationName(r.locationId)}</td><td>{statusLabel[r.status]}</td><td className="text-right tabular-nums">{pieces(r.quantity)}</td>
         <td className="text-right tabular-nums">{pieces(r.remainingQuantity)}</td><td className="text-right tabular-nums">{r.averageCost}</td>
         <td className="p-2 text-right tabular-nums">{r.remainingValue}</td></tr>)}</tbody>
     </table>{!data.rows.length&&<p className="p-4 text-sm text-muted-foreground">No matching tracked sack stock. Try All statuses / history for exhausted sacks.</p>}</div>
     <div className="flex flex-wrap items-center gap-3 text-sm"><Button variant="outline" disabled={!offset||inventory.isFetching} onClick={()=>setOffset(Math.max(0,offset-50))}>Previous</Button>
       <span>{data.total?offset+1:0}–{Math.min(offset+data.rows.length,data.total)} of {data.total.toLocaleString()} rows</span>
       <Button variant="outline" disabled={data.nextOffset===null||inventory.isFetching} onClick={()=>setOffset(data.nextOffset??0)}>Next</Button></div>
   </>}
   {offloadIds.length>0&&<RetailSackOffloadDialog key={offloadIds.join(",")} companyId={companyId} sackIds={offloadIds} locations={locations} onClose={()=>setOffloadIds([])} onComplete={()=>setSelectedSacks([])}/>}
   <p className="text-xs text-muted-foreground">This view reports recorded batch provenance. Submission and subsequent stock-writer protections must be verified before enabling live sack movements.</p>
 </section>;
}
