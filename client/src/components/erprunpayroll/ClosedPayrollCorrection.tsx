import {useState} from "react";
import {useMutation} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from "@/components/ui/dialog";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {useToast} from "@/hooks/use-toast";
import type {PayrollRun,LedgerAccount} from "./types";
export function ClosedPayrollCorrection({run,cashAccounts}:{run:PayrollRun;cashAccounts:LedgerAccount[]}){
 const [open,setOpen]=useState(false);
 const [salaries,setSalaries]=useState<Record<number,string>>({});
 const [deductions,setDeductions]=useState<Record<number,string>>({});
 const [reason,setReason]=useState("");
 const [review,setReview]=useState<PayrollRun|null>(null);
 const [payment,setPayment]=useState("");
 const snapshot=review??run;
 const originalFunding=snapshot.managementCorrection?.paymentAccountId??snapshot.paymentAccountId;
 const {toast}=useToast();
 const m=useMutation({mutationFn:async()=>{
  const r=await apiRequest("PATCH","/api/payroll/runs/"+run.id,{action:"correct-closed",expectedRevision:snapshot.managementCorrection?.revision,notes:reason,...(payment?{paymentAccountId:Number(payment)}:{}),correctionItems:snapshot.items.map(i=>({employeeId:i.employeeId,baseSalary:salaries[i.employeeId]??i.baseSalary,...(deductions[i.employeeId]===undefined?{}:{payrollDeduction:deductions[i.employeeId]})}))});return r.json();
 },onSuccess:(r)=>{setOpen(false);void queryClient.invalidateQueries();toast({title:r.changed?"Payroll correction posted":"No changes",description:r.changed?`Current-period difference: USD ${r.delta}`:"No voucher was created."});},onError:(e:Error)=>toast({title:"Correction failed",description:e.message,variant:"destructive"})});
 return <><Button size="sm" variant="outline" onClick={()=>{setReview(run);setPayment(String(run.managementCorrection?.paymentAccountId??run.paymentAccountId??""));setSalaries(Object.fromEntries(run.items.map(i=>[i.employeeId,i.baseSalary])));setDeductions({});setReason("");setOpen(true);}}>Correct closed payroll</Button>
 <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Correct paid payroll #{run.id}</DialogTitle><DialogDescription>Keep the historical run and advance deductions. Refund an original run-linked worker deduction only if its source rows match. The reviewed salary payment difference posts on the current open date.</DialogDescription></DialogHeader>
 <div className="max-h-[50vh] overflow-y-auto space-y-2">
 {snapshot.items.map(i=><div key={i.id} className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-center text-sm"><div>{i.employeeName}<p className="text-xs text-muted-foreground">Deductions: USD {i.deduction} + {i.payrollDeduction}</p></div><span>Paid net: {i.netPay}</span><label>Corrected base salary (USD)<Input inputMode="decimal" value={salaries[i.employeeId]??i.baseSalary} onChange={e=>setSalaries(prev=>({...prev,[i.employeeId]:e.target.value}))}/></label><label>Corrected one-time deduction (USD)<Input inputMode="decimal" value={deductions[i.employeeId]??i.payrollDeduction??"0"} onChange={e=>setDeductions(prev=>({...prev,[i.employeeId]:e.target.value}))}/></label></div>)}
 </div><label className="text-sm">Funding account<select className="block w-full border rounded-md p-2 bg-background" value={payment} onChange={e=>setPayment(e.target.value)}>
 {originalFunding!=null&&!cashAccounts.some(a=>a.id===originalFunding)&&<option value={String(originalFunding)}>Original account #{originalFunding}</option>}
 {cashAccounts.map(a=><option key={a.id} value={String(a.id)}>{a.name}</option>)}
 </select></label><label className="text-sm">Reason and payment evidence<Textarea value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <DialogFooter><Button variant="outline" onClick={()=>setOpen(false)}>Cancel</Button><Button disabled={m.isPending||!reason.trim()} onClick={()=>{if(window.confirm("Post the reviewed salary payment difference in the current period?"))m.mutate();}}>Post correction</Button></DialogFooter></DialogContent></Dialog></>;
}
