import {useState} from "react";
import {useMutation} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from "@/components/ui/dialog";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {useToast} from "@/hooks/use-toast";
import type {OffloadDetailData} from "./OffloadDetailChargeRow";
export function ClosedOffloadCostCorrection({offload}:{offload:OffloadDetailData}){
 const [snapshot,setSnapshot]=useState<OffloadDetailData["managementCostCorrection"]>();
 const data=snapshot??offload.managementCostCorrection;
 const [open,setOpen]=useState(false),[voucher,setVoucher]=useState(""),[amount,setAmount]=useState(""),[reason,setReason]=useState(""),[qtys,setQtys]=useState<Record<string,string>>({}),[reviewed,setReviewed]=useState(false);
 const {toast}=useToast();
 const selected=data?.charges.find(c=>String(c.id)===voucher);
 const stock=data?.stock.filter(r=>r.locationId!=null)??[];
 const m=useMutation({mutationFn:async()=>{
  if(!selected)throw Error("Select the original charge voucher.");
  const r=await apiRequest("POST","/api/offloads/"+offload.id+"/toggle-optional",{managementCostCorrection:{voucherId:selected.id,newAmount:amount,expectedRevision:selected.revision,reason,allocations:stock.map(r=>({stockItemId:r.stockItemId,locationId:r.locationId!,quantity:qtys[r.stockItemId+":"+r.locationId]??"0"}))}});return r.json();
 },onSuccess:r=>{setOpen(false);void queryClient.invalidateQueries();toast({title:r.changed?"Landed cost correction posted":"No cost change",description:r.changed?`Stock: USD ${r.stockDelta}; sold cost: USD ${r.soldDelta}`:"No voucher created."});},onError:(e:Error)=>toast({title:"Cost correction failed",description:e.message,variant:"destructive"})});
 if(!offload.managementCostCorrection?.charges.length&&!open)return null;
 if(!data)return null;
 return <><Button variant="outline" onClick={()=>{setSnapshot(offload.managementCostCorrection);setVoucher("");setReason("");setQtys({});setReviewed(false);setOpen(true);}}>Correct locked landed cost</Button>
 <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>Correct landed cost — {offload.containerNumber}</DialogTitle><DialogDescription>Original offload and accounting entries remain unchanged. Enter the corrected charge and verify the units from this container that remain in each location. The balance is treated as sold cost; never enter an estimated allocation.</DialogDescription></DialogHeader>
 <label className="text-sm">Original charge voucher<select className="block w-full border rounded-md p-2 bg-background" value={voucher} onChange={e=>{setVoucher(e.target.value);setAmount(data.charges.find(c=>String(c.id)===e.target.value)?.amount??"");setReviewed(false);}}><option value="">Select voucher</option>{data.charges.map(c=><option key={c.id} value={c.id}>{c.number} — USD {c.amount}</option>)}</select></label>
 <label className="text-sm">Correct charge (USD)<Input inputMode="decimal" value={amount} onChange={e=>{setAmount(e.target.value);setReviewed(false);}}/></label>
 <div className="max-h-[35vh] overflow-y-auto space-y-2">{stock.map(r=>{const key=r.stockItemId+":"+r.locationId;return <div key={key} className="grid grid-cols-2 gap-2 items-center text-sm"><div>{r.code} {r.name}<p className="text-muted-foreground">{r.locationName} · Received {r.received} · Stock {r.available}</p></div><label>Verified remaining units<Input inputMode="decimal" placeholder="0" value={qtys[key]??""} onChange={e=>{setQtys(prev=>({...prev,[key]:e.target.value}));setReviewed(false);}}/></label></div>})}</div>
 <label className="text-sm">Reason and allocation evidence<Textarea value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>I have verified the remaining quantities across all locations and the actual charge difference. Unallocated units have been sold or consumed.</label>
 <DialogFooter><Button variant="outline" onClick={()=>setOpen(false)}>Cancel</Button><Button disabled={!selected||!reviewed||!reason.trim()||!amount||m.isPending} onClick={()=>{if(window.confirm("Post this landed cost correction in the current period?"))m.mutate();}}>Post correction</Button></DialogFooter></DialogContent></Dialog></>;
}
