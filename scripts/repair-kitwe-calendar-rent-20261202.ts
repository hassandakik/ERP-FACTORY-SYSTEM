/**
 * One-time Zambia Kitwe rental reallocation. Default is read-only preflight.
 * Run only from an authorized ERP production maintenance shell:
 * npx tsx scripts/repair-kitwe-calendar-rent-20261202.ts
 * npx tsx scripts/repair-kitwe-calendar-rent-20261202.ts --apply --confirm=KITWE_52_53
 * Do not enable the service's calendar gate until apply and postchecks pass.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { loadCompanyRules } from "../server/services/company-rules/loadCompanyRules";
import { db, pool } from "../server/db";
import { propertyContracts, propertyMonthlyLedger, propertyPayments, propertyUnits, vouchers, voucherEntries } from "../shared/schema";
import { toMoney } from "../server/lib/money";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { companyClosedThroughTx } from "../server/services/accounting/voucherCorrection";
import { retireVouchersTx } from "../server/services/accounting/voucher-retirement/voucherRetirement";
import { postScheduledGroup } from "../server/services/rental/rentalPaymentPostingServicePostScheduledGroup";
import { hashGroupId } from "../server/services/rental/rentalPaymentPostingServiceTypes";
import { writeAuditEvent } from "../server/services/audit";
import { postKitweAccrualVerification } from "../server/services/rental/shared/accrual";
import { getDuePeriods, getRentalBillingDay, getRentalPeriodDueDate } from "../server/services/rental/rentalPeriodService";
import { runInCompanyPostingScope } from "../server/services/accounting/scheduledPostingScope";

const companyId = 19;
const date = "2026-12-02";
const actor = { userId: "system", username: "reviewed-kitwe-rent-correction-20261202" };
const apply = process.argv.includes("--apply");
const confirmed = process.argv.includes("--confirm=KITWE_52_53");
const verify = process.argv.includes("--verify");
const proveAccrual = process.argv.includes("--prove-accrual");
const validFlags = new Set(["--apply", "--confirm=KITWE_52_53", "--verify", "--prove-accrual"]);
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

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Payment = typeof propertyPayments.$inferSelect;
type Month = typeof propertyMonthlyLedger.$inferSelect;

async function verifyApplied(tx: Tx, t: (typeof targets)[number], paid: Payment[], months: Month[]) {
      const ids: number[]=[t.paymentVoucher,t.recognitionVoucher];
      const replacement=paid[0]?.voucherId;
      const rec=months[0]?.accrualVoucherId;
      check(replacement && rec && !ids.includes(replacement) && paid.length===2 && months.length===2 && paid.every((p,i)=>p.id===t.payments[i]&&p.postingStatus==="POSTED"&&p.voucherId===replacement&&p.paymentGroupId===t.group&&p.companyId===companyId&&p.contractId===t.id&&p.unitId===t.unit&&p.module==="ERP"&&p.ledgerRowId===t.ledger[i]&&p.forYear===2026&&p.forMonth===11+i&&p.paymentDate===date&&p.cashAccountId===4334&&p.currency===t.currency&&same(p.amount,i===0?t.half:t.rent)&&same(p.exchangeRate,t.rate)) && months.every((m,i)=>m.id===t.ledger[i]&&same(m.expectedAmount,i===0?t.half:t.rent)&&same(m.paidAmount,i===0?t.half:t.rent)&&m.accrualVoucherId===rec&&!m.usedPrepaidAccount&&m.usedAdvanceAccount),"replacement allocation or recognition not reconciled");
      const headers = await tx.select().from(vouchers).where(and(eq(vouchers.companyId,companyId),inArray(vouchers.id,[...ids,replacement,rec])));
      const payment = headers.find(v=>v.id===replacement);
      const journal = headers.find(v=>v.id===rec);
      check(replacement!==rec && !ids.includes(rec) && headers.length===4 &&
        ids.every(id=>headers.some(v=>v.id===id && v.deletedAt && v.voucherNumber.endsWith("~DEL"+id))) &&
        [payment,journal].every(v=>v && !v.deletedAt && !v.optional && !v.reversalOfVoucherId && v.currency===t.currency && v.voucherDate===date && same(v.totalAmount,t.cashUsd)) &&
        payment?.voucherType==="Payment" && journal?.voucherType==="Journal", "replacement header/retirement mismatch");
      const acknowledgements = (await tx.execute(sql`
        SELECT voucher_id, idempotency_key FROM accounting_posting_requests
        WHERE company_id=${companyId} AND source_type='rental-payment'
          AND source_id IN (${`19:${t.group}:payment`},${`19:${t.group}:advance-recognition`})
      `)).rows;
      check(acknowledgements.length===4 && [
        [replacement,`rental-payment:19:${t.group}:payment`],
        [rec,`rental-payment:19:${t.group}:advance-recognition`],
        [t.paymentVoucher,`rental-payment:19:${t.group}:payment#retired:${t.paymentVoucher}`],
        [t.recognitionVoucher,`rental-payment:19:${t.group}:advance-recognition#retired:${t.recognitionVoucher}`],
      ].every(([id,key])=>acknowledgements.some(r=>Number(r.voucher_id)===id&&r.idempotency_key===key)), "replacement source identity mismatch");
      const newLines=await tx.select().from(voucherEntries).where(and(eq(voucherEntries.companyId,companyId),inArray(voucherEntries.voucherId,[replacement,rec])));
      const fingerprint = [
        [replacement,4334,"0",t.total,"0",t.cashUsd],
        [replacement,4590,t.total,"0",t.cashUsd,"0"],
        [rec,4592,t.total,"0",t.cashUsd,"0"],
        [rec,4590,"0",t.total,"0",t.cashUsd],
      ] as const;
      check(newLines.length===4 && fingerprint.every(([v,a,nd,nc,bd,bc])=>newLines.some(e=>e.voucherId===v&&e.ledgerAccountId===a&&e.transactionCurrency===t.currency&&same(e.historicalExchangeRate,t.rate)&&same(e.transactionDebitAmount,nd)&&same(e.transactionCreditAmount,nc)&&same(e.debitAmount,bd)&&same(e.creditAmount,bc))), "replacement cash/expense/control verification failed");
      return {replacement,rec};
}

async function main() {
  await loadCompanyRules();
  check(process.argv.slice(2).every(flag=>validFlags.has(flag)) && new Set(process.argv.slice(2)).size===process.argv.slice(2).length &&
    apply===confirmed && Number(apply)+Number(verify)+Number(proveAccrual)<=1, "invalid or conflicting mode; apply requires exact confirmation");
  if (apply || verify || proveAccrual) process.env.KITWE_CALENDAR_RENT_20261202_RECONCILED = "true";
  const decisions = await runInCompanyPostingScope(companyId, () => db.transaction(async tx => {
    if (!apply) await tx.execute(sql`SET TRANSACTION READ ONLY`);
    await assertTransactionCompanyScope(tx, companyId);
    const identity = (await tx.execute(sql`SELECT current_database() db, name, company_type FROM companies WHERE id=19`)).rows[0];
    check(identity?.db === "erp_db_qscj_64lv_e7rz_8744_2lm3" && identity.name === "Zambia" && identity.company_type === "erp", "wrong database/company");
    const closed = await companyClosedThroughTx(tx, companyId);
    if (apply) check(!closed || closed < "2026-11-15", "rental allocation or payment period is closed");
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
    let initialDisposition: "original" | "repaired" | undefined;
    const requireSameDisposition = (next: "original" | "repaired") => {
      check(!initialDisposition || initialDisposition===next, "mixed original and repaired state");
      initialDisposition=next;
    };
    for (const t of targets) {
      const [contract] = await tx.select().from(propertyContracts).where(and(eq(propertyContracts.id,t.id),eq(propertyContracts.companyId,companyId)));
      const [unit] = await tx.select().from(propertyUnits).where(and(eq(propertyUnits.id,t.unit),eq(propertyUnits.companyId,companyId)));
      check(contract && contract.module==="ERP" && contract.status==="ACTIVE" && !contract.isInternal && contract.linkedCompanyId==null && contract.unitId===t.unit && contract.startDate==="2026-11-15" && contract.currency===t.currency && same(contract.rentalAmount,t.rent), "contract changed " + t.id);
      check(unit && unit.active && unit.module==="ERP" && unit.unitType==="SHOP" && unit.locationGroup==="KITWE" && unit.unitNumber===t.name, "unit changed " + t.id);
      const months=await tx.select().from(propertyMonthlyLedger).where(and(eq(propertyMonthlyLedger.companyId,companyId),eq(propertyMonthlyLedger.contractId,t.id))).orderBy(propertyMonthlyLedger.year,propertyMonthlyLedger.month);
      const paid=await tx.select().from(propertyPayments).where(and(eq(propertyPayments.companyId,companyId),eq(propertyPayments.contractId,t.id))).orderBy(propertyPayments.id);
      const historicalMonths = months.filter(m=>m.year===2026 && (m.month===11 || m.month===12));
      const historicalPaid = paid.filter(p=>p.forYear===2026 && (p.forMonth===11 || p.forMonth===12));
      if (historicalPaid[0]?.voucherId !== t.paymentVoucher) {
        requireSameDisposition("repaired");
        const {replacement,rec} = await verifyApplied(tx,t,historicalPaid,historicalMonths);
        result.push({contract:t.id,mode:"VERIFIED",november:t.half,december:t.rent,total:t.total,outstanding:0,prepaid:0,replacement,recognition:rec});
        continue;
      }
      requireSameDisposition("original");
      check(months.length===2 && paid.length===2, "new or missing monthly/payment rows " + t.id);
      check(!verify && !proveAccrual, "repair not yet applied");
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
      const {replacement,rec}=await verifyApplied(tx,t,after,afterMonths);
      await writeAuditEvent({userId:actor.userId,username:actor.username,companyId,action:"update",tableName:"property_contracts",recordId:t.id,recordIdentifier:"kitwe-calendar-month-reallocation",changes:{monthlyRows:{old:months,new:afterMonths},paymentAllocations:{old:paid,new:after},vouchers:{old:ids,new:[replacement,rec]}}},tx);
      result.push({contract:t.id,mode:"APPLIED",november:t.half,december:t.rent,total:t.total,outstanding:0,prepaid:0,replacement,recognition:rec});
    }
    return result;
  }), "kitwe-calendar-month-reallocation");
  if (verify || proveAccrual) {
    for (const t of targets) {
      const day=getRentalBillingDay("2026-11-15",t.id);
      const due=getDuePeriods("2026-11-15",day,date,t.id);
      check(day===1 && due.length===2 && due[0].dueDate==="2026-11-15" &&
        due[1].dueDate==="2026-12-01" && getRentalPeriodDueDate(2027,1,day,t.id)==="2027-01-01","billing calendar mismatch");
    }
  }
  if (proveAccrual) {
    const pass = await runInCompanyPostingScope(companyId, () => postKitweAccrualVerification(date));
    check(pass.accrued===0,"unexpected Kitwe accrual");
    return {decisions,accrual:pass};
  }
  return decisions;
}
main().then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>pool.end());
