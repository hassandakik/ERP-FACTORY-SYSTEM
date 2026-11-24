import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ReportLayoutEditor} from "@/components/report-builder/ReportLayoutEditor";
import {ReportHistoryPanel} from "@/components/report-builder/ReportHistoryPanel";
import {createReportBuilderApi,type TemplateSummary,type VersionSummary,type OpenTemplate} from "@/components/report-builder/reportBuilderApi";
import type {MappingCatalog} from "@/components/report-builder/mappingModel";
import {useCompany} from "@/contexts/CompanyContext";
import {Link} from "wouter";
export default function ReportBuilderPilotPage({actorId}:{actorId:string}){
  const {selectedCompany}=useCompany();
  if(!selectedCompany||selectedCompany.role!=="Developer")return <p className="p-4">Report Builder pilot unavailable.</p>;
  return <PilotWorkspace key={actorId+":"+selectedCompany.id} actorId={actorId} companyId={selectedCompany.id}/>;
}
function PilotWorkspace({actorId,companyId}:{actorId:string;companyId:number}){
  const [api]=useState(()=>createReportBuilderApi(companyId));
  const [catalog,setCatalog]=useState<(MappingCatalog&{validatedOutputEnabled?:boolean})|null>(null),[rows,setRows]=useState<TemplateSummary[]>([]);
  const [archived,setArchived]=useState(false),[next,setNext]=useState<string|null>(null);
  const [opened,setOpened]=useState<OpenTemplate|null>(null),[versions,setVersions]=useState<VersionSummary[]>([]);
  const [name,setName]=useState(""),[file,setFile]=useState<File|null>(null),[inspection,setInspection]=useState<unknown>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const alive=useRef(true),locked=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  async function work(fn:()=>Promise<void>){
    if(locked.current)return;
    locked.current=true;setBusy(true);setError("");
    try{await fn();}catch{if(alive.current)setError("Report Builder request failed or pilot access is unavailable. Check current company and permissions.");}
    finally{locked.current=false;if(alive.current)setBusy(false);}
  }
  async function refresh(showArchived=archived,after?:string){
    const page=await api.list(showArchived,after);
    if(alive.current){setRows(page.items);setNext(page.next);}
  }
  async function open(templateId:string,versionId?:string){
    const page=await api.versions(templateId);
    const chosen=versionId??page.items[0]?.id;
    if(!chosen)throw Error("Version unavailable");
    const value=await api.read(templateId,chosen);
    if(value.template.id!==templateId||value.version.id!==chosen)throw Error("Version mismatch");
    if(alive.current){setVersions(page.items);setOpened(value);}
  }
  function leaveEditor(){
    // The editor has local uncommitted changes. Require explicit confirmation
    // before discarding even if no changes were made.
    if(window.confirm("Close this editor? Unsaved changes will be discarded.")){setOpened(null);setInspection(null);void work(()=>refresh());}
  }
  return <main className="mx-auto max-w-7xl space-y-4 p-4">
    <header className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold">Report Builder · restricted pilot</h1><Link href="/" className="text-sm underline">Return to ERP</Link></header>
    <p className="text-sm text-muted-foreground">Draft design and preview. Validated publication and manual output require the separate server opt-in. Automated delivery remains disabled pending audience and worker review.</p>
    {!catalog&&<Button type="button" disabled={busy} onClick={()=>void work(async()=>{const result=await api.catalog();if(alive.current)setCatalog(result);await refresh();})}>Open authorized workspace</Button>}
    {catalog&&(!opened?<fieldset disabled={busy} className="space-y-4">
      <div className="flex flex-wrap gap-2"><Input aria-label="Report template name" className="max-w-sm" value={name} maxLength={200} onChange={e=>setName(e.target.value)}/>
        <Button type="button" disabled={!name.trim()} onClick={()=>void work(async()=>{const r=await api.create(name.trim());if(alive.current){setName("");setInspection(null);}await open(r.template.id,r.version.id);})}>Create blank template</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2"><Input type="file" accept=".xlsx" aria-label="Excel template" className="max-w-sm" onChange={e=>setFile(e.target.files?.[0]??null)}/>
        <Button type="button" variant="outline" disabled={!name.trim()||!file} onClick={()=>void work(async()=>{if(!file)return;const r=await api.importWorkbook(name.trim(),file);if(alive.current){setFile(null);setName("");setInspection(r.inspection);}await open(r.template.id,r.version.id);})}>Import Excel template</Button>
      </div>
      <label className="block"><input type="checkbox" checked={archived} onChange={e=>{const value=e.target.checked;setArchived(value);void work(()=>refresh(value));}}/> Archived templates</label>
      <Button type="button" variant="outline" onClick={()=>void work(()=>refresh())}>Refresh templates</Button>
      {next&&<Button type="button" variant="outline" onClick={()=>void work(()=>refresh(archived,next))}>Next templates</Button>}
      {rows.map(row=><div className="flex flex-wrap items-center gap-2 rounded border p-3" key={row.id}><span className="flex-1">{row.name} · {row.archived?"Archived":"Active"}</span><Button type="button" variant="outline" onClick={()=>void work(()=>open(row.id))}>Open</Button><Button type="button" variant="outline" onClick={()=>{if(window.confirm(row.archived?"Restore this template?":"Archive this template and disable its schedules?"))void work(async()=>{await api.archive(row);await refresh();});}}>{row.archived?"Restore":"Archive"}</Button></div>)}
      <ReportHistoryPanel adapter={api.history} disabled={busy}/>
    </fieldset>:<>
      <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" disabled={busy} onClick={leaveEditor}>Back to templates</Button><h2 className="font-medium">{opened.template.name}</h2>
        <select aria-label="Template version" className="rounded border bg-background p-2" value={opened.version.id} disabled={busy} onChange={e=>{const id=e.target.value;if(window.confirm("Change version and discard uncommitted edits?"))void work(()=>open(opened.template.id,id));}}>
          {versions.map(v=><option key={v.id} value={v.id}>Version {v.versionNo} · {v.state}</option>)}
        </select>
      </div>
      {inspection!==null&&<details className="rounded border p-2"><summary>Private imported workbook inspection</summary><pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(inspection,null,2)}</pre></details>}
      <ReportLayoutEditor key={opened.version.id} templateId={opened.template.id} latestVersionId={opened.version.id} initialDefinition={opened.definition} sourceArtifactId={opened.sourceArtifactId} sessionScopeKey={actorId+":"+companyId}
        readOnly={opened.template.archived||versions[0]?.id!==opened.version.id} published={catalog.validatedOutputEnabled===true&&opened.version.state==="published"} canPublish={catalog.validatedOutputEnabled===true&&opened.version.state!=="published"} onPublished={id=>void work(()=>open(opened.template.id,id))} mappingCatalog={catalog} mappingAdapter={api.mapping} previewAdapter={api.preview} historyAdapter={api.history}
        scheduleAdapter={api.schedules} deliveryAdapter={api.delivery} onSave={api.save}/>
    </>)}
    {busy&&<p role="status">Working…</p>}{error&&<p role="alert" className="text-destructive">{error}</p>}
  </main>;
}
