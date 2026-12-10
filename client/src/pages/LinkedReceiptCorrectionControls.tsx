import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { OffloadDetailData } from "./offload-detail/OffloadDetailChargeRow";

type Action = "suspend" | "restore" | "correct-date";

export function LinkedReceiptCorrectionControls({offload}:{offload:OffloadDetailData}) {
  const [dateOpen,setDateOpen]=useState(false);
  const submitting=useRef(false);
  const [date,setDate]=useState("");
  const [reason,setReason]=useState("");
  const {toast}=useToast();
  const version=offload.linkedReceiptLifecycleVersion;
  const originalDay=String(offload.offloadedAt).slice(0,10);
  const mutation=useMutation({
    mutationFn:async({intent,reason}:{intent:Action;reason:string})=>{
      const response=await apiRequest("POST",`/api/offloads/${offload.id}/toggle-optional`,{
        linkedReceipt:{action:intent,expectedVersion:version,expectedPostingDate:originalDay,
          ...(intent==="correct-date"?{postingDate:date}:{}),reason},
      });
      return response.json();
    },
    onSuccess:async(data)=>{
      setDateOpen(false);
      await queryClient.invalidateQueries({predicate:({queryKey})=>
        /^\/api\/(offloads|containers|daybook|tracking|stats|inventory|stock)(\/|$)/.test(String(queryKey[0]))});
      toast({title:data.optional?"Linked offload suspended":"Linked offload updated"});
    },
    onError:(error:Error)=>toast({title:"Linked offload not changed",description:error.message,variant:"destructive"}),
    onSettled:()=>{submitting.current=false;},
  });
  const submit=(intent:Action, auditReason:string)=>{
    if(submitting.current) return;
    submitting.current=true;
    mutation.mutate({intent,reason:auditReason});
  };
  const openDate=()=>{
    setDate(originalDay);
    setReason("");
    setDateOpen(true);
  };
  const canHold=!!offload.linkedReceiptHoldAvailable && typeof version==="number";
  // A legacy stock-compensated suspension (version 2, not a hold) still restores through its verified path.
  const canRestore=!!offload.optional && (offload.linkedReceiptHold ? canHold
    : !!offload.linkedReceiptCorrectionAvailable && version===2);
  const canEditDate=!offload.optional && (
    offload.linkedReceiptPeriodic ? canHold && (version===1 || !!offload.linkedReceiptHold)
      : !!offload.linkedReceiptCorrectionAvailable && version===1
  );
  const canCompleteStockHold=canHold && !!offload.optional && !!offload.linkedReceiptHold &&
    !!offload.linkedReceiptPeriodic && !offload.linkedReceiptStockSuspended;
  if(!canRestore && !canCompleteStockHold && !(canHold && !offload.optional) && !canEditDate) return null;
  return <>
    {offload.optional ? <>
      {canRestore && <Button variant="outline" disabled={mutation.isPending} onClick={()=>submit("restore","Restored from offload page")}>Restore</Button>}
      {canCompleteStockHold && <Button variant="outline" disabled={mutation.isPending} onClick={()=>submit("suspend","Completed stock suspension from offload page")}>Complete stock suspension</Button>}
    </> : <>
      {canHold && <Button variant="outline" disabled={mutation.isPending} onClick={()=>submit("suspend","Suspended from offload page")}>Suspend</Button>}
      {canEditDate && <Button variant="outline" disabled={mutation.isPending} onClick={openDate}>Edit Offload Date</Button>}
    </>}
    <Dialog open={dateOpen} onOpenChange={open=>{if(!open&&!mutation.isPending)setDateOpen(false);}}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Offload Date</DialogTitle>
          <DialogDescription>{offload.linkedReceiptPeriodic
            ? "Move the offload and its charge vouchers in Daybook. Stock and sales will not be changed."
            : "Move the effective offload and related journal postings to the selected date."}</DialogDescription>
        </DialogHeader>
        <div>
          <Label htmlFor="linked-offload-date">New offload date</Label>
          <Input id="linked-offload-date" type="date" value={date} onChange={event=>setDate(event.target.value)} />
        </div>
        <div><Label htmlFor="linked-offload-reason">Reason</Label><Input id="linked-offload-reason" value={reason}
          maxLength={1000} onChange={event=>setReason(event.target.value)} /></div>
        <DialogFooter>
          <Button variant="outline" disabled={mutation.isPending} onClick={()=>setDateOpen(false)}>Cancel</Button>
          <Button disabled={reason.trim().length<3||mutation.isPending||!date||date===originalDay}
            onClick={()=>submit("correct-date",reason.trim())}>Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
