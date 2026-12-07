import { and,eq,lte,gte,sql } from "drizzle-orm";
import { fiscalPeriodClosures,ledgerAccounts,vouchers,voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { CLOSED_PERIOD_LOCK_NAMESPACE } from "../accounting/closedPeriodGuard";
import { getInventoryCutover } from "../accounting/perpetualInventory/cutover";
import { cents } from "./tradeRevisionMath";
import type { TradeData } from "./tradeSyncLoadTradeTx";

/** A periodic receipt is a stock-subledger movement only. Never post a fake
 * inventory/GIT journal to satisfy an older table's required voucher field. */
export async function assertHistoricalReceiptAccountingTx(tx:DbTransaction,data:TradeData,day:string){
  if(process.env.NODE_ENV!=="test"||data.originKind!=="historical-po"||!data.historicalReceiptBasis)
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
  const [voucher]=await tx.select().from(vouchers)
    .where(and(eq(vouchers.companyId,companyId),eq(vouchers.id,data.destination.po.voucherId))).for("update");
  const value=cents(data.imported.confirmedLandedCost??"0");
  if(!voucher||voucher.deletedAt||voucher.optional||voucher.reversalOfVoucherId||voucher.voucherType!=="Purchase"||
    voucher.currency!=="USD"||(voucher.effectiveDate??voucher.voucherDate)>day||
    !cents(voucher.totalAmount).eq(value)||!value.gt(0))
    throw new Error("Historical linked destination purchase changed or is not yet posted");
  const [reversal]=await tx.select({id:vouchers.id}).from(vouchers)
    .where(and(eq(vouchers.companyId,companyId),eq(vouchers.reversalOfVoucherId,voucher.id),eq(vouchers.optional,false),sql`${vouchers.deletedAt} IS NULL`)).limit(1);
  if(reversal)throw new Error("Historical linked destination purchase was reversed");
  const entries=await tx.select().from(voucherEntries).where(and(eq(voucherEntries.companyId,companyId),eq(voucherEntries.voucherId,voucher.id))).for("update");
  const onlyTarget=(e:typeof entries[number])=>[e.ledgerAccountId,e.supplierId,e.bankAccountId,e.fixedAssetId,e.employeeId,e.customerId,e.factorySupplierId].filter(id=>id!==null).length===1;
  if(entries.length!==2||entries.some(e=>!onlyTarget(e))||
    !entries.some(e=>e.ledgerAccountId===basisAccountId&&cents(e.debitAmount??"0").eq(value)&&cents(e.creditAmount??"0").isZero())||
    !entries.some(e=>e.supplierId===data.policy.destinationSupplierId&&cents(e.creditAmount??"0").eq(value)&&cents(e.debitAmount??"0").isZero()))
    throw new Error("Historical destination purchase no longer proves its recorded accounting basis");
  return basis.mode;
}
