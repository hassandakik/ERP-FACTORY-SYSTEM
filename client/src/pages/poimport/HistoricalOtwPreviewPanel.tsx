import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";

export type HistoricalOtwCandidate = { containerId:number;containerNumber:string|null;scope:string;cost:string|null };
type Mapping={sourceSupplierId:number;action:"merge"|"create"|"hold";targetSupplierId:number|null;evidence:string};
type Preview={digest:string;data:{
  propertiesCompanyId:number;erpCompanyId:number;baselineDigest:string;supplierPlanDigest:string;
  rows:Array<{containerId:number;containerNumber:string|null;originalPoIds:number[];originalPoNumber:string|null;cost:{landed:string}|null;
    capitalization:{mode:string;purchaseVoucherId:number;gitVoucherId:number|null}|null;
    periodicEvidence?:{purchaseVoucherId:number;supplierCredit:string;freightCredit:string}|null;
    stock:Array<{propertiesStockItemId:number|null}>;heldReasons:string[]}>;
  readyContainerIds:number[];landedTotal:string;markup:string;postingAuthorized:false;
}};

export function HistoricalOtwPreviewPanel(props:{companyId:number;erpCompanyId:number;asOf:string;baselineDigest:string;
  supplierPlanDigest:string;reason:string;mappings:Mapping[];candidates:HistoricalOtwCandidate[]}){
  const [chosen,setChosen]=useState<number[]>([]);
  const [evidence,setEvidence]=useState<Record<number,string>>({});
  const [commonEvidence,setCommonEvidence]=useState("");
  const [page,setPage]=useState(0);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [error,setError]=useState("");
  const rows=props.candidates.filter(c=>c.scope==="otw-review"||c.scope==="mixed-or-closed-po");
  const pageRows=rows.slice(page*50,(page+1)*50);
  const run=useMutation({
    mutationFn:async()=>{
      const confirmations=rows.filter(c=>chosen.includes(c.containerId)&&c.cost!==null).map(c=>({
        containerId:c.containerId,cost:c.cost!,evidence:evidence[c.containerId]??"",
      }));
      const res=await apiRequest("POST",API+"/historical-otw-preview",{
        erpCompanyId:props.erpCompanyId,asOf:props.asOf,postingDate:props.asOf,baselineDigest:props.baselineDigest,
        reason:props.reason,mappings:props.mappings,containerIds:chosen,confirmations,
      });
      const result=await res.json() as Preview;
      if(result.data.propertiesCompanyId!==props.companyId||result.data.erpCompanyId!==props.erpCompanyId||
        result.data.baselineDigest!==props.baselineDigest||result.data.supplierPlanDigest!==props.supplierPlanDigest||
        result.data.postingAuthorized!==false)throw new Error("Supplier or container plan changed; review again");
      return result;
    },
    onMutate:()=>{setError("");setPreview(null);},
    onSuccess:setPreview,onError:(e:Error)=>setError(e.message),
  });
  const toggle=(id:number)=>{setPreview(null);setChosen(old=>old.includes(id)?old.filter(x=>x!==id):old.length<100?[...old,id]:old);};
  const invalid=chosen.some(id=>!rows.find(c=>c.containerId===id)?.cost||(evidence[id]??"").trim().length<8);
  return <section className="rounded-md border p-4 space-y-3" data-testid="properties-historical-otw-preview">
    <h3 className="font-semibold">Phase 4 — Transfer existing OTW containers at cost</h3>
    <p className="text-sm text-muted-foreground">Select up to 100 canonical containers. Original cost is not editable. Offloaded and sold containers stay in the original company. This is a preview, not a posting action.</p>
    <div className="flex flex-wrap gap-2 items-end">
      <Button type="button" variant="outline" disabled={run.isPending||!rows.length} onClick={()=>{setChosen(rows.slice(0,100).map(c=>c.containerId));setPreview(null);}}>Select first 100 OTW candidates</Button>
      <Button type="button" variant="outline" disabled={run.isPending||!chosen.length} onClick={()=>{setChosen([]);setPreview(null);}}>Clear selection</Button>
      <span className="text-sm">{chosen.length} selected / {rows.length} candidates · {props.candidates.length-rows.length} excluded or held</span>
    </div>
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex-1 text-sm">Common cost evidence (only when it covers every selected container)
        <input className="block w-full rounded-md border border-input bg-background p-2" value={commonEvidence} maxLength={2000} onChange={e=>setCommonEvidence(e.target.value)} disabled={run.isPending}/>
      </label>
      <Button variant="outline" type="button" disabled={run.isPending||!chosen.length||commonEvidence.trim().length<8}
        onClick={()=>{setEvidence(old=>({...old,...Object.fromEntries(chosen.map(id=>[id,commonEvidence.trim()]))}));setPreview(null);}}>Apply evidence to selected</Button>
    </div>
    <div className="overflow-x-auto">
      <Table><TableHeader><TableRow>{["Select","Container","Scope","Original landed USD","Invoice/cost evidence"].map(label=><TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{pageRows.map(c=><TableRow key={c.containerId}>
          <TableCell><input aria-label={"Select "+(c.containerNumber??c.containerId)} type="checkbox" checked={chosen.includes(c.containerId)}
            disabled={run.isPending||(!chosen.includes(c.containerId)&&chosen.length>=100)} onChange={()=>toggle(c.containerId)}/></TableCell>
          <TableCell>{c.containerNumber??"#"+c.containerId}</TableCell><TableCell>{c.scope}</TableCell><TableCell>{c.cost??"Unresolved"}</TableCell>
          <TableCell><input aria-label={"Cost evidence for "+(c.containerNumber??c.containerId)} className="rounded-md border border-input bg-background p-2"
            disabled={run.isPending||!chosen.includes(c.containerId)} value={evidence[c.containerId]??""} maxLength={2000}
            onChange={e=>{setEvidence(old=>({...old,[c.containerId]:e.target.value}));setPreview(null);}}/></TableCell>
        </TableRow>)}</TableBody></Table>
    </div>
    <div className="flex gap-2 flex-wrap items-center">
      <Button type="button" variant="outline" disabled={run.isPending||page===0} onClick={()=>setPage(p=>p-1)}>Previous</Button>
      <Button type="button" variant="outline" disabled={run.isPending||(page+1)*50>=rows.length} onClick={()=>setPage(p=>p+1)}>Next</Button>
      <Button type="button" disabled={run.isPending||!chosen.length||invalid} onClick={()=>run.mutate()}>{run.isPending?"Verifying original POs…":"Preview OTW resale"}</Button>
    </div>
    {error&&<p role="alert" className="text-destructive text-sm">{error}</p>}
    {preview&&<>
      <p className="text-sm">Eligible for rehearsal: {preview.data.readyContainerIds.length} · Held: {preview.data.rows.length-preview.data.readyContainerIds.length} · Total landed cost USD {preview.data.landedTotal} · Markup 0</p>
      <p className="break-all text-xs text-muted-foreground">Plan SHA-256: {preview.digest}</p>
      <div className="overflow-x-auto"><Table><TableHeader><TableRow>{["Container","Original PO IDs","Original capitalization","Landed cost","Stock mapping","Review"].map(s=><TableHead key={s}>{s}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{preview.data.rows.map(row=><TableRow key={row.containerId}>
          <TableCell>{row.containerNumber??row.containerId}</TableCell><TableCell>{row.originalPoIds.join(", ")}</TableCell>
          <TableCell>{row.capitalization?row.capitalization.mode+" / #"+row.capitalization.purchaseVoucherId:row.periodicEvidence?`Periodic voucher #${row.periodicEvidence.purchaseVoucherId}; supplier ${row.periodicEvidence.supplierCredit}; freight ${row.periodicEvidence.freightCredit} (periodic rehearsal)`:"Unresolved"}</TableCell>
          <TableCell>{row.cost?.landed??"—"}</TableCell><TableCell>{row.stock.filter(s=>s.propertiesStockItemId===null).length} new / {row.stock.length} original lines</TableCell>
          <TableCell>{row.heldReasons.length?row.heldReasons.join("; "):"Eligible for isolated rehearsal only"}</TableCell>
        </TableRow>)}</TableBody></Table></div>
      <Button variant="outline" type="button" onClick={()=>{
        const url=URL.createObjectURL(new Blob([JSON.stringify(preview,null,2)],{type:"application/json"}));
        const a=document.createElement("a");a.href=url;a.download="historical-otw-preview-"+props.erpCompanyId+".json";a.click();URL.revokeObjectURL(url);
      }}>Download OTW transfer plan</Button>
    </>}
  </section>;
}
