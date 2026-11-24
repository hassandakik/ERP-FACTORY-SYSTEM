import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ReportAccountIdentity, ReportSourceId } from "@shared/reportBuilder/dataSources";
import type { TemplateBinding,TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { AccountMappingPicker } from "./AccountMappingPicker";
import { checkedBinding,makeAccountBinding,type MappingCatalog,type MappingAdapter } from "./mappingModel";
import { newEditorKey,type EditorCommand } from "./editorModel";
const datedSources=new Set<ReportSourceId>(["account-balances","account-statement","account-fx-closing","posted-voucher-lines","property-posted-payments","supplier-partner-offloads","manual-inputs"]);
interface Props {definition:TemplateDefinition;catalog:MappingCatalog;adapter?:MappingAdapter;disabled:boolean;apply:(c:EditorCommand)=>boolean}
export function SourceMappingEditor({definition,catalog,adapter,disabled,apply}:Props){
  const [source,setSource]=useState<ReportSourceId|"">("");
  const [companyIds,setCompanies]=useState<number[]>([]);
  const [members,setMembers]=useState<ReportAccountIdentity[]>([]);
  const [period,setPeriod]=useState<TemplateBinding["period"]["mode"]>("report-date");
  const [from,setFrom]=useState(""),[asOf,setAsOf]=useState("");
  const [ids,setIds]=useState(""),[maxRows,setMaxRows]=useState("5000");
  const [fxMode,setFxMode]=useState<"native"|"translated-usd">("native"),[currency,setCurrency]=useState(""),[age,setAge]=useState("30");
  const [error,setError]=useState("");
  const descriptor=catalog.sources.find(s=>s.id===source);
  const accounts=source==="account-balances"||source==="account-statement"||source==="account-fx-closing";
  function add(){
    try{
      if(!source||!descriptor)throw Error("Select a source");
      const key=newEditorKey("source",definition.bindings.map(b=>b.key));
      const p:TemplateBinding["period"]=!datedSources.has(source)?{mode:"current"}:period==="fixed"?{mode:"fixed",asOf,...(from?{from}:{})}:period==="report-date"?{mode:period,...(from?{from}:{})}:period==="current"?{mode:"current"}:{mode:period};
      let binding:TemplateBinding;
      if(accounts)binding=makeAccountBinding(key,source,members,p,catalog,source==="account-fx-closing"?(fxMode==="native"?{mode:fxMode,currency}:{mode:fxMode,maxRateAgeDays:Number(age)}):undefined);
      else{
        const recordIds=ids.trim()?ids.split(",").map(s=>{if(!/^\s*\d+\s*$/.test(s))throw Error("Enter comma-separated numeric IDs");return Number(s);}):undefined;
        if(!recordIds&&source==="intercompany-links")throw Error("Explicit link IDs required");
        if(source==="manual-inputs")throw Error("Use advanced typed manual input configuration");
        binding=checkedBinding({key,source,companyIds,period:p,recordIds,maxRows:Number(maxRows)},catalog);
      }
      if(apply({kind:"replace-bindings",bindings:[...definition.bindings,binding]})){setError("");setMembers([]);setCompanies([]);setIds("");setSource("");}
    }catch(e){setError(e instanceof Error?e.message:"Invalid source selection");}
  }
  return <fieldset disabled={disabled} className="space-y-3 rounded border p-3">
    <legend className="px-1 font-medium">Data source mapping</legend>
    {definition.bindings.map(b=><div className="flex justify-between gap-2 text-sm" key={b.key}><span>{b.key} · {b.source} · {b.companyIds.length} companies · {b.period.mode}</span><Button type="button" size="sm" variant="outline" onClick={()=>apply({kind:"replace-bindings",bindings:definition.bindings.filter(v=>v.key!==b.key)})}>Remove</Button></div>)}
    <label>Source<select className="block w-full rounded border bg-background p-2" value={source} onChange={e=>{
      const selected=catalog.sources.find(s=>s.id===e.target.value);setSource(selected?.id??"");setCompanies([]);setMembers([]);setIds("");setPeriod("report-date");setFrom("");setAsOf("");setError("");
    }}><option value="">Choose source</option>{catalog.sources.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
    {descriptor&&<p className="text-sm text-muted-foreground">{descriptor.notes} · {descriptor.basis}</p>}
    {accounts?<AccountMappingPicker key={source} catalog={catalog} adapter={adapter} members={members} onChange={setMembers} disabled={disabled}/>:source&&<>
      <div className="max-h-40 overflow-auto">{catalog.companies.map(c=><label className="block" key={c.companyId}><input type="checkbox" checked={companyIds.includes(c.companyId)} onChange={e=>setCompanies(e.target.checked?[...companyIds,c.companyId]:companyIds.filter(id=>id!==c.companyId))}/> {c.name} · {c.appMode??"Mode unspecified"}</label>)}</div>
      <label>Explicit record IDs (optional; same IDs per selected company)<Input value={ids} onChange={e=>setIds(e.target.value)}/></label>
      <label>Maximum rows<Input type="number" min={1} max={5000} value={maxRows} onChange={e=>setMaxRows(e.target.value)}/></label>
    </>}
    {source&&datedSources.has(source)&&<div className="grid gap-2 sm:grid-cols-2">
      <label>Period<select className="block w-full rounded border bg-background p-2" value={period} onChange={e=>{const p=e.target.value;if(p==="report-date"||p==="month-to-date"||p==="year-to-date"||p==="fixed"){setPeriod(p);setFrom("");}}}>
        <option value="report-date">Report date</option><option value="month-to-date">Month to date</option><option value="year-to-date">Year to date</option><option value="fixed">Fixed dates</option>
      </select></label>
      {(period==="fixed"||period==="report-date")&&<label>Start date (optional)<Input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>}
      {period==="fixed"&&<label>End date<Input type="date" value={asOf} onChange={e=>setAsOf(e.target.value)}/></label>}
    </div>}
    {source==="account-fx-closing"&&<div className="flex flex-wrap gap-2"><label>FX mode<select className="block rounded border bg-background p-2" value={fxMode} onChange={e=>setFxMode(e.target.value==="native"?"native":"translated-usd")}><option value="native">Native currency</option><option value="translated-usd">Translated USD</option></select></label>{fxMode==="native"?<label>Currency<Input maxLength={3} value={currency} onChange={e=>setCurrency(e.target.value.toUpperCase())}/></label>:<label>Maximum rate age (days)<Input type="number" min={0} max={365} value={age} onChange={e=>setAge(e.target.value)}/></label>}</div>}
    <Button type="button" disabled={!source||source==="manual-inputs"} onClick={add}>Add source binding</Button>
    {source==="manual-inputs"&&<p className="text-sm">Manual input key/type definitions remain in advanced configuration.</p>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </fieldset>;
}
