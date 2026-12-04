import {useSackReviewGuard} from "./useSackReviewGuard";
import {useState} from "react";
import {useMutation,useQuery} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {confirmAction,promptText} from "@/components/ConfirmHost";
import {useCompany} from "@/contexts/CompanyContext";
import {getJson} from "./retailInventoryTypes";
import {apiRequest,queryClient} from "@/lib/queryClient";
type Review={identity:{dispatchId:number;revision:number};totalBales:number;factoryReceivable:string;retailPayable:string;factoryDate:string;factoryStatus:string;
  records:{baleId:number;receiptId:number|null;status:string|null;voucherId:number|null}[];blockers:string[];reviewFingerprint:string};
export function RetailSackTripCorrection({companyId,sackId,disabled}:{companyId:number;sackId:number;disabled:boolean}){
  const [open,setOpen]=useState(false),[key]=useState(()=>crypto.randomUUID());
  const {selectedCompany}=useCompany();
  const active=companyId===selectedCompany?.id&&["Owner","Developer"].includes(selectedCompany.role??"");
  const path=`/api/retail/sack-intake/${sackId}/factory-correction`;
  const q=useQuery<Review>({queryKey:["retail-sack-trip-correction",companyId,sackId],queryFn:()=>getJson(path),enabled:active&&open&&!disabled,staleTime:0,retry:false});
  const reviewIsCurrent=useSackReviewGuard(companyId,active&&open&&!disabled&&!q.isFetching&&!q.isError,q.data?.reviewFingerprint);
  const apply=useMutation({
    mutationFn:async({reviewFingerprint,reason}:{reviewFingerprint:string;reason:string})=>{
      if(!active)throw Error("Reopen this sack in its Retail company");
      return (await apiRequest("POST",path,{requestKey:key,reviewFingerprint,reason,confirmAllReceipts:true,confirmFactoryReversal:true})).json();
    },
    onError:()=>{void q.refetch();},
    onSuccess:async()=>{
      setOpen(false);
      await Promise.all(["retail-sack-intakes","retail-sack-intake-detail","retail-sack-reservations","retail-sack-factory-reconciliation","retail-inventory-reconciliation",
        "retail-sack-location-inventory","retail-products","retail-pos-items","/api/suppliers","/api/customers","/api/daybook","/api/vouchers"].map(k=>queryClient.invalidateQueries({queryKey:[k]})));
    },
  });
  if(!active)return null;
  const review=q.data;
  return <div className="space-y-2"><Button variant="outline" size="sm" disabled={disabled||apply.isPending} onClick={()=>setOpen(v=>!v)}>{open?"Hide reversal review":"Review Factory trip reversal"}</Button>
    {open&&<div className="space-y-2 rounded-md border p-3 text-sm">{q.isFetching?<p>Checking receipts, payments and stock…</p>:q.isError?<p role="alert">{q.error.message}</p>:review&&<>
      <p>Dispatch #{review.identity.dispatchId} · {review.totalBales} bales · Factory receivable USD {review.factoryReceivable} · Retail booked USD {review.retailPayable}</p>
      {review.factoryStatus==="CONSOLIDATED"&&<p>This truck is on a combined invoice. The Factory will issue a credit for this truck. The other trucks keep their balances.</p>}
      <ul>{review.records.map(r=><li key={r.baleId}>Bale #{r.baleId} · {r.status?.replaceAll("_"," ")??"reserved"}{r.receiptId?` · receipt #${r.receiptId}`:""}{r.voucherId?` · voucher #${r.voucherId}`:""}</li>)}</ul>
      {review.blockers.map(reason=><p key={reason} role="alert">{reason}</p>)}
      <Button variant="destructive" disabled={disabled||apply.isPending||review.blockers.length>0} onClick={async()=>{
        const reason=await promptText({title:"Reverse this whole dispatch",label:"Reason",minLength:10});
        if(reason&&reviewIsCurrent()&&await confirmAction({title:`Reverse Factory dispatch #${review.identity.dispatchId} and its Retail receipts?`,
          description:`Remove all on-hand sack pieces on this dispatch. Reverse USD ${review.retailPayable} of Retail payables and ${review.factoryStatus==="CONSOLIDATED"?"issue a Factory credit for":"reverse the Factory dispatch posting of"} USD ${review.factoryReceivable}.`,
          confirmText:"Reverse whole dispatch",tone:"destructive",requirePhrase:String(review.identity.dispatchId)})&&reviewIsCurrent())apply.mutate({reviewFingerprint:review.reviewFingerprint,reason});
      }}>Reverse whole dispatch</Button>
    </>}{apply.isError&&<p role="alert">{apply.error.message}</p>}</div>}
  </div>;
}
