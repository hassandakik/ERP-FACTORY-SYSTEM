// Extracted from ./OffloadDialog.tsx: state, queries and handlers for OffloadDialog.
import { useMutation,useQuery } from "@tanstack/react-query";
import { useEffect,useRef,useState } from "react";
import { apiRequest,queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { AdditionalCharge } from "./offloadDialogTypes";
import type { OffloadDialogProps } from "./OffloadDialog";
import { useOffloadDialogFormState } from "./useOffloadDialogFormState";
import { API } from "@/lib/api/endpoints";
import { isLinkedLocalChargeCreditAccount } from "@shared/linkedLocalChargeAccounts";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { useOffloadReviewDraft } from "./useOffloadReviewDraft";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { captureOfflineWriteForSignedInUser } from "@/lib/offline/browserCapture";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";

export function useOffloadDialogModel({
  open,
  onOpenChange,
  containerId,
  containerNumber,
  totalBales,
  linkedTrade:providedTrade,
}: {
  open: OffloadDialogProps["open"];
  onOpenChange: OffloadDialogProps["onOpenChange"];
  containerId: OffloadDialogProps["containerId"];
  containerNumber: OffloadDialogProps["containerNumber"];
  totalBales: OffloadDialogProps["totalBales"];
  linkedTrade?:OffloadDialogProps["linkedTrade"];
}) {
  const offloadDialogFormState = useOffloadDialogFormState(open, containerId);
  const {
    recordChanges,
    setLocation,
    toast,
    isSpCompany,
    locationId,
    setLocationId,
    offloadDate,
    setOffloadDate,
    duties,
    setDuties,
    dutiesAccountId,
    setDutiesAccountId,
    transportFees,
    setTransportFees,
    transportAccountId,
    setTransportAccountId,
    additionalCharges,
    setAdditionalCharges,
    spDutiesAmount,
    setSpDutiesAmount,
    spDutiesMethod,
    setSpDutiesMethod,
    spDutiesAgentId,
    setSpDutiesAgentId,
    spTransportAmount,
    setSpTransportAmount,
    spTransportMethod,
    setSpTransportMethod,
    spTransportAgentId,
    setSpTransportAgentId,
    locations,
    ledgerAccounts,
    spStatusData,
    parentAgents,
    containerData,
  } = offloadDialogFormState;

  const linkedTrade=providedTrade??containerData?.linkedTrade;
  // A suspended receipt is restored first; only an active receipt can be corrected.
  const correcting=!!(linkedTrade?.received&&!linkedTrade.received.suspended&&linkedTrade.correctionAvailable&&linkedTrade.destinationView);
  const localChargesAllowed = !!linkedTrade?.destinationView && (
    (linkedTrade.originKind === "excel" && !linkedTrade.received) ||
    (linkedTrade.originKind === "historical-po" && (!linkedTrade.received || correcting))
  );
  const [correctionAction,setCorrectionAction]=useState<"replace"|"reverse">("replace");
  const [correctionReason,setCorrectionReason]=useState("");
  const [localChargeEvidence,setLocalChargeEvidence]=useState("");
  const [confirmedLocalChargeCorrection,setConfirmedLocalChargeCorrection]=useState(false);
  const receipt=linkedTrade?.received;
  const receiptId=receipt?.id;
  const initialized=useRef<number|null>(null);
  useEffect(()=>{
    if(!open){initialized.current=null;return;}
    if(!correcting||!receipt||initialized.current===receipt.id)return;
    initialized.current=receipt.id;
    setCorrectionAction("replace");setCorrectionReason("");setLocalChargeEvidence("");setConfirmedLocalChargeCorrection(false);
    setLocationId(receipt.locationId);
    const charges=receipt.localCharges??[];
    const duties=charges.find(c=>c.kind==="duties"),transport=charges.find(c=>c.kind==="transport");
    setDuties(duties?.amount??"0");setDutiesAccountId(duties?String(duties.creditAccountId):"");
    setTransportFees(transport?.amount??"0");setTransportAccountId(transport?String(transport.creditAccountId):"");
    setAdditionalCharges(charges.filter(c=>c.kind==="additional").map((c,i)=>({id:"existing-"+i,description:c.description,amount:c.amount,ledgerAccountId:String(c.creditAccountId)})));
  },[open,correcting,receipt,receiptId,setLocationId,setDuties,setDutiesAccountId,setTransportFees,setTransportAccountId,setAdditionalCharges]);
  const receiptKey=useRef<{fingerprint:string;key:string}|null>(null);
  useEffect(()=>{if(open){receiptKey.current=null;}},[open,containerId]);
  const optionsUrl="/api/intercompany-container-trading/lifecycle/"+linkedTrade?.id+"/receiving-options";
  const receivingOptions=useQuery<{tradeId:number;destinationCompanyId:number;locations:{id:number;name:string}[];inventoryAccountId:number|null;inventoryAccountStatus:string}>({
    queryKey:[optionsUrl,linkedTrade?.destinationCompanyId],enabled:open&&!!linkedTrade&&(!linkedTrade.received||correcting)&&linkedTrade.destinationView,
    queryFn:async()=>await (await apiRequest("GET",optionsUrl)).json(),retry:false,
  });
  const canSubmitReplacement=!!(linkedTrade?.destinationView&&(!linkedTrade.received||correcting)&&
    receivingOptions.data?.inventoryAccountStatus==="ready"&&receivingOptions.data.inventoryAccountId&&receivingOptions.data.tradeId===linkedTrade.id&&
    receivingOptions.data.destinationCompanyId===linkedTrade.destinationCompanyId&&receivingOptions.data.locations.some(l=>l.id===locationId));
  const canSubmitLinkedReceipt=!linkedTrade||(correcting?correctionReason.trim().length>=3&&confirmedLocalChargeCorrection&&localChargeEvidence.trim().length>=8&&(correctionAction==="reverse"||canSubmitReplacement):canSubmitReplacement);

  // A linked receipt's local charge credits the account that paid it (cash,
  // bank, agent Loans, payable); expense/purchase ledgers are refused server-side.
  const chargeAccounts=linkedTrade
    ?ledgerAccounts.filter(a=>isLinkedLocalChargeCreditAccount(a,[receivingOptions.data?.inventoryAccountId]))
    :ledgerAccounts;
  // ── Derived SP accounts ───────────────────────────────────────────────────
  const spPrepaidExpAcct = (spStatusData?.spAccounts || []).find(
    (a: { subType: string }) => a.subType === "sp_prepaid_expenses"
  );
  const spHadiIcAcct = (spStatusData?.spAccounts || []).find(
    (a: { subType: string }) => a.subType === "sp_hadi_intercompany"
  );

  // ── Charge calculations ───────────────────────────────────────────────────
  let poChargesTotal = 0;
  if (containerData?.charges && Array.isArray(containerData.charges)) {
    containerData.charges.forEach((charge) => {
      const amount = parseFloat(String(charge.amount ?? "0"));
      if (amount > 0) poChargesTotal += amount;
    });
  }

  if(linkedTrade&&containerData?.container?.chargesTotal!=null)poChargesTotal=Number(containerData.container.chargesTotal);

  const erpManualCharges =
    parseFloat(duties || "0") +
    parseFloat(transportFees || "0") +
    additionalCharges.reduce((sum, charge) => sum + parseFloat(String(charge.amount ?? "0")), 0);

  const spManualCharges = parseFloat(spDutiesAmount || "0") + parseFloat(spTransportAmount || "0");

  const manualCharges = isSpCompany ? spManualCharges : erpManualCharges;
  const totalCharges = manualCharges + poChargesTotal;
  const additionalCostPerBale = totalBales > 0 ? totalCharges / totalBales : 0;

  // ── ERP handlers ──────────────────────────────────────────────────────────
  const handleAddCharge = () => {
    setAdditionalCharges([
      ...additionalCharges,
      { id: Date.now().toString(), description: "", amount: "0", ledgerAccountId: "" },
    ]);
  };

  const handleRemoveCharge = (id: string) => {
    setAdditionalCharges(additionalCharges.filter((c) => c.id !== id));
  };

  const handleUpdateCharge = (id: string, field: keyof AdditionalCharge, value: string) => {
    setAdditionalCharges(additionalCharges.map((c) => (c.id === id ? { ...c, [field]: value } : c)));
  };

  const { isOnline } = useConnectivity();
  const offline = OFFLINE_MODE_ENABLED && !isOnline;
  const user = queryClient.getQueryData<{ role?: string; currentRole?: string }>([API.auth.me.path]);
  const receivingFingerprint = containerData?.offlineReceivingFingerprint;
  const canQueueOffload = Boolean(OFFLINE_MODE_ENABLED && recordChanges.allowed && !isSpCompany && !linkedTrade &&
    containerData?.container?.id === containerId && containerData.container.status === "OTW" &&
    containerData.container.companyId === captureCompanyReadSnapshot().companyId &&
    receivingFingerprint && /^[a-f0-9]{64}$/.test(receivingFingerprint) &&
    hasRolePermission(user?.currentRole ?? user?.role, "system.admin"));
  const reviewDraft = useOffloadReviewDraft({
    open, containerId, eligible: recordChanges.allowed && !isSpCompany && !linkedTrade &&
      containerData?.container?.id === containerId && containerData?.container?.status === "OTW",
    values: { locationId, offloadDate, duties, dutiesAccountId, transportFees, transportAccountId, additionalCharges },
    restore: (draft) => {
      setLocationId(draft.locationId); setOffloadDate(draft.offloadDate);
      setDuties(draft.duties); setDutiesAccountId(draft.dutiesAccountId);
      setTransportFees(draft.transportFees); setTransportAccountId(draft.transportAccountId);
      setAdditionalCharges(draft.additionalCharges);
    },
    toast,
  });

  // ── Mutation ──────────────────────────────────────────────────────────────
  const offloadMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (OFFLINE_MODE_ENABLED && isKnownOffline()) {
        if (!canQueueOffload || !locationId || !receivingFingerprint) throw new Error("This receipt needs live verification. Save a draft instead.");
        return captureOfflineWriteForSignedInUser(user, "POST", "/api/offline/queue/container-offload", {
          containerId, locationId, offloadDate, receivingFingerprint,
          duties: duties.trim() || "0", dutiesAccountId: Number(duties) > 0 ? Number(dutiesAccountId) : null,
          transportFees: transportFees.trim() || "0", transportAccountId: Number(transportFees) > 0 ? Number(transportAccountId) : null,
          additionalCharges: additionalCharges.filter(c => c.amount.trim() !== "" && Number(c.amount) !== 0).map(c => ({
            description: c.description, amount: c.amount.trim(), ledgerAccountId: Number(c.ledgerAccountId),
          })),
        });
      }
      await reviewDraft.assertLiveReceiving();
      if (!locationId&&!(correcting&&correctionAction==="reverse")) throw new Error("Please select a location");
      if(linkedTrade){
        if(!canSubmitLinkedReceipt)throw new Error("Confirm the receipt or correction evidence");
        if(correcting&&correctionAction==="reverse"){
          const payload={action:"reverse",expectedVersion:linkedTrade.version,receiptId:receiptId!,postingDate:offloadDate,
            reason:correctionReason.trim(),confirmedLocalChargeCorrection,localChargeEvidence:localChargeEvidence.trim()};
          const fingerprint=JSON.stringify(payload);
          if(receiptKey.current?.fingerprint!==fingerprint)receiptKey.current={fingerprint,key:crypto.randomUUID()};
          return await (await apiRequest("POST",API.intercompanyContainerTrading.lifecycle.path+"/"+linkedTrade.id+"/receive",{...payload,requestKey:receiptKey.current.key},false,180000)).json();
        }
        if(!receivingOptions.data?.inventoryAccountId||!locationId)throw new Error("Select a verified receiving warehouse and inventory account");
        const localCharges: {kind:"duties"|"transport"|"additional";description:string;amount:string;creditAccountId:number}[]=[];
        const addLocalCharge=(kind:"duties"|"transport"|"additional",description:string,raw:string,account:string)=>{
          const amount=raw.trim()||"0";
          if(!/^\d+(?:\.\d{1,2})?$/.test(amount)||amount.length>20)throw new Error("Enter a nonnegative local USD amount with at most two decimals");
          if(Number(amount)===0)return;
          if(!localChargesAllowed)throw new Error("Local charges require a supported destination receipt");
          if(!description.trim()||!/^\d+$/.test(account)||!Number.isSafeInteger(Number(account))||Number(account)<=0)
            throw new Error("Select an account and description for every nonzero charge");
          localCharges.push({kind,description:description.trim(),amount,creditAccountId:Number(account)});
        };
        addLocalCharge("duties","Duties",duties,dutiesAccountId);
        addLocalCharge("transport","Transport fees",transportFees,transportAccountId);
        for(const c of additionalCharges)addLocalCharge("additional",c.description,c.amount,c.ledgerAccountId);
        // The operator's Offload Container submission is the confirmation.
        // Record its actual source, not a fabricated delivery reference.
        const replacement={locationId,inventoryAccountId:receivingOptions.data.inventoryAccountId,
          arrivalEvidence:"Receipt confirmed by Offload Container submission",confirmPhysicalArrival:true as const,
          confirmNoAdditionalUnpostedCharges:true as const,allowStockVariance:true,...(localCharges.length?{localCharges}:{})};
        const payload=correcting?{action:"replace",expectedVersion:linkedTrade.version,receiptId:receiptId!,postingDate:offloadDate,
          reason:correctionReason.trim(),confirmedLocalChargeCorrection,localChargeEvidence:localChargeEvidence.trim(),replacement}:
          {expectedVersion:linkedTrade.version,postingDate:offloadDate,reason:"Container offload submitted: "+containerNumber,...replacement};
        const fingerprint=JSON.stringify(payload);
        if(receiptKey.current?.fingerprint!==fingerprint)receiptKey.current={fingerprint,key:crypto.randomUUID()};
        const response=await apiRequest("POST","/api/intercompany-container-trading/lifecycle/"+linkedTrade.id+"/receive",{...payload,requestKey:receiptKey.current.key},false,180000);
        return await response.json();
      }

      if (isSpCompany) {
        const dutiesAmt = parseFloat(spDutiesAmount || "0");
        const transportAmt = parseFloat(spTransportAmount || "0");

        if (dutiesAmt > 0 && spDutiesMethod === "parent_agent" && !spDutiesAgentId) {
          throw new Error("Please select an agent for duties");
        }
        if (transportAmt > 0 && spTransportMethod === "parent_agent" && !spTransportAgentId) {
          throw new Error("Please select an agent for transport");
        }
        if (!spPrepaidExpAcct) throw new Error("SP Prepaid Expenses account not found. Run SP Setup first.");
        if (!spHadiIcAcct) throw new Error("SP Intercompany account not found. Run SP Setup first.");

        const resolvedDutiesAccountId =
          dutiesAmt > 0 ? (spDutiesMethod === "prepaid_expenses" ? spPrepaidExpAcct.id : spHadiIcAcct.id) : null;
        const resolvedTransportAccountId =
          transportAmt > 0 ? (spTransportMethod === "prepaid_expenses" ? spPrepaidExpAcct.id : spHadiIcAcct.id) : null;

        const agentChargeLines = [];
        if (dutiesAmt > 0 && spDutiesMethod === "parent_agent") {
          agentChargeLines.push({
            description: "Duties",
            amountUsd: dutiesAmt,
            parentAgentAccountId: parseInt(spDutiesAgentId),
          });
        }
        if (transportAmt > 0 && spTransportMethod === "parent_agent") {
          agentChargeLines.push({
            description: "Transport",
            amountUsd: transportAmt,
            parentAgentAccountId: parseInt(spTransportAgentId),
          });
        }

        const response = await factoryApiRequest("POST", `/api/containers/${containerId}/offload`, {
          locationId,
          offloadDate,
          duties: String(dutiesAmt),
          dutiesAccountId: resolvedDutiesAccountId,
          officeCharges: "0",
          officeChargesAccountId: null,
          officeChargesCashAccountId: null,
          transferCharges: "0",
          transportFees: String(transportAmt),
          transportAccountId: resolvedTransportAccountId,
          additionalCharges: [],
          inventoryCostCorrections: [],
          agentChargeLines,
        });
        return await response.json();
      } else {
        if (parseFloat(duties) > 0 && !dutiesAccountId) {
          throw new Error("Please select an account for duties");
        }
        if (parseFloat(transportFees) > 0 && !transportAccountId) {
          throw new Error("Please select an account for transport fees");
        }
        for (const charge of additionalCharges) {
          if (parseFloat(charge.amount) > 0) {
            if (!charge.description) throw new Error("Please provide a description for all additional charges");
            if (!charge.ledgerAccountId) throw new Error("Please select an account for all additional charges");
          }
        }

        const response = await factoryApiRequest("POST", `/api/containers/${containerId}/offload`, {
          locationId,
          offloadDate,
          duties,
          dutiesAccountId: dutiesAccountId ? parseInt(dutiesAccountId) : null,
          officeCharges: "0",
          officeChargesAccountId: null,
          officeChargesCashAccountId: null,
          transferCharges: "0",
          transportFees,
          transportAccountId: transportAccountId ? parseInt(transportAccountId) : null,
          additionalCharges: additionalCharges
            .filter((c) => parseFloat(c.amount) > 0)
            .map((c) => ({
              description: c.description,
              amount: parseFloat(c.amount),
              ledgerAccountId: parseInt(c.ledgerAccountId),
            })),
          inventoryCostCorrections: [],
          agentChargeLines: [],
        });
        return await response.json();
      }
    },
    onSuccess: () => {
      void reviewDraft.clearAfterPosting();
      queryClient.invalidateQueries({ queryKey: [API.containers.list.path] });
      queryClient.invalidateQueries({ queryKey: ["/api/containers/active"] });
      queryClient.invalidateQueries({ queryKey: ["/api/containers/otw-items"] });
      queryClient.invalidateQueries({ queryKey: ["/api/intercompany-container-trading/lifecycle"] });
      queryClient.invalidateQueries({ queryKey: [`/api/containers/${containerId}`] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return typeof key === "string" && (key.startsWith("/api/stock-items/") || /^\/api\/(vouchers|daybook)([/?]|$)/.test(key));
        },
      });
      queryClient.invalidateQueries({ queryKey: ["/api/stats/net-profit"] });
      toast({
        title: correcting?"Linked offload corrected":"Container offloaded successfully",
        description: correcting?(correctionAction==="reverse"?"Original receipt compensated; container returned to OTW.":"Original receipt compensated and replacement posted."):`Container ${containerNumber} has been offloaded to the selected location.`,
      });
      onOpenChange(false);
      setLocation("/containers");
    },
    onError: (error: Error) => {
      if (error.name === "OfflineQueued") {
        void reviewDraft.clearAfterPosting();
        onOpenChange(false);
        return;
      }
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Offload failed", description: error.message, variant: "destructive" });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordChanges.allowed) return;
    if(!canSubmitLinkedReceipt || reviewDraft.busy) return;
    if (OFFLINE_MODE_ENABLED && isKnownOffline() && !canQueueOffload) {
      toast({ title: "Not posted", description: "Use Save offline draft and reconnect to post the receipt.", variant: "destructive" });
      return;
    }
    offloadMutation.mutate();
  };

  return {
    linkedTrade,correcting,correctionAction,setCorrectionAction,correctionReason,setCorrectionReason,localChargeEvidence,setLocalChargeEvidence,confirmedLocalChargeCorrection,setConfirmedLocalChargeCorrection,localChargesAllowed,receivingOptions,canSubmitLinkedReceipt,
    recordChanges,
    isSpCompany,
    locationId,
    setLocationId,
    offloadDate,
    setOffloadDate,
    duties,
    setDuties,
    dutiesAccountId,
    setDutiesAccountId,
    transportFees,
    setTransportFees,
    transportAccountId,
    setTransportAccountId,
    additionalCharges,
    spDutiesAmount,
    setSpDutiesAmount,
    spDutiesMethod,
    setSpDutiesMethod,
    spDutiesAgentId,
    setSpDutiesAgentId,
    spTransportAmount,
    setSpTransportAmount,
    spTransportMethod,
    setSpTransportMethod,
    spTransportAgentId,
    setSpTransportAgentId,
    locations,
    ledgerAccounts,
    chargeAccounts,
    parentAgents,
    spPrepaidExpAcct,
    poChargesTotal,
    manualCharges,
    totalCharges,
    additionalCostPerBale,
    handleAddCharge,
    handleRemoveCharge,
    handleUpdateCharge,
    offloadMutation,
    reviewDraft,
    offline,
    canQueueOffload,
    handleSubmit,
  };
}

export type OffloadDialogModel = ReturnType<typeof useOffloadDialogModel>;
