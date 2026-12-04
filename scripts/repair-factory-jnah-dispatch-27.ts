/** One-time reviewed repair, from an authorized ERP maintenance shell. Defaults to read-only. */
import { sql } from "drizzle-orm";
import { db, pool, type DbTransaction } from "../server/db";
import { toMoney } from "../server/lib/money";
import { runInCompanyPostingScope } from "../server/services/accounting/scheduledPostingScope";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { loadDispatchTripFinancialSource } from "../server/services/factory/dispatchTripFinancialSource";
import { amendJnahSource, jnah27 as target } from "../server/services/factory/jnahDispatch27PriceAmendment";
import { lockTripOrder, readCharges, readFinancial, rows, writeAudit } from "../server/services/factory/assertHardenedFinancialSchemaTx";
import { postDispatchTripFinancialTx, reverseDispatchTripFinancialTx } from "../server/services/factory/dispatchTripFinancialPosting";
import { tripChargeFingerprint } from "../server/routes/factory/customer-orders/loadingDispatchFinancialChargeModel";

const scope = {companyId:target.companyId,orderId:target.orderId,dispatchId:target.dispatchId,
  userId:"system",username:"reviewed-factory-jnah-dispatch-27"};
const reason = "Correct six zero-priced Factory bales against the verified existing Jnah purchase PO-2024-0116553; preserve its PO, offload, and payable.";
const fromBalance = "149339.00";
const toBalance = "149859.00";

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error("JNAH27_AMENDMENT_REFUSED: " + reason);
}

async function factoryBalance(tx: DbTransaction) {
  const [b] = await rows(tx,sql`
    SELECT coalesce(sum(coalesce(e.base_debit_amount,e.debit_amount)-coalesce(e.base_credit_amount,e.credit_amount)),0)::text AS amount
      FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
     WHERE v.company_id=12 AND v.deleted_at IS NULL AND coalesce(v.optional,false)=false
       AND (e.ledger_account_id=2680 OR e.customer_id=41)
  `);
  return toMoney(String(b.amount)).toFixed(2);
}

async function siblingSnapshot(tx: DbTransaction) {
  const [sibling] = await rows(tx,sql`
    SELECT to_jsonb(f)::text AS financial,
           (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id)::text
              FROM factory_dispatch_trip_postings p
             WHERE p.company_id=f.company_id AND p.financial_id=f.id) AS postings
      FROM factory_dispatch_trip_financials f
     WHERE f.company_id=12 AND f.order_id=259 AND f.dispatch_id=26
       AND f.id=11 AND f.status='POSTED' AND f.posting_revision=1 AND f.customer_total=4043.85
  `);
  check(sibling,"sibling Dispatch #26 no longer matches the reviewed posting");
  return JSON.stringify(sibling);
}

async function verifyJnahReadOnly() {
  return runInCompanyPostingScope(17,()=>db.transaction(async tx=>{
    await tx.execute(sql`SET TRANSACTION READ ONLY`);
    await assertTransactionCompanyScope(tx,17);
    const [p] = await rows(tx, sql`
      SELECT p.id FROM purchase_orders p JOIN containers c ON c.id=p.container_id AND c.company_id=p.company_id
        JOIN vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
       WHERE p.company_id=17 AND p.id=766 AND p.supplier_id=28 AND p.po_number='PO-2024-0116553'
         AND p.currency='USD' AND p.items_total=4088 AND c.id=745 AND c.status='OFFLOADED'
         AND c.deleted_at IS NULL AND c.grand_total=4846.85
         AND v.id=19036 AND v.deleted_at IS NULL AND v.total_amount=4846.85
    `);
    check(p, "Jnah PO, offload, or voucher changed");
    const purchaseLines = await rows(tx,sql`
      SELECT i.code,li.quantity::text,li.rate::text
        FROM po_line_items li JOIN purchase_orders p ON p.id=li.po_id AND p.company_id=17
        JOIN stock_items i ON i.id=li.stock_item_id AND i.company_id=p.company_id
       WHERE p.id=766 AND i.code IN ('HMD10778','HMD11098','HMD12002','HMD12100','HMD12587')
    `);
    const counts=new Map<string,number>();
    for(const t of target.prices) counts.set(t.code,(counts.get(t.code)??0)+1);
    check(purchaseLines.length===counts.size && [...counts].every(([code,qty])=>{
      const actual=purchaseLines.filter(l=>l.code===code);
      return actual.length===1 && toMoney(String(actual[0].quantity)).eq(qty) &&
        toMoney(String(actual[0].rate)).eq(target.prices.find(p=>p.code===code)!.price);
    }), "Jnah PO rates or quantities changed");
    const [balance] = await rows(tx,sql`
      SELECT coalesce(sum(coalesce(e.base_credit_amount,e.credit_amount)-coalesce(e.base_debit_amount,e.debit_amount)),0)::text AS amount
        FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
       WHERE e.company_id=17 AND e.supplier_id=28 AND v.deleted_at IS NULL AND coalesce(v.optional,false)=false
    `);
    check(toMoney(String(balance.amount)).eq(toBalance), "Jnah supplier payable no longer equals reviewed amount");
    return toBalance;
  }));
}

async function inspectOrApply(apply: boolean) {
  return runInCompanyPostingScope(target.companyId,()=>db.transaction(async tx=>{
    if(!apply) await tx.execute(sql`SET TRANSACTION READ ONLY`);
    await assertTransactionCompanyScope(tx,target.companyId);
    if(apply) await lockTripOrder(tx,scope);
    const [f] = await rows(tx,sql`
      SELECT id, status, posting_revision AS revision, valuation_date::text AS valuation_date,
        goods_subtotal::text AS goods, customer_total::text AS total
        FROM factory_dispatch_trip_financials WHERE id=12 AND company_id=12 AND order_id=259 AND dispatch_id=27
    `);
    check(f && f.status==="POSTED" && f.valuation_date===target.postingDate, "target no longer posted on the reviewed date");
    const source=await loadDispatchTripFinancialSource(tx,12,259,27);
    if(Number(f.revision)===2){
      check(source.bales.filter(b=>b.priceSource==="REVIEWED_SELLING_PRICE_AMENDMENT").length===6 &&
        toMoney(String(f.total)).eq("4846.85") && await factoryBalance(tx)===toBalance,
        "existing revision 2 does not match the reviewed correction");
      return {status:"ALREADY_APPLIED",customerTotal:"4846.85",factoryBalance:toBalance};
    }
    check(Number(f.revision)===1 && toMoney(String(f.goods)).eq("3568") &&
      toMoney(String(f.total)).eq("4326.85") && await factoryBalance(tx)===fromBalance,
      "original dispatch or Factory balance no longer matches the reviewed baseline");
    const amended=amendJnahSource(source);
    const [original] = await rows(tx,sql`
      SELECT id FROM factory_dispatch_trip_postings
       WHERE company_id=12 AND financial_id=12 AND order_id=259 AND dispatch_id=27
         AND posting_revision=1 AND kind='POST' AND voucher_ids='[19035]'::jsonb
         AND source_fingerprint=${target.originalSource}
    `);
    check(original,"original Factory voucher posting does not match");
    if(!apply) return {status:"PREFLIGHT",customerTotal:"4846.85",factoryBalance:fromBalance,expectedBalance:toBalance};

    const siblingBefore=await siblingSnapshot(tx);
    const financial=await readFinancial(tx,scope);
    check(financial?.id===12 && financial.postingRevision===1, "posting revision changed under lock");
    await reverseDispatchTripFinancialTx(tx,scope,{date:target.postingDate,reason});
    await writeAudit(tx,scope,12,target.event,{
      original:source.sourceFingerprint,amended:amended.sourceFingerprint,oldRevision:1,newRevision:2,
      destinationPo:"PO-2024-0116553",destinationVoucher:target.destinationVoucherId,
      zeroBales:target.prices,delta:"520.00",actor:"reviewed-maintenance-operation",
    },reason);
    check((await readCharges(tx,12,2,scope)).length===0,"replacement charge drafts already exist");
    await tx.execute(sql`
      INSERT INTO factory_dispatch_trip_charges
        (financial_id,company_id,order_id,dispatch_id,revision,name,kind,amount,currency,
          ledger_account_id,offset_ledger_account_id,erp_charge_type,notes)
      SELECT financial_id,company_id,order_id,dispatch_id,2,name,kind,amount,currency,
          ledger_account_id,offset_ledger_account_id,erp_charge_type,notes
        FROM factory_dispatch_trip_charges
       WHERE financial_id=12 AND company_id=12 AND order_id=259 AND dispatch_id=27 AND revision=1
    `);
    const charges=await readCharges(tx,12,2,scope);
    const out=await postDispatchTripFinancialTx(tx,scope,{
      sourceFingerprint:amended.sourceFingerprint,chargeFingerprint:tripChargeFingerprint(charges),
      postingDate:target.postingDate,
    });
    check(out.revision===2 && !out.replayed && out.goodsSubtotal==="4088.00" &&
      out.billableChargesTotal==="758.85" && out.discountTotal==="0.00" &&
      out.customerTotal==="4846.85" && await factoryBalance(tx)===toBalance &&
      await siblingSnapshot(tx)===siblingBefore,
      "replacement trip totals or Factory ledger do not match; rolling back");
    return {status:"APPLIED",customerTotal:out.customerTotal,factoryBalance:toBalance,voucherIds:out.voucherIds};
  },apply ? {isolationLevel:"serializable"}:undefined));
}

async function main(){
  const arg=process.argv.slice(2);
  const apply=arg.length===2 && arg.includes("--apply") && arg.includes("--confirm=FACTORY12_ORDER259_TRIP27_REV1_USD520");
  check(apply || arg.length===0,"use no arguments for read-only preflight; applying requires exact reviewed confirmation");
  const before=await verifyJnahReadOnly();
  const result=await inspectOrApply(apply);
  console.log(JSON.stringify({result,jnahBefore:before}));
  const after=await verifyJnahReadOnly();
  console.log(JSON.stringify({jnahAfter:after}));
}
main().catch(error=>{console.error(error instanceof Error ? error.message : String(error));process.exitCode=1;})
  .finally(()=>pool.end());
