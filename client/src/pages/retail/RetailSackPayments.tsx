import {useSackReviewGuard} from "./useSackReviewGuard";
import {useState,useMemo} from "react";
import {useMutation} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {confirmAction,promptText} from "@/components/ConfirmHost";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {localISODate} from "./retailSupplierImportSpreadsheet";

type Account={id:number;name:string;type:"bank"|"cash"};
type Payment={paymentId:number;amount:string;paymentDate:string;transferReference:string;reversed:boolean;
  factoryVoucherId:number;retailVoucherId:number;factoryReversalVoucherId:number|null;retailReversalVoucherId:number|null};
export type SackSettlement={paymentAvailable:boolean;paymentAccounts:{factory:Account[];retail:Account[]};
 settlement:{paid:string;factoryOutstanding:string;retailOutstanding:string;remainingByReceipt:Record<string,string>;
   unallocatedPartyActivity:boolean;payments:Payment[]}};
const accountKey=(a:Account)=>a.type+":"+a.id;
const cents=(input:string)=>{if(!/^\d{1,13}(?:\.\d{1,2})?$/.test(input))return null;
 const [whole,fraction=""]=input.split(".");return BigInt(whole)*100n+BigInt(fraction.padEnd(2,"0"));};
const format=(n:bigint)=>String(n/100n)+"."+String(n%100n).padStart(2,"0");
export function RetailSackPayments({data,companyId,sackId,disabled,canApproveInFactory,onChanged}:{data:SackSettlement;companyId:number;sackId:number;disabled:boolean;canApproveInFactory:boolean;onChanged:()=>Promise<unknown>}){
 const access=useSackOperatorAccess(companyId);
 const canPay=access.financialApproval&&canApproveInFactory&&data.paymentAvailable;
 const [amounts,setAmounts]=useState<Record<string,string>>({});
 const [retail,setRetail]=useState(""),[factory,setFactory]=useState("");
 const [date,setDate]=useState(localISODate),[reference,setReference]=useState(""),[evidence,setEvidence]=useState("");
 const [attempt,setAttempt]=useState(()=>crypto.randomUUID());
 const allocations=Object.entries(amounts).filter(([,value])=>value.trim()!==""&&cents(value)!==0n);
 const valid=allocations.length>0&&allocations.every(([id,v])=>cents(v)!==null&&cents(v)!<=(cents(data.settlement.remainingByReceipt[id]??"0")??0n));
 const total=format(allocations.reduce((n,[,v])=>n+(cents(v)??0n),0n));
 const changed=()=>setAttempt(crypto.randomUUID());
 const identity=useMemo(()=>({sackId,data,attempt}),[sackId,data,attempt]);
 const reviewIsCurrent=useSackReviewGuard(companyId,canPay&&!disabled,identity);
 const post=useMutation({
   mutationFn:async(action:{path:string;body:Record<string,unknown>})=>{
     if(!canPay)throw Error("Reopen this sack in its Retail company");
     return (await apiRequest("POST",`/api/retail/sack-intake/${sackId}/${action.path}`,action.body)).json();
   },
   onSuccess:async()=>{
     changed();setAmounts({});setReference("");setEvidence("");
     await Promise.all([onChanged(),...["retail-inventory-reconciliation","retail-sack-factory-reconciliation","/api/vouchers","/api/daybook","/api/suppliers","/api/customers"].map(k=>queryClient.invalidateQueries({queryKey:[k]}))]);
   },
 });
 const locked=disabled||post.isPending||!canPay;
 function picker(label:string,choices:Account[],value:string,select:(v:string)=>void){
   return <label className="text-sm">{label}<select className="w-full rounded-md border h-10 bg-background px-2" value={value} onChange={e=>{select(e.target.value);changed();}}>
     <option value="">Choose an account</option>{choices.map(a=><option key={accountKey(a)} value={accountKey(a)}>{a.name} ({a.type})</option>)}</select></label>;
 }
 if(!access.reconcile)return null;
 return <section className="space-y-3 rounded border p-3"><h4 className="font-medium">Payments on this dispatch</h4>
   <p className="text-sm">Paired payments USD {data.settlement.paid} · Factory balance USD {data.settlement.factoryOutstanding} · Retail balance USD {data.settlement.retailOutstanding}</p>
   {data.settlement.unallocatedPartyActivity&&<p role="alert" className="text-sm">The party ledger has unallocated activity. Review it before recording another payment.</p>}
   {data.settlement.payments.map(p=><div key={p.paymentId} className="rounded border p-2 text-sm">
     <p>{p.paymentDate} · {p.transferReference} · USD {p.amount}</p><p>Factory voucher #{p.factoryVoucherId} · Retail voucher #{p.retailVoucherId}</p>
     {p.reversed?<p>Reversed by Factory voucher #{p.factoryReversalVoucherId} and Retail voucher #{p.retailReversalVoucherId}.</p>:canPay&&
      <Button size="sm" variant="outline" disabled={locked} onClick={async()=>{
        const reversalDate=await promptText({title:"Reversal date",description:"Enter the accounting date (YYYY-MM-DD).",label:"Date (YYYY-MM-DD)"});
        if(!reversalDate||!reviewIsCurrent())return;
        const reason=await promptText({title:"Reason for reversing this payment",label:"Reason",minLength:10,description:"Explain the correction in at least 10 characters."});
        if(!reason||reason.trim().length<10||!reviewIsCurrent())return;
        if(await confirmAction({title:"Reverse both payment vouchers?",description:`Reverse USD ${p.amount} for ${p.transferReference} in both companies on ${reversalDate}.`,confirmText:"Reverse both vouchers",tone:"warning"})&&reviewIsCurrent())
          post.mutate({path:`factory-payment/${p.paymentId}/reverse`,body:{requestKey:attempt,reversalDate,reason,confirmRetailReversal:true,confirmFactoryReversal:true}});
      }}>Reverse payment</Button>}
   </div>)}
   {canPay&&!data.settlement.unallocatedPartyActivity&&Object.values(data.settlement.remainingByReceipt).some(v=>(cents(v)??0n)>0n)&&<details><summary className="cursor-pointer">Record a payment</summary>
     <fieldset disabled={locked} className="grid gap-2 mt-2 sm:grid-cols-2">
       {picker("Paid from Retail",data.paymentAccounts.retail,retail,setRetail)}{picker("Received by Factory",data.paymentAccounts.factory,factory,setFactory)}
       <label>Payment date<Input type="date" value={date} onChange={e=>{setDate(e.target.value);changed();}}/></label>
       <label>Transfer reference<Input value={reference} maxLength={160} onChange={e=>{setReference(e.target.value);changed();}}/></label>
       <label className="sm:col-span-2">Evidence of payment and receipt<Input value={evidence} maxLength={1000} onChange={e=>{setEvidence(e.target.value);changed();}}/></label>
       {Object.entries(data.settlement.remainingByReceipt).filter(([,v])=>(cents(v)??0n)>0n).map(([id,balance])=><label key={id}>Receipt #{id} · USD {balance} due<Input inputMode="decimal" placeholder="Amount to apply" value={amounts[id]??""} onChange={e=>{setAmounts(old=>({...old,[id]:e.target.value}));changed();}}/></label>)}
     </fieldset>
     <Button className="mt-2" disabled={locked||!valid||!date||!factory||!retail||reference.trim().length<5||evidence.trim().length<8} onClick={async()=>{
       const f=data.paymentAccounts.factory.find(a=>accountKey(a)===factory),r=data.paymentAccounts.retail.find(a=>accountKey(a)===retail);
       if(f&&r&&await confirmAction({title:"Confirm the transfer in both companies?",description:`Record USD ${total} paid from ${r.name} and received into ${f.name} on ${date}. Confirm both cash movements occurred.`,confirmText:"Post paired payment",tone:"warning"})&&reviewIsCurrent())
         post.mutate({path:"factory-payment",body:{requestKey:attempt,paymentDate:date,amount:total,transferReference:reference,confirmationEvidence:evidence,
           factoryCash:{id:f.id,type:f.type},retailCash:{id:r.id,type:r.type},allocations:allocations.map(([id,v])=>({receiptId:Number(id),amount:v})),confirmRetailPayment:true,confirmFactoryReceipt:true}});
     }}>Record USD {total}</Button>
   </details>}
   {post.isError&&<p role="alert" className="text-sm text-destructive">{post.error.message}</p>}
 </section>;
}
