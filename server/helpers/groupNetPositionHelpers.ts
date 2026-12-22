// Extracted from ./groupNetPosition.ts
import { round2 } from "../netPositionHelper";
import type { NetPositionLineItem, NetPositionSnapshot } from "./calculateNetPositionAsOf";
import { type IntercompanyAccount } from "./groupIntercompany";
import {
  asRecord,
  runNetProfitPipeline,
  type NetProfitRequest,
  type NetProfitResponse,
} from "./runWithGroupCompanyScope";

function accountValue(account: unknown): number {
  return round2(Number(asRecord(account).value ?? 0) || 0);
}

function toLineItem(account: unknown, side: "forUs" | "onUs"): NetPositionLineItem {
  const row = asRecord(account);
  return {
    label: String(row.name ?? row.label ?? "Unnamed"),
    value: round2(Number(row.value ?? 0) || 0),
    category: String(row.category ?? "Other"),
    side,
  };
}

interface ErpNetPositionWithIntercompany extends NetPositionSnapshot {
  /** Signed values (What We Have positive) of the intercompany accounts removed from the lines, by id. */
  removedIntercompany: Map<number, number>;
  removedSupplierIntercompany: Map<number, number>;
}

export async function calculateErpNetPosition(
  companyId: number,
  asOfDate: string,
  useCurrentSnapshot: boolean,
  intercompanyIds: ReadonlySet<number>,
  supplierIntercompanyIds:ReadonlySet<number>=new Set()
): Promise<ErpNetPositionWithIntercompany> {
  let responseBody: unknown = null;
  let statusCode = 200;

  const req: NetProfitRequest = {
    method: "GET",
    path: "/api/stats/net-profit",
    session: { currentCompanyId: companyId },
    query: useCurrentSnapshot ? {} : { toDate: asOfDate },
  };
  const response: NetProfitResponse = {
    status(code: number) {
      statusCode = code;
      return response;
    },
    json(body: unknown) {
      responseBody = body;
      return response;
    },
  };
  await runNetProfitPipeline(req, response);
  const body = asRecord(responseBody);
  if (statusCode >= 400 || Object.keys(body).length === 0) {
    throw new Error(String(body.message ?? `ERP Net Position failed with status ${statusCode}`));
  }
  const forUs = asRecord(body.forUs);
  const onUs = asRecord(body.onUs);
  const resolveBodyUsTotalTotal = () => Number(body.forUsTotal ?? forUs.total ?? 0) || 0;
  const rawForUsTotal = round2(resolveBodyUsTotalTotal());
  const resolveRawOnUsTotal = () => round2(Number(body.onUsTotal ?? onUs.total ?? 0) || 0);
  const rawOnUsTotal = resolveRawOnUsTotal();
  const rawForUsAccounts = Array.isArray(forUs.accounts) ? forUs.accounts : [];
  const rawOnUsAccounts = Array.isArray(onUs.accounts) ? onUs.accounts : [];
  // Intercompany accounts are taken out of the company's lines by id and
  // eliminated in pairs at group level (owner decision 1); nothing is removed
  // by name or code.
  const isIntercompany = (account: unknown) => {
    const row = asRecord(account);
    if(row.partyKind==="supplier")return Number.isSafeInteger(Number(row.partyId))&&supplierIntercompanyIds.has(Number(row.partyId));
    const id = Number(row.id);
    return row.bankAccountId == null && row.partyKind!=="supplier"&&Number.isInteger(id) && intercompanyIds.has(id);
  };
  const removedIntercompany=new Map<number,number>(),removedSupplierIntercompany=new Map<number,number>();
  for(const [accounts,sign] of [[rawForUsAccounts,1],[rawOnUsAccounts,-1]] as const)for(const account of accounts.filter(isIntercompany)){
    const row=asRecord(account),supplier=row.partyKind==="supplier",map=supplier?removedSupplierIntercompany:removedIntercompany;
    const resolveSupplierPartyIdId = () => supplier?row.partyId:row.id;
    const id=Number(resolveSupplierPartyIdId());
    map.set(id,round2((map.get(id)??0)+sign*accountValue(account)));
  }
  const excludedForUsTotal = round2(
    rawForUsAccounts.filter(isIntercompany).reduce((sum, account) => sum + accountValue(account), 0)
  );
  const excludedOnUsTotal = round2(
    rawOnUsAccounts.filter(isIntercompany).reduce((sum, account) => sum + accountValue(account), 0)
  );
  const forUsAccounts = rawForUsAccounts.filter((account) => !isIntercompany(account));
  const onUsAccounts = rawOnUsAccounts.filter((account) => !isIntercompany(account));
  const forUsTotal = round2(rawForUsTotal - excludedForUsTotal);
  const onUsTotal = round2(rawOnUsTotal - excludedOnUsTotal);
  const netPosition = round2(forUsTotal - onUsTotal);

  return {
    forUsTotal,
    onUsTotal,
    netPosition,
    netPositionLabel: netPosition >= 0 ? "We have more than we owe" : "We owe more than we have",
    forUsLines: forUsAccounts.map((account) => toLineItem(account, "forUs")),
    onUsLines: onUsAccounts.map((account) => toLineItem(account, "onUs")),
    removedIntercompany,removedSupplierIntercompany,
  };
}

export interface IntercompanyValue extends IntercompanyAccount {
  /** Signed, What We Have positive. */
  value: number;
}
