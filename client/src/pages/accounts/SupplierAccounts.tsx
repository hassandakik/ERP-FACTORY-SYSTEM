import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Truck } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import type { SupplierWithStats, SupplierLedgerRow } from "../suppliers/supplierDisplay";

type Scope = { companyId:number; prefix:string; hidden:boolean };
const money = (v:number) => Number(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const matches = (q:string,...fields:unknown[]) => fields.join(" ").toLowerCase().includes(q.trim().toLowerCase());

export function SupplierAccounts({search,...scope}:Scope & {search:string}) {
  const [expanded,setExpanded]=useState(false);
  const [selected,setSelected]=useState<SupplierWithStats|null>(null);
  const directory=useQuery<SupplierWithStats[]>({
    queryKey:erpCompanyDataKey("/api/suppliers/stats",scope.companyId),
    staleTime:0,retry:false,
  });
  const rows=(directory.data ?? []).filter(s=>matches(search,s.code,s.legalName))
    .sort((a,b)=>a.legalName.localeCompare(b.legalName));
  const open=expanded || !!search.trim();
  if(directory.isError || (search && !rows.length && !selected) || !directory.data) return null;
  return <section className="rounded-lg border bg-card">
    <button className="flex w-full items-center gap-2 p-3 font-semibold text-sm" aria-expanded={open}
      onClick={()=>setExpanded(!expanded)}>
      {open?<ChevronDown size={16}/>:<ChevronRight size={16}/>}<Truck size={16}/> Suppliers ({rows.length})
      <span className="ml-auto font-normal text-muted-foreground">Full statements</span>
    </button>
    {open && <div className="max-h-72 overflow-auto">{rows.map(s=>
      <button key={s.id} onClick={()=>setSelected(s)} className="flex w-full items-center gap-3 border-t px-4 py-2 text-sm hover:bg-muted">
        <span className="text-muted-foreground">{s.code}</span><span className="text-left">{s.legalName}</span>
        {!s.active && <small>Inactive</small>}<ChevronRight className="ml-auto" size={15}/>
      </button>)}</div>}
    {selected && <Dialog open onOpenChange={v=>{if(!v)setSelected(null)}}>
      <DialogContent className="max-w-[96vw] sm:max-w-6xl max-h-[90vh] overflow-auto">
        <DialogTitle>{selected.legalName}</DialogTitle>
        <DialogDescription>Supplier account · All posted transactions · USD</DialogDescription>
        <Statement {...scope} id={selected.id}/>
      </DialogContent>
    </Dialog>}
  </section>;
}

function Statement({companyId,id,prefix,hidden}:Scope & {id:number}) {
  const [q,setQ]=useState("");
  const [all,setAll]=useState(false);
  const url="/api/suppliers/"+id+"/unified-ledger"+(all?"":"?companyId="+companyId);
  const ledger=useQuery<SupplierLedgerRow[]>({queryKey:erpCompanyDataKey(url,companyId),staleTime:0});
  const rows=ledger.data ?? [];
  const shown=rows.filter(t=>matches(q,t.date,t.companyName,t.voucherType,t.docNumber,t.description,t.containerNumber,t.destinationCompanyName));
  const balance=(v:number)=>hidden?"•••":money(Math.abs(v))+(v>0?" Cr":v<0?" Dr":"");
  return <>
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="Search voucher, container or description" aria-label="Search supplier statement" className="rounded-md border bg-background p-2 flex-1 min-w-52"/>
      <select value={all?"all":"current"} onChange={e=>setAll(e.target.value==="all")} aria-label="Company scope" className="rounded-md border bg-background p-2">
        <option value="current">Current company</option><option value="all">All accessible companies</option>
      </select>
      {ledger.data && <b>Closing balance {balance(rows[rows.length-1]?.balance ?? 0)}</b>}
    </div>
    {ledger.isError ? <button onClick={()=>void ledger.refetch()}>Could not load statement. Retry</button> : ledger.isLoading ? <p>Loading statement…</p> :
      <div className="max-h-[60vh] overflow-auto rounded-md border">
        <table className="w-full text-sm text-left tabular-nums">
          <thead className="sticky top-0 bg-muted"><tr>{["Date","Company","Type","Voucher","Description","Debit","Credit","Balance"].map((label,i)=><th key={label} className={i>=5?"p-2 text-right":"p-2"}>{label}</th>)}</tr></thead>
          <tbody>{shown.map((t,i)=><tr className="border-t" key={i}>
            <td className="whitespace-nowrap p-2">{t.date?.slice(0,10)}</td><td className="p-2">{t.companyName}</td><td className="p-2">{t.voucherType}</td>
            <td className="p-2">{t.voucherId && t.companyId===companyId ? <a className="text-primary underline" href={prefix+"/voucher-detail/"+t.voucherId}>{t.docNumber}</a>:t.docNumber}</td>
            <td className="min-w-52 p-2 whitespace-pre-line">{t.description}</td>
            {[t.debit,t.credit].map((v,j)=><td key={j} className="p-2 text-right">{hidden?"•••":v?money(v):"—"}</td>)}
            <td className="p-2 text-right whitespace-nowrap font-medium">{balance(t.balance)}</td>
          </tr>)}</tbody>
        </table>
        {!shown.length && <p className="p-4 text-sm">No matching transactions</p>}
      </div>}
  </>;
}