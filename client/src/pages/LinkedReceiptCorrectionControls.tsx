import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";

type Action = "suspend" | "restore" | "correct-date";
const titles: Record<Action,string> = {suspend:"Suspend",restore:"Restore", "correct-date":"Edit Offload Date"};

export function LinkedReceiptCorrectionControls({offload}:{offload:OffloadDetailData}) {
  const [action,setAction]=useState<Action | null>(null);
  const [date,setDate]=useState("");
  const [reason,setReason]=useState("");
  const {toast}=useToast();
  const version=offload.linkedReceiptLifecycleVersion;
  const originalDay=String(offload.offloadedAt).slice(0,10);
  const onPick=(intent:Action)=>{
    // Inventory adjustments require a deliberate confirmation.
    if(intent!=="correct-date"&&!offload.linkedReceiptPeriodic){
      mutation.mutate({intent,reason:intent==="suspend"?"Suspended from offload page":"Restored from offload page"});
      return;
    }
    setDate(intent==="correct-date"?originalDay:"");
    setReason("");
    setAction(intent);
  };
  const mutation=useMutation({
    mutationFn:async({intent,reason}:{intent:Action;reason:string})=>{
      const response=await apiRequest("POST",`/api/offloads/${offload.id}/toggle-optional`,{
        linkedReceipt:{action:intent,expectedVersion:version,expectedPostingDate:originalDay,
          ...(intent==="correct-date"?{postingDate:date}:{}),reason},
      });
      return response.json();
    },
    onSuccess:async(data)=>{
      setAction(null);
      await queryClient.invalidateQueries({predicate:({queryKey})=>
        /^\/api\/(offloads|containers|daybook|tracking|stats|inventory|stock)(\/|$)/.test(String(queryKey[0]))});
      toast({title:data.optional?"Linked offload suspended":"Linked offload updated"});
    },
    onError:(error:Error)=>toast({title:"Linked offload not changed",description:error.message,variant:"destructive"}),
  });
  const canHold=!!offload.linkedReceiptHoldAvailable && typeof version==="number";
  // A legacy stock-compensated suspension (version 2, not a hold) still restores through its verified path.
  const canRestore=!!offload.optional && (offload.linkedReceiptHold ? canHold
    : !!offload.linkedReceiptCorrectionAvailable && version===2);
  const canEditDate=!offload.optional && !!offload.linkedReceiptCorrectionAvailable && version===1;
  const canCompleteStockHold=canHold && !!offload.optional && !!offload.linkedReceiptHold &&
    !!offload.linkedReceiptPeriodic && !offload.linkedReceiptStockSuspended;
  if(!canRestore && !canCompleteStockHold && !(canHold && !offload.optional) && !canEditDate) return null;
  return <>
    {offload.optional ? <>
      {canRestore && <Button variant="outline" disabled={mutation.isPending} onClick={()=>onPick("restore")}>Restore</Button>}
      {canCompleteStockHold && <Button variant="outline" disabled={mutation.isPending} onClick={()=>onPick("suspend")}>Complete stock suspension</Button>}
    </> : <>
      {canHold && <Button variant="outline" disabled={mutation.isPending} onClick={()=>onPick("suspend")}>Suspend</Button>}
      {canEditDate && <Button variant="outline" onClick={()=>onPick("correct-date")}>Edit Offload Date</Button>}
    </>}
    <Dialog open={action!==null} onOpenChange={open=>{if(!open&&!mutation.isPending)setAction(null);}}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{action?titles[action]:"Offload correction"}</DialogTitle>
          <DialogDescription>
            {action==="suspend" ? (offload.linkedReceiptPeriodic
              ? "Remove the verified bales and their carrying cost from Stock in Hand and return the container to Tracking. This may leave negative stock. Linked offload charges become optional."
              : "Put this container on hold and return it to Tracking. Its local charges become optional; stock is not changed.")
              : action==="restore" ? (offload.linkedReceiptHold && !offload.linkedReceiptStockSuspended
                ? "Return this container to Offloaded on its original offload date and post its local charges again. Stock is not changed."
                : "Restore the verified stock and journals as of today.")
              : "Move the effective offload and related journal postings to the selected date."}
          </DialogDescription>
        </DialogHeader>
        {action==="correct-date" && <div>
          <Label htmlFor="linked-offload-date">New offload date</Label>
          <Input id="linked-offload-date" type="date" value={date} onChange={event=>setDate(event.target.value)} />
        </div>}
        <div><Label htmlFor="linked-offload-reason">Reason</Label><Input id="linked-offload-reason" value={reason}
          maxLength={1000} onChange={event=>setReason(event.target.value)} /></div>
        <DialogFooter>
          <Button variant="outline" disabled={mutation.isPending} onClick={()=>setAction(null)}>Cancel</Button>
          <Button disabled={!action||reason.trim().length<3||mutation.isPending||
            (action==="correct-date"&&(!date||date===originalDay))}
            onClick={()=>{if(action)mutation.mutate({intent:action,reason:reason.trim()});}}>Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
