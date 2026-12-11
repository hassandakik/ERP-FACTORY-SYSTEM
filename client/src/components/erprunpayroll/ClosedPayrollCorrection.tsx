import {useState} from "react";
import {useMutation} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from "@/components/ui/dialog";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {useToast} from "@/hooks/use-toast";
import type {PayrollRun} from "./types";
export function ClosedPayrollCorrection({run}:{run:PayrollRun}){
 const [open,setOpen]=useState(false);
 const [salaries,setSalaries]=useState<Record<number,string>>({});
 const [reason,setReason]=useState("");
 const {toast}=useToast();
 const m=useMutation({mutationFn:async()=>{
  const r=await apiRequest("PATCH","/api/payroll/runs/"+run.id,{action:"correct-closed",expectedRevision:run.managementCorrection?.revision,notes:reason,correctionItems:run.items.map(i=>({employeeId:i.employeeId,baseSalary:salaries[i.employeeId]??i.baseSalary}))});return r.json();
 },onSuccess:(r)=>{setOpen(false);void queryClient.invalidateQueries();toast({title:r.changed?"Payroll correction posted":"No changes",description:r.changed?`Current-period difference: USD ${r.delta}`:"No voucher was created."});},onError:(e:Error)=>toast({title:"Correction failed",description:e.message,variant:"destructive"})});
 return <><Button size="sm" variant="outline" onClick={()=>{setSalaries(Object.fromEntries(run.items.map(i=>[i.employeeId,i.baseSalary])));setReason("");setOpen(true);}}>Correct closed payroll</Button>
 <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Correct paid payroll #{run.id}</DialogTitle><DialogDescription>Keep the historical run and its advance/worker deductions. The difference in the actual salary payment posts on the current open accounting date.</DialogDescription></DialogHeader>
 <div className="max-h-[50vh] overflow-y-auto space-y-2">
 {run.items.map(i=><div key={i.id} className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-center text-sm"><div>{i.employeeName}<p className="text-xs text-muted-foreground">Deductions: USD {i.deduction} + {i.payrollDeduction}</p></div><span>Paid net: {i.netPay}</span><label>Corrected base salary (USD)<Input inputMode="decimal" value={salaries[i.employeeId]??i.baseSalary} onChange={e=>setSalaries(prev=>({...prev,[i.employeeId]:e.target.value}))}/></label></div>)}
 </div><label className="text-sm">Reason and payment evidence<Textarea value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <DialogFooter><Button variant="outline" onClick={()=>setOpen(false)}>Cancel</Button><Button disabled={m.isPending||!reason.trim()} onClick={()=>{if(window.confirm("Post the reviewed salary payment difference in the current period?"))m.mutate();}}>Post correction</Button></DialogFooter></DialogContent></Dialog></>;
}
