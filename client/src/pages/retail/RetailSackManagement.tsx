import { RetailSackProfitabilityLink } from "./RetailSackProfitabilityLink";
import {useSackReviewGuard} from "./useSackReviewGuard";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Boxes, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { canUseSackFactory, useSackOperatorAccess } from "./useSackOperatorAccess";
import { useCompany } from "@/contexts/CompanyContext";
import { confirmAction,promptText } from "@/components/ConfirmHost";
import { getJson, type Location } from "./retailInventoryTypes";
import { localISODate } from "./retailSupplierImportSpreadsheet";
import type { SupplierOption } from "./retailSupplierImportTypes";
import { FactorySackIntakeLookup } from "./FactorySackIntakeLookup";
import { RetailSackContents, type SackContentsRecord } from "./RetailSackContents";
import { RetailSackSubmissionReview } from "./RetailSackSubmissionReview";
import { RetailSackOffloadDialog } from "./RetailSackOffloadDialog";
import {RetailSackTripCorrection} from "./RetailSackTripCorrection";
import {RetailSackFactoryReconciliation} from "./RetailSackFactoryReconciliation";

type Intake = SackContentsRecord & {
  operationId:number; sackReference:string; sourceType?: "external"|"factory";
  status:string; supplierId:number; locationId:number; totalCost:string; currency:string;
  invoiceDate:string; invoiceReference?:string; voucherId:number|null; version:number;
  factoryCompanyId?:number; dispatchId?:number; baleId?:number;
  confirmationAvailable?: boolean;
  existingPayableVoucherId?:number|null; offloadReversalVoucherId?:number|null;
  submissionAvailable?: boolean;
  reversalAvailable?:boolean;
  receiptKind?:"external"|"factory";
  tripCorrectionId?:number;
  reversalVoucherId?:number|null;
  submissionReversalVoucherId?:number|null;
  reversedFromStatus?:"pending"|"submitted"|"awaiting_receipt";
  offloadState?:{quantity:number};
  reversalReason?:string;
  quantity?:number;
  reclassificationVoucherId?:number|null;
};
type Reservation = {reservationId:number;sackReference:string;supplierId:number;locationId:number;totalCost:string;factoryCompanyId:number};
const base="/api/retail/sack-intake";
const freshKey=()=>`sack-intake-${crypto.randomUUID()}`;
const fieldClass="h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function RetailSackManagementButton({companyId}:{companyId:number}) {
  const access=useSackOperatorAccess(companyId);
  const [open,setOpen]=useState(false);
  if (!access.intake) return null;
  return <>
    <Button variant="outline" className="h-11 gap-2" onClick={()=>setOpen(true)}>
      <Boxes className="h-4 w-4"/> Sack Management
    </Button>
    {open && <RetailSackManagement key={companyId} companyId={companyId} access={access} onClose={()=>setOpen(false)}/>}
  </>;
}

function RetailSackManagement({companyId,access,onClose}:{companyId:number;access:ReturnType<typeof useSackOperatorAccess>;onClose:()=>void}) {
  const {companies}=useCompany();
  const [source,setSource]=useState<"external"|"factory">("factory");
  const [supplier,setSupplier]=useState("");
  const [location,setLocation]=useState("");
  const [reference,setReference]=useState("");
  const [baleType,setBaleType]=useState("");
  const [articleCode,setArticleCode]=useState("");
  const [invoice,setInvoice]=useState("");
  const [date,setDate]=useState(localISODate);
  const [cost,setCost]=useState("");
  const [reservation,setReservation]=useState("");
  const [key,setKey]=useState(freshKey);
  const [selected,setSelected]=useState<number|null>(null);
  const [offset,setOffset]=useState(0);
  const [error,setError]=useState("");
  const [contentsBusy,setContentsBusy]=useState(false);
  const [offloadSack,setOffloadSack]=useState<number|null>(null);
  const active=access.intake;
  const list=useQuery<{rows:Intake[];nextOffset:number|null}>({
    queryKey:["retail-sack-intakes",companyId,offset],queryFn:()=>getJson(`${base}?limit=30&offset=${offset}`),enabled:active,
  });
  const reservations=useQuery<Reservation[]>({
    queryKey:["retail-sack-reservations",companyId],queryFn:()=>getJson(base+"/reservations"),enabled:active,
  });
  const suppliers=useQuery<SupplierOption[]>({
    queryKey:["retail-supplier-import-suppliers",companyId],queryFn:()=>getJson("/api/suppliers"),enabled:active,
  });
  const locations=useQuery<Location[]>({
    queryKey:["retail-locations",companyId],queryFn:()=>getJson("/api/locations"),enabled:active,
  });
  const detail=useQuery<Intake>({
    queryKey:["retail-sack-intake-detail",companyId,selected],queryFn:()=>getJson(base+"/"+selected),enabled:active&&selected!==null,
  });
  const factory=companies.find(c=>c.id===detail.data?.factoryCompanyId);
  const canPostReceipt=access.postReceipt&&(detail.data?.sourceType!=="factory"||canUseSackFactory(factory));
  const canReverse=access.financialApproval&&(detail.data?.sourceType!=="factory"||canUseSackFactory(factory,true));
  const postingReviewIsCurrent=useSackReviewGuard(companyId,canPostReceipt&&!detail.isFetching&&!detail.isError,detail.data);
  const reversalReviewIsCurrent=useSackReviewGuard(companyId,canReverse&&!detail.isFetching&&!detail.isError,detail.data);
  const reviewIsCurrent=useSackReviewGuard(companyId,active&&!detail.isFetching&&!detail.isError,detail.data);
  const save=useMutation<Intake>({
    mutationFn:async()=>{
      if(!active)throw new Error("Company changed; reopen Sack Management");
      const payload=source==="factory"?{sourceType:source,idempotencyKey:key,reservationId:Number(reservation)}:{
        sourceType:source,idempotencyKey:key,supplierId:Number(supplier),locationId:Number(location),
        ...(baleType.trim()?{baleType:baleType.trim()}:{}),...(articleCode.trim()?{articleCode:articleCode.trim()}:{}),
        sackReference:reference.trim(),invoiceReference:invoice.trim(),invoiceDate:date,totalCost:cost.trim(),currency:"USD",exchangeRate:"1",
      };
      return (await apiRequest("POST",base,payload)).json();
    },
    onSuccess:result=>{
      setError("");setSelected(result.operationId);setOffset(0);setKey(freshKey());
      setReference("");setBaleType("");setArticleCode("");setInvoice("");setCost("");setReservation("");
      void queryClient.invalidateQueries({queryKey:["retail-sack-intakes",companyId]});
      void queryClient.invalidateQueries({queryKey:["retail-sack-reservations",companyId]});
    },
    onError:e=>setError(e.message),
  });
  const discard=useMutation({
    mutationFn:async(record:Intake)=>{
      if(!active)throw new Error("Company changed; reopen Sack Management");
      return (await apiRequest("POST",`${base}/${record.operationId}/discard`,{expectedVersion:record.version})).json();
    },
    onSuccess:()=>{
      setError("");
      void queryClient.invalidateQueries({queryKey:["retail-sack-intakes",companyId]});
      void queryClient.invalidateQueries({queryKey:["retail-sack-intake-detail",companyId,selected]});
      void queryClient.invalidateQueries({queryKey:["retail-sack-reservations",companyId]});
    },
    onError:e=>setError(e.message),
  });
  const confirm=useMutation<Intake,Error,{record:Intake;mode:"receive"|"book"|"adopt"}>({
    mutationFn:async({record,mode})=>{
      if(!canPostReceipt)throw new Error("Receipt posting is unavailable");
      return (await apiRequest("POST",`${base}/${record.operationId}/confirm`,{
        expectedVersion:record.version,...(mode==="book"?{bookSourcePayable:true}:mode==="adopt"?
          {confirmExistingPayable:true,adoptPayableVoucherId:record.existingPayableVoucherId}:{confirmNewPayable:true}),
      })).json();
    },
    onSuccess:()=>{
      setError("");
      void queryClient.invalidateQueries({queryKey:["retail-sack-intakes",companyId]});
      void queryClient.invalidateQueries({queryKey:["retail-sack-intake-detail",companyId,selected]});
      void queryClient.invalidateQueries({queryKey:["/api/suppliers"]});
      void invalidateCompanyApiFamily(queryClient,"/api/daybook",companyId);
      void invalidateCompanyApiFamily(queryClient,"/api/vouchers",companyId);
    },
    onError:e=>setError(e.message),
  });
  const reverse=useMutation<Intake,Error,{record:Intake;reason:string}>({
    mutationFn:async({record,reason})=>{
      const reversible=record.status==="pending"||record.status==="submitted";
      if(!canReverse||!reversible||record.receiptKind!=="external"||!record.reversalAvailable)
        throw Error("Sack reversal is unavailable; reopen Sack Management");
      return (await apiRequest("POST",`${base}/${record.operationId}/reverse`,{
        expectedVersion:record.version,reason,confirmSupplierCredit:true,
        ...(record.status==="submitted"?{confirmStockRemoval:true}:{} )
      })).json();
    },
    onSuccess:async()=>{
      setError("");
      await Promise.all([
        queryClient.invalidateQueries({queryKey:["retail-sack-intakes",companyId]}),
        queryClient.invalidateQueries({queryKey:["retail-sack-intake-detail",companyId,selected]}),
        queryClient.invalidateQueries({queryKey:["retail-inventory-reconciliation",companyId]}),
        queryClient.invalidateQueries({queryKey:["retail-sack-location-inventory",companyId]}),
        queryClient.invalidateQueries({queryKey:["retail-sack-location-options",companyId]}),
        queryClient.invalidateQueries({queryKey:["retail-sack-offload-preview",companyId]}),
        queryClient.invalidateQueries({queryKey:["retail-sack-offload-history",companyId]}),
        queryClient.invalidateQueries({queryKey:["retail-products"]}),
        queryClient.invalidateQueries({queryKey:["retail-catalog-navigation"]}),
        queryClient.invalidateQueries({queryKey:["retail-catalog-facets"]}),
        queryClient.invalidateQueries({queryKey:["retail-pos-items"]}),
        queryClient.invalidateQueries({queryKey:["/api/suppliers"]}),
        invalidateCompanyApiFamily(queryClient,"/api/daybook",companyId),
        invalidateCompanyApiFamily(queryClient,"/api/vouchers",companyId)
      ]);
    },
    onError:e=>setError(e.message),
  });
  const supplierName=(id:number)=>{const match=suppliers.data?.find(s=>s.id===id);return match?.legalName||match?.name||`Supplier #${id}`;};
  const locationName=(id:number)=>locations.data?.find(l=>l.id===id)?.name||`Location #${id}`;
  const availableReservations=reservations.data?.filter(r=>canUseSackFactory(companies.find(c=>c.id===r.factoryCompanyId)));
  const chosen=availableReservations?.find(r=>String(r.reservationId)===reservation);
  const valid=active&&(source==="factory"?Boolean(chosen):Boolean(supplier&&location&&reference.trim()&&invoice.trim()&&date&&/^\d{1,14}(?:\.\d{1,6})?$/.test(cost.trim())));
  const disabled=save.isPending||discard.isPending||confirm.isPending||reverse.isPending||contentsBusy||offloadSack!==null||!active;
  return <Dialog open onOpenChange={value=>{if(!value&&!save.isPending&&!discard.isPending&&!confirm.isPending&&!reverse.isPending&&!contentsBusy&&offloadSack===null)onClose();}}>
    <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
      <DialogHeader><DialogTitle>Sack Management</DialogTitle>
        <DialogDescription>Register incoming sacks and reopen saved intakes. Drafts do not post stock or supplier balances.</DialogDescription>
      </DialogHeader>
      {!active?<p role="alert">Company changed. Close and reopen this window.</p>:<>
      <section className="space-y-3 rounded-lg border p-4">
        <h3 className="font-semibold">Import sack</h3>
        <div className="flex flex-wrap gap-2">
          <Button variant={source==="factory"?"default":"outline"} disabled={disabled} onClick={()=>setSource("factory")}>Factory dispatch</Button>
          <Button variant={source==="external"?"default":"outline"} disabled={disabled} onClick={()=>setSource("external")}>External supplier</Button>
        </div>
        {source==="factory"?<>
          <FactorySackIntakeLookup companyId={companyId} suppliers={suppliers.data??[]} locations={locations.data??[]} disabled={disabled} onReserved={id=>setReservation(String(id))}/>
          <label className="block text-sm">Reserved Factory bale
            <select className={fieldClass} value={reservation} disabled={disabled} onChange={e=>setReservation(e.target.value)}>
              <option value="">Select a reservation</option>
              {availableReservations?.map(r=><option key={r.reservationId} value={r.reservationId}>{r.sackReference} — USD {r.totalCost}</option>)}
            </select>
          </label>
          {reservations.isError&&<p role="alert">Could not load Factory reservations.</p>}
          {reservations.isSuccess&&!availableReservations?.length&&<p className="text-sm text-muted-foreground">No Factory reservations are available.</p>}
          {chosen&&<p className="text-sm">Supplier: {supplierName(chosen.supplierId)} · Receiving: {locationName(chosen.locationId)} · USD {chosen.totalCost}</p>}
        </>:<div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Supplier<select className={fieldClass} disabled={disabled} value={supplier} onChange={e=>setSupplier(e.target.value)}>
            <option value="">Select supplier</option>{suppliers.data?.map(s=><option value={s.id} key={s.id}>{s.legalName||s.name||s.code||s.id}</option>)}</select></label>
          <label className="text-sm">Receiving location<select className={fieldClass} disabled={disabled} value={location} onChange={e=>setLocation(e.target.value)}>
            <option value="">Select location</option>{locations.data?.filter(l=>l.active!==false).map(l=><option value={l.id} key={l.id}>{l.name}</option>)}</select></label>
          <label className="text-sm">Sack reference<Input value={reference} maxLength={100} disabled={disabled} onChange={e=>setReference(e.target.value)}/></label>
          <label className="text-sm">Supplier invoice reference<Input value={invoice} maxLength={100} disabled={disabled} onChange={e=>setInvoice(e.target.value)}/></label>
          <label className="text-sm">Receipt date<Input type="date" value={date} disabled={disabled} onChange={e=>setDate(e.target.value)}/></label>
          <label className="text-sm">Bale type (optional)<Input value={baleType} maxLength={240} disabled={disabled} onChange={e=>setBaleType(e.target.value)}/></label>
          <label className="text-sm">Article code (optional)<Input value={articleCode} maxLength={191} disabled={disabled} onChange={e=>setArticleCode(e.target.value)}/></label>
          <label className="text-sm">Total sack cost (USD)<Input inputMode="decimal" value={cost} disabled={disabled} onChange={e=>setCost(e.target.value)}/></label>
        </div>}
        <Button disabled={!valid||disabled} onClick={()=>save.mutate()}><Plus className="mr-2 h-4 w-4"/>{save.isPending?"Saving…":"Save intake draft"}</Button>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      </section>
      <section className="space-y-3 rounded-lg border p-4">
        <h3 className="font-semibold">Saved sacks</h3>
        {list.isLoading?<p>Loading…</p>:list.isError?<p role="alert">Could not load sacks. <Button variant="outline" onClick={()=>void list.refetch()}>Retry</Button></p>:
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr className="border-b"><th className="p-2">Reference</th><th>Status</th><th>Supplier</th><th>Location</th><th>Cost</th><th>Voucher</th></tr></thead>
          <tbody>{list.data?.rows.map(row=><tr key={row.operationId} className="border-b">
            <td className="p-2"><Button variant="ghost" className="h-auto p-0 underline" disabled={contentsBusy||offloadSack!==null} onClick={()=>setSelected(row.operationId)}>{row.sackReference}</Button></td>
            <td className="capitalize">{row.status.replaceAll("_"," ")}</td><td>{supplierName(row.supplierId)}</td><td>{locationName(row.locationId)}</td>
            <td>{row.currency} {row.totalCost}</td><td>{row.voucherId??"Not posted"}</td></tr>)}</tbody>
        </table>{list.isSuccess&&!list.data.rows.length&&<p className="p-3 text-muted-foreground">No sack intakes yet.</p>}</div>}
        <div className="flex gap-2"><Button variant="outline" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-30))}>Previous</Button>
          <Button variant="outline" disabled={list.data?.nextOffset==null} onClick={()=>setOffset(list.data?.nextOffset??0)}>Next</Button></div>
      </section>
      {selected!==null&&<section className="space-y-2 rounded-lg border p-4">
        <h3 className="font-semibold">Sack details</h3>
        {detail.isLoading?<p>Loading…</p>:detail.isError?<p role="alert">Could not reopen this sack.</p>:detail.data&&<>
          <p className="font-medium">{detail.data.sackReference} · {detail.data.status}</p>
          <p className="text-sm">{supplierName(detail.data.supplierId)} · {locationName(detail.data.locationId)} · {detail.data.currency} {detail.data.totalCost}</p>
          <p className="text-sm">Invoice date: {detail.data.invoiceDate} · Items: {detail.data.contents?.reduce((n,line)=>n+line.quantity,0)??0}</p>
          {(["pending","submitted"].includes(detail.data.status) || (detail.data.status==="reversed" && ["pending","submitted"].includes(detail.data.reversedFromStatus ?? "")))&&<RetailSackProfitabilityLink companyId={companyId} sackId={detail.data.operationId}/>}
          {detail.data.dispatchId&&<p className="text-sm">Factory dispatch #{detail.data.dispatchId} · Bale #{detail.data.baleId}</p>}
          {access.reconcile&&canUseSackFactory(factory)&&detail.data.sourceType==="factory"&&!["reversed","discarded"].includes(detail.data.status)&&<RetailSackFactoryReconciliation key={companyId+":"+detail.data.operationId} companyId={companyId} sackId={detail.data.operationId} version={detail.data.version} canApproveInFactory={canUseSackFactory(factory,true)} disabled={disabled||detail.isFetching}/> }
          {canReverse&&detail.data.sourceType==="factory"&&detail.data.reversalAvailable&&!["reversed","discarded"].includes(detail.data.status)&&<RetailSackTripCorrection key={companyId+":"+detail.data.operationId} companyId={companyId} sackId={detail.data.operationId} disabled={disabled||detail.isFetching}/>}
          {detail.data.tripCorrectionId&&<p>Factory trip correction #{detail.data.tripCorrectionId}</p>}
          <p className="text-sm text-muted-foreground">{detail.data.voucherId?`Accounting voucher #${detail.data.voucherId}`:"No supplier credit or inventory has been posted."}</p>
          {detail.data.status==="draft"&&!detail.data.existingPayableVoucherId&&<Button variant="outline" disabled={disabled} onClick={async()=>{
            const record=detail.data;
            if(record&&await confirmAction({title:"Discard this intake draft?",description:"No stock or payable will be changed. The Factory reservation remains available for a new draft.",confirmText:"Discard draft",tone:"warning"})&&reviewIsCurrent())discard.mutate(record);
          }}>{discard.isPending?"Discarding…":"Discard draft"}</Button>}
          {canPostReceipt&&["draft","awaiting_receipt"].includes(detail.data.status)&&<div className="flex flex-wrap gap-2">
            {detail.data.existingPayableVoucherId?<Button disabled={disabled||!detail.data.confirmationAvailable} onClick={async()=>{
              const record=detail.data!;
              if(await confirmAction({title:"Has this Factory sack arrived?",description:`Confirm physical receipt against original supplier voucher #${record.existingPayableVoucherId}. This will not credit the supplier again.`,confirmText:"Receive against voucher",tone:"warning"})&&postingReviewIsCurrent())confirm.mutate({record,mode:"adopt"});
            }}>Receive against voucher #{detail.data.existingPayableVoucherId}</Button>:<>
              <Button disabled={disabled||!detail.data.confirmationAvailable} onClick={async()=>{
                const record=detail.data!;
                if(await confirmAction({title:"Confirm pending sack?",description:"Confirm the supplier has not already been credited for this sack. This records the pending inventory asset and supplier payable. No sellable items are added.",confirmText:"Confirm receipt",tone:"warning"})&&postingReviewIsCurrent())confirm.mutate({record,mode:"receive"});
              }}>Confirm pending receipt</Button>
              {detail.data.sourceType==="factory"&&Number(detail.data.totalCost)>0&&<Button variant="outline" disabled={disabled||!detail.data.confirmationAvailable} onClick={async()=>{
                const record=detail.data!;
                if(await confirmAction({title:"Book the invoice before delivery?",description:`Book ${record.currency} ${record.totalCost} against this bale's original dispatch. The sack will remain awaiting physical receipt.`,confirmText:"Book supplier invoice",tone:"warning"})&&postingReviewIsCurrent())confirm.mutate({record,mode:"book"});
              }}>Book invoice before delivery</Button>}
            </>}
            {!detail.data.confirmationAvailable&&<p className="text-xs text-muted-foreground">Financial confirmation is disabled.</p>}
          </div>}
          {(detail.data.status==="draft"||detail.data.status==="pending")&&<RetailSackContents
            key={companyId+":"+detail.data.operationId} companyId={companyId} record={detail.data}
            disabled={save.isPending||discard.isPending||confirm.isPending||reverse.isPending||detail.isFetching||!active} onBusyChange={setContentsBusy}/>}
          {detail.data.status==="pending"&&<RetailSackSubmissionReview key={companyId+":"+detail.data.operationId+":"+detail.data.version}
            companyId={companyId} record={detail.data} canPost={access.postReceipt} disabled={disabled||detail.isFetching} onBusyChange={setContentsBusy}/>}
          {(detail.data.status==="pending"||detail.data.status==="submitted")&&detail.data.receiptKind==="external"&&canReverse&&<div className="rounded-md border p-3 space-y-2">
            <p className="text-sm font-medium">{detail.data.status==="submitted"?"Reverse submitted external sack":"Reverse unopened external sack"}</p>
            <p className="text-xs text-muted-foreground">All pieces must be on hand to reverse an unsettled receipt. Receive outstanding transfers and restock customer returns first. The reversal removes the pieces from their current locations and records the correcting journals.</p>
            <Button variant="outline" disabled={disabled||!detail.data.reversalAvailable||detail.isFetching} onClick={async()=>{
              const record=detail.data;if(!record)return;
              const reason=await promptText({title:"Reason for reversing this external sack",label:"Reversal reason",minLength:10,confirmText:"Review reversal"});
              if(!reason||reason.trim().length>1000)return;
              if(await confirmAction({title:record.status==="submitted"?"Remove this sack from its current locations?":"Reverse supplier credit and pending inventory?",description:record.status==="submitted"?"Confirm the supplier accepted the reversal and no payment or advance needs allocation. All pieces must be on hand. The system removes them from their current locations and reverses the related journals. Return and restock sold pieces first.":"Confirm the external supplier has accepted this unopened sack reversal and no payment or advance needs allocation.",confirmText:"Reverse receipt",tone:"warning"})&&reversalReviewIsCurrent())reverse.mutate({record,reason:reason.trim()});
            }}>{reverse.isPending?"Reversing…":detail.data.status==="submitted"?"Reverse submitted sack":"Reverse pending sack"}</Button>
            {!detail.data.reversalAvailable&&<p className="text-xs text-muted-foreground">Financial reversal is disabled pending integration verification.</p>}
          </div>}
          {detail.data.status==="reversed"&&<div className="rounded border p-3 text-sm">
            <strong>Reversed receipt retained for audit</strong>
            <p>Reversal voucher: {detail.data.reversalVoucherId??"None (zero cost)"}</p>
            {detail.data.reversedFromStatus==="submitted"&&<p>Submission reversal voucher: {detail.data.submissionReversalVoucherId??"None (zero cost)"}</p>}
            {detail.data.offloadReversalVoucherId&&<p>Stock distribution correction voucher: #{detail.data.offloadReversalVoucherId}</p>}
            <p>{detail.data.reversalReason}</p>
          </div>}
          {detail.data.status==="submitted"&&<p className="text-sm">Submitted to receiving inventory · {detail.data.quantity??0} pieces · Reclassification voucher #{detail.data.reclassificationVoucherId??"None (zero cost)"}. Original supplier credit preserved.</p>}
          {detail.data.status==="submitted"&&<Button variant="outline" disabled={disabled} onClick={()=>setOffloadSack(detail.data!.operationId)}>{access.offload?"Offload / movement history":"Movement history"}</Button>}
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}

        </>}
      </section>}
      </>}
    </DialogContent>
    {offloadSack!==null&&<RetailSackOffloadDialog key={companyId+":"+offloadSack} companyId={companyId} sackIds={[offloadSack]} locations={locations.data??[]} onClose={()=>setOffloadSack(null)}/>}
  </Dialog>;
}
