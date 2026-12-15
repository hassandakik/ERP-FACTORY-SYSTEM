// Extracted from ./OffloadDialogModel.ts: request builders for the offload mutation.
import type { MutableRefObject } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { API } from "@/lib/api/endpoints";
import type { LinkedContainerTrade } from "@/pages/containers/types";
import type { AdditionalCharge, SpSetupAccountOption } from "./offloadDialogTypes";

export type OffloadReceiptKeyRef = MutableRefObject<{ fingerprint: string; key: string } | null>;

type LocalChargeKind = "duties" | "transport" | "additional";

export interface LinkedOffloadReceiptInput {
  linkedTrade: LinkedContainerTrade;
  canSubmitLinkedReceipt: boolean;
  correcting: boolean;
  correctionAction: "replace" | "reverse";
  receiptId: number | undefined;
  offloadDate: string;
  correctionReason: string;
  confirmedLocalChargeCorrection: boolean;
  localChargeEvidence: string;
  inventoryAccountId: number | null | undefined;
  locationId: number | null;
  localChargesAllowed: boolean;
  duties: string;
  dutiesAccountId: string;
  transportFees: string;
  transportAccountId: string;
  additionalCharges: AdditionalCharge[];
  containerNumber: string;
  receiptKey: OffloadReceiptKeyRef;
}

function requestKeyFor(receiptKey: OffloadReceiptKeyRef, payload: object): string {
  const fingerprint = JSON.stringify(payload);
  if (receiptKey.current?.fingerprint !== fingerprint) receiptKey.current = { fingerprint, key: crypto.randomUUID() };
  return receiptKey.current.key;
}

export async function submitLinkedOffloadReceipt(input: LinkedOffloadReceiptInput) {
  const { linkedTrade, correcting, correctionAction, receiptId, offloadDate, receiptKey } = input;
  if (!input.canSubmitLinkedReceipt) throw new Error("Confirm the receipt or correction evidence");
  if (correcting && correctionAction === "reverse") {
    const payload = {
      action: "reverse",
      expectedVersion: linkedTrade.version,
      receiptId,
      postingDate: offloadDate,
      reason: input.correctionReason.trim(),
      confirmedLocalChargeCorrection: input.confirmedLocalChargeCorrection,
      localChargeEvidence: input.localChargeEvidence.trim(),
    };
    const requestKey = requestKeyFor(receiptKey, payload);
    return await (
      await apiRequest(
        "POST",
        API.intercompanyContainerTrading.lifecycle.path + "/" + linkedTrade.id + "/receive",
        { ...payload, requestKey },
        false,
        180000
      )
    ).json();
  }
  const { inventoryAccountId, locationId } = input;
  if (!inventoryAccountId || !locationId)
    throw new Error("Select a verified receiving warehouse and inventory account");
  const localCharges: {
    kind: LocalChargeKind;
    description: string;
    amount: string;
    creditAccountId: number;
  }[] = [];
  const addLocalCharge = (kind: LocalChargeKind, description: string, raw: string, account: string) => {
    const amount = raw.trim() || "0";
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || amount.length > 20)
      throw new Error("Enter a nonnegative local USD amount with at most two decimals");
    if (Number(amount) === 0) return;
    if (!input.localChargesAllowed) throw new Error("Local charges require a supported destination receipt");
    if (!description.trim() || !/^\d+$/.test(account) || !Number.isSafeInteger(Number(account)) || Number(account) <= 0)
      throw new Error("Select an account and description for every nonzero charge");
    localCharges.push({ kind, description: description.trim(), amount, creditAccountId: Number(account) });
  };
  addLocalCharge("duties", "Duties", input.duties, input.dutiesAccountId);
  addLocalCharge("transport", "Transport fees", input.transportFees, input.transportAccountId);
  for (const c of input.additionalCharges) addLocalCharge("additional", c.description, c.amount, c.ledgerAccountId);
  // The operator's Offload Container submission is the confirmation.
  // Record its actual source, not a fabricated delivery reference.
  const replacement = {
    locationId,
    inventoryAccountId,
    arrivalEvidence: "Receipt confirmed by Offload Container submission",
    confirmPhysicalArrival: true as const,
    confirmNoAdditionalUnpostedCharges: true as const,
    allowStockVariance: true,
    ...(localCharges.length ? { localCharges } : {}),
  };
  const payload = correcting
    ? {
        action: "replace",
        expectedVersion: linkedTrade.version,
        receiptId,
        postingDate: offloadDate,
        reason: input.correctionReason.trim(),
        confirmedLocalChargeCorrection: input.confirmedLocalChargeCorrection,
        localChargeEvidence: input.localChargeEvidence.trim(),
        replacement,
      }
    : {
        expectedVersion: linkedTrade.version,
        postingDate: offloadDate,
        reason: "Container offload submitted: " + input.containerNumber,
        ...replacement,
      };
  const requestKey = requestKeyFor(receiptKey, payload);
  const response = await apiRequest(
    "POST",
    API.intercompanyContainerTrading.lifecycle.path + "/" + linkedTrade.id + "/receive",
    { ...payload, requestKey },
    false,
    180000
  );
  return await response.json();
}

export interface SpOffloadInput {
  containerId: number;
  locationId: number | null;
  offloadDate: string;
  spDutiesAmount: string;
  spDutiesMethod: "prepaid_expenses" | "parent_agent";
  spDutiesAgentId: string;
  spTransportAmount: string;
  spTransportMethod: "prepaid_expenses" | "parent_agent";
  spTransportAgentId: string;
  spPrepaidExpAcct: SpSetupAccountOption | undefined;
  spHadiIcAcct: SpSetupAccountOption | undefined;
}

export async function submitSpOffload(input: SpOffloadInput) {
  const { spDutiesMethod, spTransportMethod, spPrepaidExpAcct, spHadiIcAcct } = input;
  const dutiesAmt = parseFloat(input.spDutiesAmount || "0");
  const transportAmt = parseFloat(input.spTransportAmount || "0");

  if (dutiesAmt > 0 && spDutiesMethod === "parent_agent" && !input.spDutiesAgentId) {
    throw new Error("Please select an agent for duties");
  }
  if (transportAmt > 0 && spTransportMethod === "parent_agent" && !input.spTransportAgentId) {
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
      parentAgentAccountId: parseInt(input.spDutiesAgentId),
    });
  }
  if (transportAmt > 0 && spTransportMethod === "parent_agent") {
    agentChargeLines.push({
      description: "Transport",
      amountUsd: transportAmt,
      parentAgentAccountId: parseInt(input.spTransportAgentId),
    });
  }

  const response = await factoryApiRequest("POST", `${API.containers.list.path}/${input.containerId}/offload`, {
    locationId: input.locationId,
    offloadDate: input.offloadDate,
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
}

export interface ErpOffloadInput {
  containerId: number;
  locationId: number | null;
  offloadDate: string;
  duties: string;
  dutiesAccountId: string;
  transportFees: string;
  transportAccountId: string;
  additionalCharges: AdditionalCharge[];
}

export async function submitErpOffload(input: ErpOffloadInput) {
  const { duties, dutiesAccountId, transportFees, transportAccountId, additionalCharges } = input;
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

  const response = await factoryApiRequest("POST", `${API.containers.list.path}/${input.containerId}/offload`, {
    locationId: input.locationId,
    offloadDate: input.offloadDate,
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

/** True for `base` itself, its sub-paths and its query-string variants (vouchers and daybook lists). */
function isPathOrBelow(key: string, base: string) {
  return key === base || key.startsWith(`${base}/`) || key.startsWith(`${base}?`);
}

export function invalidateOffloadQueries(containerId: number) {
  void queryClient.invalidateQueries({ queryKey: [API.containers.list.path] });
  void queryClient.invalidateQueries({ queryKey: [API.containers.active.path] });
  void queryClient.invalidateQueries({ queryKey: [API.containers.otwItems.path] });
  void queryClient.invalidateQueries({ queryKey: [API.intercompanyContainerTrading.lifecycle.path] });
  void queryClient.invalidateQueries({ queryKey: [`${API.containers.list.path}/${containerId}`] });
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return (
        typeof key === "string" &&
        (key.startsWith(`${API.stockItems.list.path}/`) ||
          isPathOrBelow(key, API.vouchers.root.path) ||
          isPathOrBelow(key, API.daybook.root.path))
      );
    },
  });
  void queryClient.invalidateQueries({ queryKey: [API.stats.netProfit.path] });
}
