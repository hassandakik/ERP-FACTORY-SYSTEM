import { hasCommittedHistoricalLifecycleAuthority } from "./committedHistoricalLifecycleAuthority";
import { and,eq,lte,gte,sql } from "drizzle-orm";
import { fiscalPeriodClosures,ledgerAccounts } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { CLOSED_PERIOD_LOCK_NAMESPACE } from "../../accounting/closedPeriodGuard";
import { getInventoryCutover } from "../../accounting/perpetualInventory/cutover";
import type { TradeData } from "../tradeSyncLoadTradeTx";

/** A periodic receipt is a stock-subledger movement only. Never post a fake
 * inventory/GIT journal to satisfy an older table's required voucher field. */
export async function assertHistoricalReceiptAccountingTx(tx:DbTransaction,data:TradeData,day:string){
  if((process.env.NODE_ENV!=="test"&&!hasCommittedHistoricalLifecycleAuthority(tx,data.trade.id))||data.originKind!=="historical-po"||!data.historicalReceiptBasis)
    throw new Error("Historical receipt accounting is rehearsal-only");
  const companyId=data.trade.destinationCompanyId;
  const basis=data.historicalReceiptBasis;
  const basisAccountId=basis.mode==="git"?data.policy.destinationGitAccountId:basis.accountId;
  if(!basisAccountId||!data.destination.po.voucherId||!data.policy.destinationSupplierId)
    throw new Error("Historical destination posting evidence missing");
  await assertTransactionCompanyScope(tx,companyId);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${CLOSED_PERIOD_LOCK_NAMESPACE},${companyId})`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('gl_inventory_cutover'),${companyId})`);
  if(basis.mode==="historical-periodic"&&await getInventoryCutover(tx,companyId))
    throw new Error("Inventory accounting basis changed since historical conversion");
  const [closed]=await tx.select({id:fiscalPeriodClosures.id}).from(fiscalPeriodClosures)
    .where(and(eq(fiscalPeriodClosures.companyId,companyId),eq(fiscalPeriodClosures.status,"CLOSED"),
      lte(fiscalPeriodClosures.periodStartDate,day),gte(fiscalPeriodClosures.periodEndDate,day))).limit(1);
  if(closed)throw new Error("Historical destination receipt date is in a closed fiscal period");
  const [account]=await tx.select().from(ledgerAccounts).where(and(eq(ledgerAccounts.id,basisAccountId),eq(ledgerAccounts.companyId,companyId))).for("update");
  if(!account||!account.active||account.deletedAt||
     (basis.mode==="historical-periodic"&&(account.code!=="PURCHASES"||!/expense|cost/i.test(account.accountType))))
    throw new Error("Original destination accounting basis account changed");
  const result=await tx.execute<{ok:boolean}>(sql`SELECT public.properties_historical_cost_chain_ok(${data.trade.id},${day}::date,${data.imported.confirmedLandedCost??"0"}::numeric) AS ok`);
  if(result.rows[0]?.ok!==true)throw new Error("Historical destination purchase and adjustment chain do not reconcile as of this date");
  return basis.mode;
}
