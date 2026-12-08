import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";

export type TestOtwReview = {
  baselineDigest: string;
  digest: string;
  request: Record<string, unknown>;
  fullGroup: boolean;
  containerIds: number[];
  landedTotal: string;
};
export type TestParentReview = {
  baselineDigest: string;
  digest: string;
  provisioningDigest: string;
  request: Record<string, unknown>;
  containerIds: number[];
};

type CommittedResult = {
  id: number;
  createdAt: string;
  payload: {
    committed: boolean;
    database: string;
    baselineDigest: string;
    convertedContainers: number;
    otwSummary: { landedTotal: string; originalLineCount: number; supplierIds: number[];
      protectedHistory: { unchanged: boolean; containers: number; purchaseOrders: number; lines: number } };
    independentConsolidation: { passed: boolean; checkedPairCount: number };
  };
};
type TestStatus = { enabled: boolean; database?: string; result: CommittedResult | null; message?: string };

const phrase = "TRANSFER OTW ON TEST DATABASE";
const sameIds = (a: number[], b: number[]) =>
  a.length === b.length && [...a].sort((x,y)=>x-y).join(",") === [...b].sort((x,y)=>x-y).join(",");

/** Use the exact original reviewed cents, not the partial ready/held plan total. */
export function reviewedTestLandedTotal(costs: readonly string[]): string {
  const cents = costs.reduce((sum, value) => {
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error("Invalid reviewed landed cost");
    const [whole, fraction = ""] = value.split(".");
    return sum + BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  }, BigInt(0));
  return String(cents / BigInt(100)) + "." + String(cents % BigInt(100)).padStart(2,"0");
}

export function PropertiesTestCutoverPanel(props: {
  erpCompanyId: number; asOf: string; baselineDigest?: string;
  otw: TestOtwReview | null; parent: TestParentReview | null; phase2Frozen: boolean;
}) {
  const [backupReference,setBackupReference] = useState("");
  const [provisioningEvidence,setProvisioningEvidence] = useState("");
  const [confirmation,setConfirmation] = useState("");
  const [reviewedKey,setReviewedKey] = useState("");
  const [needsStatusCheck,setNeedsStatusCheck] = useState(false);
  const statusUrl = API+"/test-cutover-status?erpCompanyId="+props.erpCompanyId+"&asOf="+encodeURIComponent(props.asOf);
  const status = useQuery({
    queryKey: [statusUrl],
    queryFn: async () => (await (await apiRequest("GET",statusUrl)).json()) as TestStatus,
    retry:false,refetchOnWindowFocus:false,refetchOnReconnect:false,
  });
  const {otw,parent,baselineDigest} = props;
  const ready = !!(props.phase2Frozen&&baselineDigest&&otw&&parent&&otw.fullGroup&&
    otw.baselineDigest===baselineDigest&&parent.baselineDigest===baselineDigest&&
    otw.containerIds.length>0&&sameIds(otw.containerIds,parent.containerIds));
  const reviewKey = ready ? baselineDigest+":"+otw!.digest+":"+parent!.digest+":"+parent!.provisioningDigest : "";
  const reviewed = !!reviewKey && reviewedKey === reviewKey;
  const canCommit = !!(status.data?.enabled && !status.data.result && ready && reviewed &&
    !needsStatusCheck && !status.isFetching && confirmation===phrase &&
    backupReference.trim().length>=8 && provisioningEvidence.trim().length>=8);
  const commit = useMutation({
    retry:false,
    mutationFn: async (body:Record<string,unknown>) => {
      // The transaction is deliberately long-running. Never automatically
      // resubmit if the client disconnects; the durable status decides.
      const response=await apiRequest("POST",API+"/test-cutover-commit",body,false,900000);
      const result=await response.json() as CommittedResult&{committed:boolean;productionActivationAuthorized:boolean};
      if(result.committed!==true||result.productionActivationAuthorized!==false||result.payload?.committed!==true)
        throw new Error("Commit not confirmed. Check test transfer status before retrying.");
      return result;
    },
    onMutate:()=>setNeedsStatusCheck(true),
    onSuccess:()=>{void status.refetch();},
  });
  const start = () => {
    if (!canCommit || commit.isPending || !otw || !parent) return;
    // Capture the exact approval at the click; do not read changed state from
    // an asynchronous mutation callback or from another company.
    commit.mutate({
      erpCompanyId:props.erpCompanyId,asOf:props.asOf,
      parent:parent.request,otw:otw.request,
      expectedOriginalParentDigest:parent.digest,expectedOriginalOtwDigest:otw.digest,
      expectedProvisioningDigest:parent.provisioningDigest,
      provisioningEvidence:provisioningEvidence.trim(),expectedContainerCount:otw.containerIds.length,
      expectedLandedTotal:otw.landedTotal,confirmation,backupReference:backupReference.trim(),
    });
  };
  const result = commit.data ?? status.data?.result;
  const download = () => {
    if (!result) return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="properties-test-cutover-result-"+result.id+".json";a.click();URL.revokeObjectURL(url);
  };
  const check = async () => {
    const refreshed=await status.refetch();
    if(refreshed.isSuccess) setNeedsStatusCheck(false);
  };
  return <section className="space-y-3 rounded-md border p-4" data-testid="properties-test-cutover">
    <h3 className="font-semibold">Phase 6 — Permanent isolated test transfer</h3>
    <p className="text-sm">Only genuinely unreceived OTW containers move. Supplier balances, dedicated trading accounts and parent settings are transferred in the same transaction. Received, sold, deleted, already-linked and separate supplier-partner history stays untouched.</p>
    {status.isPending&&<p className="text-sm">Checking test database authorization…</p>}
    {status.error&&<p role="alert" className="text-destructive text-sm">{status.error.message}</p>}
    {status.data?.enabled===false&&<p className="text-sm text-muted-foreground">{status.data.message} Enable the isolated test transfer only on a verified copy; never on the live service.</p>}
    {status.data?.enabled&&<p className="text-sm font-medium break-all">Authorized test database: {status.data.database}</p>}
    <Button variant="outline" type="button" disabled={commit.isPending||status.isFetching} onClick={()=>void check()}>Check test transfer status</Button>
    {result?<div className="space-y-2 rounded border p-3">
      <p className="font-semibold">Committed to the test database — event #{result.id}</p>
      <p>{result.payload.convertedContainers} OTW containers · USD {result.payload.otwSummary.landedTotal} · {result.payload.otwSummary.originalLineCount} original PO lines · {result.payload.otwSummary.supplierIds.length} transferred supplier identities</p>
      <p className="text-sm">Protected excluded history: {result.payload.otwSummary.protectedHistory.containers} containers, {result.payload.otwSummary.protectedHistory.purchaseOrders} POs. Independent consolidation: {result.payload.independentConsolidation.checkedPairCount} exact pairs verified.</p>
      <Button type="button" variant="outline" onClick={download}>Download committed result</Button>
      <p className="text-sm text-muted-foreground">This is a permanent test change, not production approval. Restore the test backup to repeat from the original state.</p>
    </div>:status.data?.enabled&&<>
      {!ready?<p className="text-sm">Freeze the Phase 2 review, preview the complete Phase 4 OTW group, then preview the Phase 5 parent and dedicated-account plan. Both previews must use the same fresh baseline.</p>:<>
        <p className="font-medium">Reviewed test scope: {otw!.containerIds.length} OTW containers at USD {otw!.landedTotal}. Zero markup.</p>
        <p className="text-sm text-muted-foreground">This uses the current test snapshot, not a different production baseline. Dedicated accounts are created only after approval. Any unresolved hold or reconciliation mismatch rolls the entire transaction back.</p>
        <label className="block text-sm">Verified test backup / snapshot reference (operator must verify separately)
          <input className="block w-full rounded border bg-background p-2" value={backupReference} onChange={e=>setBackupReference(e.target.value)} disabled={commit.isPending} maxLength={2000}/>
        </label>
        <label className="block text-sm">Dedicated account setup approval evidence
          <input className="block w-full rounded border bg-background p-2" value={provisioningEvidence} onChange={e=>setProvisioningEvidence(e.target.value)} disabled={commit.isPending} maxLength={2000}/>
        </label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={reviewed} disabled={commit.isPending} onChange={e=>setReviewedKey(e.target.checked?reviewKey:"")}/>I verified this is the isolated test database, have a recoverable backup, reviewed the exact test scope and approve permanent test postings and parent changes. I will not restore or write to production.</label>
        <label className="block text-sm">Type {phrase}
          <input className="block w-full rounded border bg-background p-2" value={confirmation} onChange={e=>setConfirmation(e.target.value)} disabled={commit.isPending} autoComplete="off"/>
        </label>
        <Button variant="destructive" type="button" disabled={commit.isPending||!canCommit}
          onClick={start}>{commit.isPending?"Executing and reconciling test transfer…":"Permanently transfer OTW on test database"}</Button>
      </>}
      {commit.error&&<p role="alert" className="text-destructive text-sm">{commit.error.message} Check status before attempting again.</p>}
    </>}
  </section>;
}
