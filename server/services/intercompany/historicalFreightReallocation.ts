import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { intercompanyTradeRevisions, ledgerAccounts } from "@shared/schema";
import type { DatabaseOrTransaction, DbTransaction } from "../../db";
import { getPartyBalance } from "../accounting/balances/ledgerBalanceEngine";
import { cents } from "./tradeRevisionMath";
import { normalizeFreightCreditor, historicalFreightReallocation, sameFreightCreditor, type FreightCreditor } from "@shared/historicalFreightReallocation";
import type { TradeData } from "./tradeSyncLoadTradeTx";

export type HistoricalFreightPayerChange = { creditor: FreightCreditor; confirmedUnpaidFreight: true };
export async function lastEffectiveFreightTx(tx:DatabaseOrTransaction,tradeId:number) {
  const [row]=await tx.select({evidence:intercompanyTradeRevisions.evidence})
    .from(intercompanyTradeRevisions).where(and(eq(intercompanyTradeRevisions.tradeId,tradeId),
      eq(intercompanyTradeRevisions.state,"completed"),sql`${intercompanyTradeRevisions.evidence}#>>'{costAdjustment,version}'='3'`))
    .orderBy(desc(intercompanyTradeRevisions.revisionNumber)).limit(1);
  return row?normalizeFreightCreditor((row.evidence as {costAdjustment?:{payerAfter?:unknown}}).costAdjustment?.payerAfter):null;
}

export async function freightCreditorChoices(tx:DatabaseOrTransaction,tradeId:number,propertiesId:number) {
  const rows=await tx.select({id:ledgerAccounts.id,code:ledgerAccounts.code,name:ledgerAccounts.name})
    .from(ledgerAccounts).where(and(eq(ledgerAccounts.companyId,propertiesId),eq(ledgerAccounts.active,true),
      isNull(ledgerAccounts.deletedAt),sql`public.properties_freight_creditor_ok(${tradeId},${ledgerAccounts.id})`))
    .orderBy(ledgerAccounts.name,ledgerAccounts.id).limit(1001);
  if(rows.length>1000)throw new Error("Too many freight creditor choices; narrow the Properties liability accounts");
  return rows;
}

export async function assertFreightCreditorTx(tx:DbTransaction,tradeId:number,companyId:number,accountId:number){
  const [account]=await tx.select({id:ledgerAccounts.id}).from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id,accountId),eq(ledgerAccounts.companyId,companyId))).for("update");
  const verified=await tx.execute<{ok:boolean}>(sql`SELECT public.properties_freight_creditor_ok(${tradeId},${accountId}) AS ok`);
  if(!account||verified.rows[0]?.ok!==true)throw new Error("Select an eligible Properties freight liability, not cash or an intercompany control");
}

/** Creditor changes require explicit unpaid document evidence; don't move a
 * settled invoice or use an aggregate balance as proof of invoice settlement.
 * The aggregate check is an extra safeguard, not proof of the document. */
export async function prepareFreightReallocationTx(tx:DbTransaction,data:TradeData,before:FreightCreditor,requested:HistoricalFreightPayerChange|undefined,
  oldFreight:string,newFreight:string,totalDelta:string,postingDate:string) {
  const after=requested?normalizeFreightCreditor(requested.creditor):before;
  const result=historicalFreightReallocation({before,after,oldFreight,newFreight,totalDelta});
  const companyId=data.trade.sourceCompanyId;
  for(const accountId of [...new Set([before.accountId,after.accountId].filter((x):x is number=>x!==null))].sort((a,b)=>a-b))
    await assertFreightCreditorTx(tx,data.trade.id,companyId,accountId);
  if(result.changed){
    if(requested?.confirmedUnpaidFreight!==true)throw new Error("Confirm the full freight amount is still unpaid and supported by the reviewed document");
    if(cents(oldFreight).gt(0)){
      const query=before.payer==="supplier"?{companyId,kind:"supplier" as const,id:data.source[0].po.supplierId}:
        {companyId,kind:"ledger" as const,id:before.accountId};
      const balance=await getPartyBalance(tx,{...query,asOf:postingDate});
      const live=await getPartyBalance(tx,query);
      if(!balance||!live||balance.openingSideAssumed||live.openingSideAssumed||
        !cents(balance.closing).eq(balance.historicalBaseClosing)||!cents(live.closing).eq(live.historicalBaseClosing)||
        !cents(balance.closing).eq(live.closing)||cents(balance.closing).gt(cents(oldFreight).negated()))
        throw new Error("Original creditor's verified unpaid USD balance cannot cover the freight reclassification");
    }
  }
  return result;
}
