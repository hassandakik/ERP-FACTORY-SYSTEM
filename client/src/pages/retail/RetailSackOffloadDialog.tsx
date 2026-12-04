import {useRef,useState} from "react";
import {useQuery,useMutation} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {confirmAction} from "@/components/ConfirmHost";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import { useSackReviewGuard } from "./useSackReviewGuard";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {invalidateCompanyApiFamily} from "@/lib/frontendDataArchitecture";
import {getJson,type Location} from "./retailInventoryTypes";

type Variant={variantId:number;rowNumber:number;barcode:string;name:string;category:string;color:string;size:string;quantity:number;value:string};
type Sack={sackId:number;sackReference:string;version:number;sourceLocationId:number;destinationLocationId:number|null;
 originalQuantity:number;originalValue:string;remainingQuantity:number;remainingValue:string;priorQuantity:number;priorValue:string;variants:Variant[]};
type Preview={sacks:Sack[];destinations:Array<{id:number;name:string}>;offloadAvailable:boolean};
type Choice={mode:"all"|"partial";quantities:Record<number,string>};
type Selection={sackId:number;expectedVersion:number;mode:"all"}|
 {sackId:number;expectedVersion:number;mode:"partial";lines:Array<{variantId:number;quantity:number}>};
type Payload={companyId:number;idempotencyKey:string;toLocationId:number;sacks:Selection[]};
type Event={operationId:number;sackId:number;sackReference:string;fromLocationId:number;toLocationId:number;
 movedQuantity:number;movedValue:string;bookedValue:string;remainingQuantity:number;voucherId:number|null;offloadDate:string};
type Result={operationId:number;toLocationId:number;movedQuantity:number;movedValue:string;sacks:Event[];replayed:boolean};
const initial=():Choice=>({mode:"all",quantities:{}});
const path="/api/retail/sack-offload";
const fieldClass="h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

function SackOffloadSelection({sack,choice,setChoice,disabled,locationName}:{
 sack:Sack;choice:Choice;setChoice:(value:Choice)=>void;disabled:boolean;locationName:(id:number)=>string;
}){
 const [search,setSearch]=useState("");
 const [page,setPage]=useState(0);
 const matches=sack.variants.filter(v=>[v.name,v.category,v.color,v.size,v.barcode].some(s=>s.toLowerCase().includes(search.trim().toLowerCase())));
 const lastPage=Math.max(0,Math.ceil(matches.length/50)-1),visiblePage=Math.min(page,lastPage);
 return <section className="space-y-2 rounded-lg border p-3">
  <div className="flex flex-wrap justify-between gap-2"><div>
   <h4 className="font-semibold">{sack.sackReference}</h4>
   <p className="text-sm text-muted-foreground">From {locationName(sack.sourceLocationId)} · {sack.remainingQuantity.toLocaleString()} receiving pieces · USD {sack.remainingValue}</p>
   <p className="text-xs text-muted-foreground">Already offloaded: {sack.priorQuantity.toLocaleString()} / {sack.originalQuantity.toLocaleString()}{sack.destinationLocationId?` · Main: ${locationName(sack.destinationLocationId)}`:""}</p>
  </div>
  {!!sack.remainingQuantity&&<div className="flex gap-2">
   <Button size="sm" variant={choice.mode==="all"?"default":"outline"} disabled={disabled} onClick={()=>setChoice({mode:"all",quantities:{}})}>Offload all</Button>
   <Button size="sm" variant={choice.mode==="partial"?"default":"outline"} disabled={disabled} onClick={()=>setChoice({mode:"partial",quantities:{}})}>Partial</Button>
  </div>}</div>
  {!sack.remainingQuantity?<p className="text-sm">Fully offloaded. Original sack history is preserved.</p>:<>
   {choice.mode==="all"?<p className="text-sm">All remaining receiving pieces in this sack will move, regardless of inventory filters.</p>:<>
    <div className="flex flex-wrap gap-2"><Input className="max-w-xs" placeholder="Find item or barcode" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
     <Button size="sm" variant="outline" disabled={disabled} onClick={()=>setChoice({mode:"partial",quantities:Object.fromEntries(sack.variants.map(v=>[v.variantId,String(v.quantity)]))})}>Fill all quantities</Button>
     <Button size="sm" variant="outline" disabled={disabled} onClick={()=>setChoice({mode:"partial",quantities:{}})}>Clear quantities</Button></div>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
     <thead><tr className="border-b"><th className="p-2">Item</th><th>Receiving</th><th>Original remaining cost</th><th>Move quantity</th></tr></thead>
     <tbody>{matches.slice(visiblePage*50,visiblePage*50+50).map(v=><tr className="border-b" key={v.variantId}>
      <td className="p-2">{v.name}<span className="block text-xs text-muted-foreground">{v.color} / {v.size} · {v.barcode}</span></td>
      <td>{v.quantity}</td><td>USD {v.value}</td>
      <td><Input aria-label={`Move quantity for ${v.name}`} className="w-24" inputMode="numeric" disabled={disabled}
       value={choice.quantities[v.variantId]??""} placeholder="0"
       onChange={e=>setChoice({...choice,quantities:{...choice.quantities,[v.variantId]:e.target.value}})}/></td>
     </tr>)}</tbody>
    </table></div>
    <div className="flex items-center gap-2 text-sm"><Button size="sm" variant="outline" disabled={!visiblePage} onClick={()=>setPage(visiblePage-1)}>Previous</Button>
     <span>Page {visiblePage+1} of {lastPage+1}</span><Button size="sm" variant="outline" disabled={visiblePage===lastPage} onClick={()=>setPage(visiblePage+1)}>Next</Button></div>
   </>}
  </>}
 </section>;
}

function OffloadHistory({companyId,sackId,locations,active}:{companyId:number;sackId:number;locations:Location[];active:boolean}){
 const [offset,setOffset]=useState(0);
 const history=useQuery<{rows:Event[];nextOffset:number|null}>({
  queryKey:["retail-sack-offload-history",companyId,sackId,offset],
  queryFn:({signal})=>getJson(`/api/retail/sack-intake/${sackId}/offloads?`+new URLSearchParams({companyId:String(companyId),offset:String(offset),limit:"30"}),signal),
  enabled:active,retry:false,
 });
 const name=(id:number)=>locations.find(l=>l.id===id)?.name??`Location #${id}`;
 return <section className="space-y-2 rounded-lg border p-3">
  <h4 className="font-semibold">Offload history</h4>
  {history.isError?<p role="alert" className="text-sm text-destructive">{history.error.message}</p>:history.isLoading?<p className="text-sm">Loading…</p>:<>
   <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b">
    <th>Date / event</th><th>Destination</th><th>Pieces</th><th>Exact value</th><th>Journal</th></tr></thead>
    <tbody>{history.data?.rows.map(row=><tr className="border-b" key={row.operationId}>
      <td className="py-2">{row.offloadDate} · #{row.operationId}</td><td>{name(row.fromLocationId)} → {name(row.toLocationId)}</td>
      <td>{row.movedQuantity}</td><td>USD {row.movedValue}</td><td>{row.voucherId?`#${row.voucherId} · USD ${row.bookedValue}`:"No separate journal"}</td>
    </tr>)}</tbody></table></div>
   {!history.data?.rows.length&&<p className="text-sm text-muted-foreground">No offload movements recorded.</p>}
   <div className="flex gap-2"><Button size="sm" variant="outline" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-30))}>Previous</Button>
    <Button size="sm" variant="outline" disabled={history.data?.nextOffset==null} onClick={()=>setOffset(history.data?.nextOffset??0)}>Next</Button></div>
  </>}
 </section>;
}

export function RetailSackOffloadDialog({companyId,sackIds,locations,onClose,onComplete}:{
 companyId:number;sackIds:number[];locations:Location[];onClose:()=>void;onComplete?:()=>void;
}){
 const {intake:active,offload:canOffload}=useSackOperatorAccess(companyId);
 const [destination,setDestination]=useState("");
 const [choices,setChoices]=useState<Record<number,Choice>>({});
 const [error,setError]=useState("");
 const [result,setResult]=useState<Result|null>(null);
 const [retryPayload,setRetryPayload]=useState<Payload|null>(null);
 const inFlight=useRef(false);
 const ids=[...new Set(sackIds)].sort((a,b)=>a-b);
 const idList=ids.join(",");
 const preview=useQuery<Preview>({
   queryKey:["retail-sack-offload-preview",companyId,idList],
   queryFn:({signal})=>getJson(path+"/preview?"+new URLSearchParams({companyId:String(companyId),sackIds:idList}),signal),
   enabled:canOffload&&ids.length>0&&ids.length<=50,retry:false,refetchOnWindowFocus:false,refetchOnReconnect:false,
 });
 const save=useMutation<Result,Error,Payload>({
  mutationFn:async(payload)=>{
   if(!canOffload||payload.companyId!==companyId)throw Error("Company changed; reopen sack offload");
   return (await apiRequest("POST",path,payload)).json();
  },
  onSuccess:async(data)=>{
   setResult(data);setRetryPayload(null);setError("");
   await Promise.all([
    queryClient.invalidateQueries({queryKey:["retail-sack-offload-history",companyId]}),
    queryClient.invalidateQueries({queryKey:["retail-sack-offload-preview",companyId]}),
    queryClient.invalidateQueries({queryKey:["retail-sack-intakes",companyId]}),
    queryClient.invalidateQueries({queryKey:["retail-sack-intake-detail",companyId]}),
    queryClient.invalidateQueries({queryKey:["retail-sack-location-inventory",companyId]}),
    queryClient.invalidateQueries({queryKey:["retail-sack-location-options",companyId]}),
    queryClient.invalidateQueries({queryKey:["retail-products"]}),
    queryClient.invalidateQueries({queryKey:["retail-catalog-navigation"]}),
    queryClient.invalidateQueries({queryKey:["retail-catalog-facets"]}),
    queryClient.invalidateQueries({queryKey:["retail-pos-items"]}),
    invalidateCompanyApiFamily(queryClient,"/api/daybook",companyId),
    invalidateCompanyApiFamily(queryClient,"/api/vouchers",companyId),
   ]);
  },
  onError:e=>setError(e.message),
  onSettled:()=>{inFlight.current=false;},
 });
 const data=canOffload?preview.data:undefined;
 const selectedDestination=destination||((data?.destinations.length===1)?String(data.destinations[0].id):"");
 const locationName=(id:number)=>locations.find(l=>l.id===id)?.name??data?.destinations.find(l=>l.id===id)?.name??`Location #${id}`;
 let total=0,valid=Boolean(data?.sacks.length);
 const selections:Selection[]=[];
 for(const sack of data?.sacks??[]){
  const choice=choices[sack.sackId]??initial();
  if(!sack.remainingQuantity){valid=false;continue;}
  if(choice.mode==="all"){total+=sack.remainingQuantity;selections.push({sackId:sack.sackId,expectedVersion:sack.version,mode:"all"});continue;}
  const lines=[];
  for(const variant of sack.variants){
   const raw=choice.quantities[variant.variantId]??"";
   if(!raw)continue;
   if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)>variant.quantity){valid=false;continue;}
   if(Number(raw)>0){lines.push({variantId:variant.variantId,quantity:Number(raw)});total+=Number(raw);}
  }
  if(!lines.length)valid=false;
  selections.push({sackId:sack.sackId,expectedVersion:sack.version,mode:"partial",lines});
 }
 const busy=save.isPending||!canOffload||preview.isFetching;
 const reviewIsCurrent=useSackReviewGuard(companyId,canOffload&&!busy&&!preview.isError,data);
 const editable=!busy&&!retryPayload&&!result;
 function perform(payload:Payload){
  if(inFlight.current||!canOffload)return;
  inFlight.current=true;setError("");setRetryPayload(payload);save.mutate(payload);
 }
 const close=()=>{if(save.isPending||inFlight.current)return;if(result)onComplete?.();onClose();};
 return <Dialog open onOpenChange={open=>{if(!open)close();}}>
  <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
   <DialogHeader><DialogTitle>{!canOffload?"Sack movement history":ids.length===1?"Offload sack":"Bulk sack offload"}</DialogTitle>
    <DialogDescription>{canOffload?"Review counted pieces before moving them to the main location.":"Review recorded movements for this sack."}</DialogDescription>
   </DialogHeader>
   {!active?<p role="alert">Verifying active company…</p>:<>
   {canOffload&&(preview.isError?<p role="alert" className="text-sm text-destructive">{preview.error.message}</p>:preview.isLoading?<p>Loading receiving pieces…</p>:data&&<>
    <label className="text-sm">Main destination
     <select className={fieldClass} disabled={!editable} value={selectedDestination} onChange={e=>setDestination(e.target.value)}>
      <option value="">Select destination</option>{data.destinations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
     </select>
    </label>
    {!data.destinations.length&&<p role="alert" className="text-sm text-destructive">No common active destination. Select sacks with compatible receiving locations and main destinations.</p>}
    {data.sacks.map(sack=><SackOffloadSelection key={sack.sackId} sack={sack} choice={choices[sack.sackId]??initial()}
     disabled={!editable} setChoice={value=>setChoices(p=>({...p,[sack.sackId]:value}))} locationName={locationName}/>)}
    {!result&&<p className="text-sm font-medium">{total.toLocaleString()} pieces selected across {ids.length} sack{ids.length===1?"":"s"}</p>}
    {!data.offloadAvailable&&<p className="text-sm text-muted-foreground">Offloading is disabled pending full stock-writer and accounting verification.</p>}
    {!result&&!retryPayload&&<Button disabled={!editable||!valid||!total||!Number.isSafeInteger(total)||!data.offloadAvailable||
      !data.destinations.some(l=>String(l.id)===selectedDestination)} onClick={async()=>{
        const payload:Payload={companyId,idempotencyKey:crypto.randomUUID(),toLocationId:Number(selectedDestination),sacks:selections};
        if(await confirmAction({title:"Offload selected sack stock?",description:`Move ${total} pieces to ${locationName(payload.toLocationId)}. All selected sacks must succeed in the same transaction. Supplier balances will not change.`,
          confirmText:"Offload stock",tone:"warning"})&&reviewIsCurrent())perform(payload);
      }}>Offload {total.toLocaleString()} pieces</Button>}
    {retryPayload&&!result&&!save.isPending&&<div className="space-y-2 rounded border p-3">
     <p className="text-sm">The previous request did not return a confirmed result. Retry the identical request to avoid duplicate movement, or reload the saved stock before making a new selection.</p>
     <div className="flex gap-2"><Button disabled={busy||!data.offloadAvailable} onClick={()=>perform(retryPayload)}>Retry same request</Button>
      <Button variant="outline" disabled={busy} onClick={async()=>{const refreshed=await preview.refetch();if(refreshed.isSuccess){setChoices({});setRetryPayload(null);setError("");}else setError("Could not reload current stock. Retry the original request or refresh again.");}}>Reload and review stock</Button></div>
    </div>}
   </>)}
   {save.isPending&&<p role="status">Offloading selected sacks…</p>}
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
   {result&&<section className="space-y-2 rounded-lg border p-3" role="status">
     <h4 className="font-semibold">{result.replayed?"Offload already recorded":"Offload recorded"} · #{result.operationId}</h4>
     <p>{result.movedQuantity.toLocaleString()} pieces · USD {result.movedValue} original cost · {locationName(result.toLocationId)}</p>
     {result.sacks.map(s=><p className="text-sm" key={s.operationId}>{s.sackReference}: {s.movedQuantity} moved, {s.remainingQuantity} receiving remaining · {s.voucherId?`Voucher #${s.voucherId}`:"No separate journal"}</p>)}
     <Button onClick={close}>Done</Button>
   </section>}
   {ids.length===1&&<OffloadHistory companyId={companyId} sackId={ids[0]} locations={locations} active={active}/>}
   </>}
  </DialogContent>
 </Dialog>;
}
