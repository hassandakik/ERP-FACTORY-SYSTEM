/**
 * One-time Zambia Kitwe rental reallocation. Default is read-only preflight.
 * Run only from an authorized ERP production maintenance shell:
 * npx tsx scripts/repair-kitwe-calendar-rent-20261202.ts
 * npx tsx scripts/repair-kitwe-calendar-rent-20261202.ts --apply --confirm=KITWE_52_53
 * Do not enable the service's calendar gate until apply and postchecks pass.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, pool } from "../server/db";
import { propertyContracts, propertyMonthlyLedger, propertyPayments, propertyUnits, vouchers, voucherEntries } from "../shared/schema";
import { toMoney, sumMoney } from "../server/lib/money";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { companyClosedThroughTx } from "../server/services/accounting/voucherCorrection";
import { retireVouchersTx } from "../server/services/accounting/voucherRetirement";
import { postScheduledGroup } from "../server/services/rental/rentalPaymentPostingServicePostScheduledGroup";
import { hashGroupId } from "../server/services/rental/rentalPaymentPostingServiceTypes";
import { writeAuditEvent } from "../server/services/audit";

const companyId = 19;
const date = "2026-12-02";
const actor = { userId: "system", username: "reviewed-kitwe-rent-correction-20261202" };
const apply = process.argv.includes("--apply");
const confirmed = process.argv.includes("--confirm=KITWE_52_53");
const targets = [
  { id:52, unit:80, name:"KITWE HOUSE", currency:"ZMW", rate:"21.5", rent:"13000", half:"6500", total:"19500", ledger:[932361,932364], payments:[543,544], paymentVoucher:18964, recognitionVoucher:18965, group:"PG2-5f215f51d50c6797964a35ffead67bdb-9468098ac10c05fd904e", cashUsd:"906.98", fullUsd:"604.65", halfUsd:"302.33" },
  { id:53, unit:81, name:"KITWE SHOP", currency:"USD", rate:"1", rent:"2100", half:"1050", total:"3150", ledger:[932362,932366], payments:[545,546], paymentVoucher:18966, recognitionVoucher:18967, group:"PG2-050535e7cd8da73e05f3a5cfa8644257-c95b1aebc7c8c75f07c5", cashUsd:"3150", fullUsd:"2100", halfUsd:"1050" }
] as const;
function check(ok: unknown, detail: string): asserts ok {
  if (!ok) throw new Error("KITWE_REPAIR_REFUSED: " + detail);
}
function same(a: string | number | null | undefined, b: string | number) {
  return a != null && toMoney(a).eq(b);
}

async function main() {
  check(apply === confirmed, "apply requires the exact confirmation; preflight must not include confirmation");
  if (apply) process.env.KITWE_CALENDAR_RENT_20261202_RECONCILED = "true";
  return db.transaction(async tx => {
    if (!apply) await tx.execute(sql`SET TRANSACTION READ ONLY`);
    await assertTransactionCompanyScope(tx, companyId);
    const identity = (await tx.execute(sql`SELECT current_database() db, name, company_type FROM companies WHERE id=19`)).rows[0];
    check(identity?.db === "erp_db_qscj_64lv_e7rz_8744_2lm3" && identity.name === "Zambia" && identity.company_type === "erp", "wrong database/company");
    const closed = await companyClosedThroughTx(tx, companyId);
    check(!closed || closed < date, "payment accounting period closed");
    if (apply) {
      for (const t of targets) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"rental-contract:19:" + t.id}))`);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${hashGroupId(t.group)})`);
      }
      await tx.execute(sql`SELECT id FROM property_contracts WHERE company_id=19 AND id IN (52,53) ORDER BY id FOR UPDATE`);
      await tx.execute(sql`SELECT id FROM property_monthly_ledger WHERE company_id=19 AND contract_id IN (52,53) ORDER BY id FOR UPDATE`);
      await tx.execute(sql`SELECT id FROM property_payments WHERE company_id=19 AND contract_id IN (52,53) ORDER BY id FOR UPDATE`);
      await tx.execute(sql`SELECT id FROM vouchers WHERE company_id=19 AND id IN (18964,18965,18966,18967) ORDER BY id FOR UPDATE`);
      await tx.execute(sql`SELECT id FROM voucher_entries WHERE company_id=19 AND voucher_id IN (18964,18965,18966,18967) ORDER BY id FOR UPDATE`);
    }
    const accounts = (await tx.execute(sql`SELECT id,name FROM ledger_accounts WHERE company_id=19 AND deleted_at IS NULL AND active=true AND id IN (4334,4590,4591,4592)`)).rows;
    check(accounts.length===4 && [[4334,"KITWE CASH"],[4590,"Advance Rent Paid"],[4591,"Prepaid Rent"],[4592,"Rent Expense - ERP Shops"]].every(([id,name])=>accounts.some(a=>Number(a.id)===id&&a.name===name)), "account identities changed");
    const result = [];
    for (const t of targets) {
      const [contract] = await tx.select().from(propertyContracts).where(and(eq(propertyContracts.id,t.id),eq(propertyContracts.companyId,companyId)));
      const [unit] = await tx.select().from(propertyUnits).where(and(eq(propertyUnits.id,t.unit),eq(propertyUnits.companyId,companyId)));
      check(contract && contract.module==="ERP" && contract.status==="ACTIVE" && !contract.isInternal && contract.linkedCompanyId==null && contract.unitId===t.unit && contract.startDate==="2026-11-15" && contract.currency===t.currency && same(contract.rentalAmount,t.rent), "contract changed " + t.id);
      check(unit && unit.active && unit.module==="ERP" && unit.unitType==="SHOP" && unit.locationGroup==="KITWE" && unit.unitNumber===t.name, "unit changed " + t.id);
      const months=await tx.select().from(propertyMonthlyLedger).where(and(eq(propertyMonthlyLedger.companyId,companyId),eq(propertyMonthlyLedger.contractId,t.id))).orderBy(propertyMonthlyLedger.year,propertyMonthlyLedger.month);
      const paid=await tx.select().from(propertyPayments).where(and(eq(propertyPayments.companyId,companyId),eq(propertyPayments.contractId,t.id))).orderBy(propertyPayments.id);
      check(months.length===2 && paid.length===2, "new or missing monthly/payment rows " + t.id);
      for(let i=0;i<2;i++){
        const m=months[i], p=paid[i];
        check(m.id===t.ledger[i] && m.module==="ERP" && m.unitId===t.unit && m.year===2026 && m.month===11+i && m.notes==null && same(m.expectedAmount,i===0?t.rent:0) && same(m.paidAmount,i===0?t.rent:t.half) && m.accrualVoucherId===(i===0?t.recognitionVoucher:null) && m.usedAdvanceAccount===(i===0) && m.usedPrepaidAccount===(i===1), "monthly evidence changed " + m.id);
        check(p.id===t.payments[i] && p.module==="ERP" && p.unitId===t.unit && p.ledgerRowId===m.id && p.forYear===2026 && p.forMonth===m.month && p.postingStatus==="POSTED" && p.paymentDate===date && p.cashAccountId===4334 && p.voucherId===t.paymentVoucher && p.paymentGroupId===t.group && p.currency===t.currency && same(p.exchangeRate,t.rate) && same(p.amount,i===0?t.rent:t.half), "payment evidence changed " + p.id);
      }
      const ids=[t.paymentVoucher,t.recognitionVoucher];
      const headers=await tx.select().from(vouchers).where(and(eq(vouchers.companyId,companyId),inArray(vouchers.id,ids))).orderBy(vouchers.id);
      check(headers.length===2 && headers.every(v=>!v.deletedAt&&!v.optional&&!v.reversalOfVoucherId&&v.voucherDate===date&&v.currency===t.currency), "voucher header changed");
      check(headers[0].voucherType==="Payment" && headers[1].voucherType==="Journal" && same(headers[0].totalAmount,t.cashUsd)&&same(headers[1].totalAmount,t.fullUsd), "voucher totals changed");
      const related=(await tx.execute(sql`SELECT id FROM vouchers WHERE company_id=19 AND deleted_at IS NULL AND reversal_of_voucher_id IN (${ids[0]},${ids[1]})`)).rows;
      check(!related.length,"source voucher reversed");
      const sources=(await tx.execute(sql`SELECT voucher_id,source_type,source_id FROM accounting_posting_requests WHERE company_id=19 AND voucher_id IN (${ids[0]},${ids[1]}) ORDER BY voucher_id`)).rows;
      check(sources.length===2 && sources.every((r,i)=>Number(r.voucher_id)===ids[i]&&r.source_type==="rental-payment"&&r.source_id===`19:${t.group}:${i===0?"payment":"advance-recognition"}`),"posting source changed");
      const transfers=(await tx.execute(sql`SELECT id FROM inter_company_transfers WHERE source_payment_id IN (${t.payments[0]},${t.payments[1]})`)).rows;
      check(!transfers.length,"linked transfers require separate review");
      const outside=(await tx.execute(sql`SELECT id FROM property_payments WHERE voucher_id IN (${ids[0]},${ids[1]}) AND id NOT IN (${t.payments[0]},${t.payments[1]})`)).rows;
      check(!outside.length,"outside payment reference");
      const lines=await tx.select().from(voucherEntries).where(and(eq(voucherEntries.companyId,companyId),inArray(voucherEntries.voucherId,ids)));
      const fingerprint=[
        [t.paymentVoucher,4334,"0",t.total,"0",t.cashUsd],
        [t.paymentVoucher,4590,t.rent,"0",t.fullUsd,"0"],
        [t.paymentVoucher,4591,t.half,"0",t.halfUsd,"0"],
        [t.recognitionVoucher,4592,t.rent,"0",t.fullUsd,"0"],
        [t.recognitionVoucher,4590,"0",t.rent,"0",t.fullUsd]
      ] as const;
      check(lines.length===5 && fingerprint.every(([v,a,nd,nc,bd,bc])=>lines.some(e=>e.voucherId===v&&e.ledgerAccountId===a&&e.transactionCurrency===t.currency&&same(e.historicalExchangeRate,t.rate)&&same(e.transactionDebitAmount,nd)&&same(e.transactionCreditAmount,nc)&&same(e.debitAmount,bd)&&same(e.creditAmount,bc))),"original voucher lines changed");
      if (!apply) { result.push({contract:t.id,mode:"PREFLIGHT",november:t.half,december:t.rent,total:t.total}); continue; }

      // Use the application's audited retirement + normal rental posting engine.
      // Retain the original allocation IDs, request identity, cash date and rate.
      const retired=await retireVouchersTx(tx,{companyId,voucherIds:ids,reason:"kitwe-calendar-month-reallocation",actor});
      check(retired.length===2,"expected two retired source vouchers");
      for(let i=0;i<2;i++){
        const amount=i===0?t.half:t.rent;
        await tx.update(propertyMonthlyLedger).set({expectedAmount:amount,paidAmount:"0",accrualVoucherId:null,usedAdvanceAccount:false,usedPrepaidAccount:false}).where(eq(propertyMonthlyLedger.id,months[i].id));
        await tx.update(propertyPayments).set({amount,postingStatus:"SCHEDULED",voucherId:null,postedAt:null}).where(eq(propertyPayments.id,paid[i].id));
      }
      check(await postScheduledGroup(companyId,companyId,"ERP",contract,unit,t.group,date,date,4334,t.currency,t.rate,null,"Rent Expense - ERP Shops","Rent Income - ERP",false,{actor,trigger:"kitwe-calendar-month-reallocation"},tx),"replacement group not posted");
      const after=await tx.select().from(propertyPayments).where(and(eq(propertyPayments.companyId,companyId),eq(propertyPayments.contractId,t.id))).orderBy(propertyPayments.id);
      const afterMonths=await tx.select().from(propertyMonthlyLedger).where(and(eq(propertyMonthlyLedger.companyId,companyId),eq(propertyMonthlyLedger.contractId,t.id))).orderBy(propertyMonthlyLedger.year,propertyMonthlyLedger.month);
      const replacement=after[0]?.voucherId;
      const rec=afterMonths[0]?.accrualVoucherId;
      check(replacement && rec && !ids.includes(replacement as never) && after.length===2 && afterMonths.length===2 && after.every((p,i)=>p.id===t.payments[i]&&p.postingStatus==="POSTED"&&p.voucherId===replacement&&p.paymentGroupId===t.group&&same(p.amount,i===0?t.half:t.rent)&&same(p.exchangeRate,t.rate)) && afterMonths.every((m,i)=>m.id===t.ledger[i]&&same(m.expectedAmount,i===0?t.half:t.rent)&&same(m.paidAmount,i===0?t.half:t.rent)&&m.accrualVoucherId===rec&&!m.usedPrepaidAccount&&m.usedAdvanceAccount),"replacement allocation or recognition not reconciled");
      const newLines=await tx.select().from(voucherEntries).where(and(eq(voucherEntries.companyId,companyId),inArray(voucherEntries.voucherId,[replacement,rec])));
      const cash=newLines.filter(e=>e.ledgerAccountId===4334);
      const expense=newLines.filter(e=>e.ledgerAccountId===4592);
      const advance=newLines.filter(e=>e.ledgerAccountId===4590);
      check(cash.length===1&&same(cash[0].creditAmount,t.cashUsd)&&same(cash[0].transactionCreditAmount,t.total)&&same(cash[0].historicalExchangeRate,t.rate)&&expense.length===1&&same(expense[0].debitAmount,t.cashUsd)&&same(expense[0].transactionDebitAmount,t.total)&&advance.length===2&&sumMoney(advance.map(e=>e.debitAmount)).eq(sumMoney(advance.map(e=>e.creditAmount)))&&newLines.length===4,"replacement cash/expense/control verification failed");
      await writeAuditEvent({userId:actor.userId,username:actor.username,companyId,action:"update",tableName:"property_contracts",recordId:t.id,recordIdentifier:"kitwe-calendar-month-reallocation",changes:{monthlyRows:{old:months,new:afterMonths},paymentAllocations:{old:paid,new:after},vouchers:{old:ids,new:[replacement,rec]}}},tx);
      result.push({contract:t.id,mode:"APPLIED",november:t.half,december:t.rent,total:t.total,outstanding:0,prepaid:0,replacement,recognition:rec});
    }
    return result;
  });
}
main().then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>pool.end());
