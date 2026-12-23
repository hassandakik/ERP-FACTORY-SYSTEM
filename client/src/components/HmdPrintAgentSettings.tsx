import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { HMD_AGENT_URL, getAgentPair, pairAgent, agentStatus, setAgentPrinters, unpairAgent, validateAgentPrinters, submitAgentJob, type AgentStatus } from "@/lib/hmdPrintAgentClient";
import { generateA5LabelsHtml, generateCombinedLabelsHtml, generateStickerLabelsHtml } from "@/lib/labelHtml";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { labelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { voidAsync } from "@/lib/voidAsync";
import type { PixelPrintFormat } from "@/lib/zebraPrint";
export function HmdPrintAgentSettings({ paperFormat }: {paperFormat:"A4"|"A5"}) {
  const [pair,setPair]=useState(getAgentPair);
  const [code,setCode]=useState("");
  const [status,setStatus]=useState<AgentStatus|null>(null);
  const [paper,setPaper]=useState(pair?.paper||"");
  const [sticker,setSticker]=useState(pair?.sticker||"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const action=async(fn:()=>Promise<void>)=>{
    setBusy(true);setError("");
    try {await fn();}
    catch(e){setError(e instanceof Error?e.message:"Print Agent unavailable. Check the tray and browser local-network permission.");}
    finally{setBusy(false);}
  };
  const refresh=async()=>{const s=await agentStatus();setStatus(s);setPair(getAgentPair());setPaper(s.paper);setSticker(s.sticker);};
  const test=(format:PixelPrintFormat)=>action(async()=>{
    const p=getAgentPair();const printer=format==="sticker"?p?.sticker:p?.paper;
    if(!p||!printer)throw new Error("Save both printer assignments first.");
    const scope=labelBannerCompanyScope();
    const assertCurrent=()=>{if(scope.transitioning||labelBannerCompanyScope()!==scope)throw new Error("Company changed.");};
    await validateAgentPrinters(p,[printer]);
    const label={referenceNumber:"TEST-000001",articleCode:"TEST",productName:"PRINTER TEST — DO NOT USE",pieces:1,approxWeightKg:"40",priorityColor:"#6A5ACD"};
    const render=format==="sticker"?generateStickerLabelsHtml:format==="A5"?generateA5LabelsHtml:generateCombinedLabelsHtml;
    const {buildBaleLabelRasterPages}=await import("@/lib/baleLabelPdf");
    const pages=await buildBaleLabelRasterPages(render([label],NO_LABEL_BRANDING),format,assertCurrent);
    await submitAgentJob(p,printer,format,pages,assertCurrent);
    toast({title:"Test submitted",description:"Verify actual-size output and scan the barcode."});
  });
  const available=status?.printers??[];
  const options=[...new Set([...available.map(p=>p.name),paper,sticker].filter(Boolean))];
  const saved=!!pair&&paper===pair.paper&&sticker===pair.sticker&&!!paper&&!!sticker&&paper!==sticker;
  return <div className="space-y-3">
    <p className="text-xs text-muted-foreground">Install HMD Print Agent on this Windows PC and connect both printers. No QZ certificates are required in this mode. Allow local network access if your browser asks once.</p>
    <a href={HMD_AGENT_URL+"/setup"} target="_blank" rel="noreferrer" className="text-sm underline">Open local agent setup</a>
    {!pair && <div className="space-y-2">
      <Label htmlFor="hmd-agent-code">One-time pairing code</Label>
      <Input id="hmd-agent-code" inputMode="numeric" maxLength={8} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))} placeholder="8 digits" autoComplete="off" />
      <Button disabled={busy||code.length!==8} onClick={voidAsync(()=>action(async()=>{await pairAgent(code);setPair(getAgentPair());setCode("");await refresh();}))}>Pair this browser</Button>
    </div>}
    {pair && <>
      <div className="flex items-center gap-2 flex-wrap">
        <Button variant="outline" disabled={busy} onClick={voidAsync(()=>action(refresh))}>Refresh printers</Button>
        <Button variant="outline" disabled={busy} onClick={voidAsync(()=>action(async()=>{await unpairAgent();setPair(null);setStatus(null);setPaper("");setSticker("");}))}>Disconnect</Button>
      </div>
      <p className="text-xs text-muted-foreground">{status?"Agent "+status.version+" connected · "+status.active+" active job(s)":"Paired — refresh to check connection."}</p>
      {([{role:"paper",value:paper,set:setPaper,label:paperFormat+" paper printer"},{role:"sticker",value:sticker,set:setSticker,label:"Sticker printer (3 × 1.97 inches)"}]).map(item=><div key={item.role} className="space-y-1">
        <Label>{item.label}</Label><Select value={item.value} onValueChange={item.set} disabled={busy}>
          <SelectTrigger aria-label={item.label}><SelectValue placeholder="Choose printer" /></SelectTrigger>
          <SelectContent>{options.map(name=><SelectItem key={name} value={name}>{name}{status&&!available.some(p=>p.name===name)?" (missing)":(available.find(p=>p.name===name)?.status||0)>0?" (driver status "+available.find(p=>p.name===name)?.status+")":""}</SelectItem>)}</SelectContent>
        </Select>
      </div>)}
      <Button disabled={busy||!paper||!sticker||paper===sticker} onClick={voidAsync(()=>action(async()=>{await setAgentPrinters(paper,sticker);await refresh();toast({title:"Printer assignments saved"});}))}>Save assigned printers</Button>
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy||!saved} onClick={voidAsync(()=>test(paperFormat))}>Test paper</Button><Button variant="outline" disabled={busy||!saved} onClick={voidAsync(()=>test("sticker"))}>Test sticker</Button></div>
      <p className="text-xs text-muted-foreground">Verify printer driver paper sizes and test both labels before production. If automatic printing fails, the browser fallback remains available.</p>
    </>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
