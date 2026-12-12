/**
 * One-time company-17 source reconstruction. Default is a read-only preview.
 * Apply only after reviewing the source-backed classification and preview:
 * npx tsx scripts/repair-pos-jnah-purchase-settlement-20261201.ts --apply --confirm=JNAH_17_RECLASSIFY_43155
 * Never run on application startup. No stock, cash, customer or Beirut entries are changed.
 */
import { sql } from "drizzle-orm";
import { db, pool, type DbTransaction } from "../server/db";
import { toMoney } from "../server/lib/money";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../server/services/security/databaseScopeRuntimeContext";
import { postBalancedVoucherTx } from "../server/services/accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../server/services/accounting/database-posting-dependencies/databasePostingDependencies";
import { infrastructurePostingIdentity } from "../server/services/accounting/infrastructureVoucherIdentity";
import { retireVouchersTx } from "../server/services/accounting/voucher-retirement/voucherRetirement";
import { writeAuditEvent } from "../server/services/audit";

const companyId = 17;
const parentId = 12;
const supplierId = 28;
const poId = 627;
const originalId = 13198;
const amount = "42022.50";
const variance = "1132.50";
const opening = "43155.00";
const payable = "150012.15";
const varianceCode = "SUPPLIER_SETTLEMENT_VARIANCE";
const actor = { userId: "system", username: "approved-jnah-settlement-reclassification" };
const apply = process.argv.includes("--apply");
if (apply && !process.argv.includes("--confirm=JNAH_17_RECLASSIFY_43155")) {
  throw new Error("Explicit confirmation of the settlement expense classification is required");
}

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error("POS Jnah repair refused: " + reason);
}
function equal(value: unknown, expected: string, label: string) {
  check(value != null && toMoney(String(value)).eq(expected), label + " changed");
}
async function supplierPayable(tx: DbTransaction) {
  const [row] = (await tx.execute(sql`
    SELECT (CASE WHEN s.opening_balance_side='Dr' THEN -s.opening_balance ELSE s.opening_balance END
      + COALESCE((SELECT SUM(COALESCE(e.base_credit_amount,e.credit_amount)
                                - COALESCE(e.base_debit_amount,e.debit_amount))
        FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
        WHERE v.company_id=17 AND v.deleted_at IS NULL AND v.optional=false AND e.supplier_id=s.id
          AND e.ledger_account_id IS NULL AND e.bank_account_id IS NULL AND e.fixed_asset_id IS NULL),0)
      )::text AS payable
    FROM suppliers s WHERE s.company_id=17 AND s.id=28 AND s.deleted_at IS NULL
  `)).rows;
  return String(row?.payable ?? "");
}
async function protectedSnapshot(tx: DbTransaction) {
  const [row] = (await tx.execute(sql`
    SELECT
      (SELECT md5(COALESCE(string_agg(row_to_json(i)::text,'|' ORDER BY i.id),''))
       FROM inventory i WHERE i.company_id=17) AS stock_hash,
      (SELECT COALESCE(SUM(COALESCE(e.base_debit_amount,e.debit_amount)
          - COALESCE(e.base_credit_amount,e.credit_amount)),0)::text
       FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
       JOIN ledger_accounts a ON a.id=e.ledger_account_id AND a.company_id=17
       WHERE v.company_id=17 AND v.optional=false AND v.deleted_at IS NULL
         AND lower(a.account_type) IN ('cash','bank')) AS cash_book,
      (SELECT COUNT(*)::int FROM erp_supplier_return_lines WHERE company_id=17) AS return_rows,
      (SELECT COALESCE(SUM(supplier_credit_usd),0)::text FROM erp_supplier_return_lines WHERE company_id=17) AS return_credit
  `)).rows;
  check(row, "protected snapshot unavailable");
  return row;
}
async function inspectParent(tx: DbTransaction) {
  await assertTransactionCompanyScope(tx, parentId);
  const [parent] = (await tx.execute(sql`
    SELECT id,code,company_type,base_currency FROM companies WHERE id=12
  `)).rows;
  check(parent?.code === "HMDINTT" && parent.company_type === "factory" && parent.base_currency === "USD", "wrong Beirut company");
  const [customer] = (await tx.execute(sql`
    SELECT id,legal_name,ledger_account_id,opening_balance FROM customers
    WHERE company_id=12 AND id=41 AND deleted_at IS NULL
  `)).rows;
  check(customer?.legal_name === "POS - JNAH" && Number(customer.ledger_account_id) === 2680, "Beirut customer changed");
  equal(customer.opening_balance, "0", "Beirut opening");
  const [statement] = (await tx.execute(sql`
    SELECT COALESCE(SUM(COALESCE(e.base_debit_amount,e.debit_amount) -
                         COALESCE(e.base_credit_amount,e.credit_amount)),0)::text AS receivable,
           COALESCE(SUM(COALESCE(e.base_debit_amount,e.debit_amount) -
                         COALESCE(e.base_credit_amount,e.credit_amount))
             FILTER (WHERE v.voucher_number LIKE 'INV-GL-12-%'
                       OR v.voucher_number LIKE 'CHARGE-INV-%'
                       OR v.voucher_number LIKE 'FDTR-12-%'),0)::text AS invoices
    FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id
    WHERE v.company_id=12 AND v.optional=false AND v.deleted_at IS NULL
      AND (e.ledger_account_id=2680 OR (e.customer_id=41 AND e.ledger_account_id IS NULL))
  `)).rows;
  equal(statement?.receivable, payable, "Beirut receivable");
  equal(statement?.invoices, "219415.15", "Beirut invoice/dispatch total");
  const [returns] = (await tx.execute(sql`
    SELECT COUNT(*)::int AS count,COALESCE(SUM(sale_price),0)::text AS value
    FROM factory_finalized_sale_returns WHERE company_id=12 AND customer_id=41
  `)).rows;
  check(Number(returns?.count) === 93, "Beirut returned bale count changed");
  equal(returns?.value, "6930.00", "Beirut original return values");
  await assertTransactionCompanyScope(tx, companyId);
  return { receivable: String(statement.receivable), invoices: String(statement.invoices) };
}
async function repair(tx: DbTransaction) {
  await assertTransactionCompanyScope(tx, companyId);
  const [company] = (await tx.execute(sql`
    SELECT id,code,company_type,base_currency FROM companies WHERE id=17
  `)).rows;
  check(company?.code === "JNAH" && company.company_type === "erp" && company.base_currency === "USD", "wrong Jnah company");
  const parent = await inspectParent(tx);
  const [supplier] = (await tx.execute(sql`
    SELECT id,code,legal_name,opening_balance,opening_balance_side,opening_balance_base_amount,
           opening_balance_native_amount,opening_balance_currency,ledger_account_id
    FROM suppliers WHERE company_id=17 AND id=28 AND deleted_at IS NULL FOR UPDATE
  `)).rows;
  check(supplier?.code === "HMDBEI" && supplier.legal_name === "HMD BEIRUT" &&
    supplier.opening_balance_side === "Cr" && supplier.opening_balance_base_amount == null &&
    supplier.opening_balance_native_amount == null && supplier.opening_balance_currency == null &&
    supplier.ledger_account_id == null, "supplier opening or ownership changed");
  equal(supplier.opening_balance, opening, "supplier opening");
  const [po] = (await tx.execute(sql`
    SELECT p.id,p.po_number,p.voucher_id,p.supplier_id,p.currency,p.items_total,p.document_charges,
           p.freight,p.surcharge,p.fumigation,p.discount,p.other_charges,c.id AS container_id,
           c.container_number,c.grand_total,c.status,c.deleted_at
    FROM purchase_orders p JOIN containers c ON c.id=p.container_id AND c.company_id=p.company_id
    WHERE p.company_id=17 AND p.id=627 FOR UPDATE OF p,c
  `)).rows;
  check(po?.po_number === "PO-2024-315" && Number(po.voucher_id) === originalId &&
    Number(po.supplier_id) === supplierId && Number(po.container_id) === 608 && po.container_number === "INVOICE-2" &&
    po.currency === "USD" && po.status === "OFFLOADED" && po.deleted_at == null, "PO identity changed or already repaired");
  equal(po.grand_total, amount, "container gross value");
  equal(po.items_total, "34467.50", "PO item total");
  equal(po.document_charges, "7555.00", "PO document charges");
  for (const key of ["freight","surcharge","fumigation","discount","other_charges"]) equal(po[key], "0", key);
  const [old] = (await tx.execute(sql`
    SELECT id,voucher_number,voucher_type,voucher_date::text AS date,total_amount,currency,optional,deleted_at
    FROM vouchers WHERE company_id=17 AND id=13198 FOR UPDATE
  `)).rows;
  check(old?.voucher_number === "PO-PO-2024-315-1788331749563" && old.voucher_type === "Purchase" &&
    old.date === "2026-09-02" && old.deleted_at != null && old.optional === false && old.currency === "USD",
    "original purchase voucher changed");
  equal(old.total_amount, "42822.50", "original amount");
  const [originalLines] = (await tx.execute(sql`
    SELECT COUNT(*)::int AS count,
           COUNT(*) FILTER (WHERE ledger_account_id=2681 AND debit_amount=42822.50 AND credit_amount=0)::int AS debit,
           COUNT(*) FILTER (WHERE supplier_id=28 AND credit_amount=42822.50 AND debit_amount=0)::int AS credit
    FROM voucher_entries WHERE voucher_id=13198 AND company_id=17
  `)).rows;
  check(Number(originalLines?.count) === 2 && Number(originalLines?.debit) === 1 && Number(originalLines?.credit) === 1,
    "original voucher entries changed");
  const [purchase] = (await tx.execute(sql`
    SELECT id FROM ledger_accounts WHERE company_id=17 AND id=2681 AND code='PURCHASES'
      AND account_type='Expense' AND deleted_at IS NULL FOR UPDATE
  `)).rows;
  check(purchase, "Purchases account changed");
  const [coverage] = (await tx.execute(sql`
    SELECT COUNT(*)::int AS containers, SUM(c.grand_total)::text AS gross,
      (SELECT COUNT(*)::int FROM erp_supplier_return_lines WHERE company_id=17) AS return_lines,
      (SELECT SUM(quantity)::text FROM erp_supplier_return_lines WHERE company_id=17) AS return_qty,
      (SELECT SUM(supplier_credit_usd)::text FROM erp_supplier_return_lines WHERE company_id=17) AS returns
    FROM containers c WHERE c.company_id=17 AND c.deleted_at IS NULL AND c.status='OFFLOADED'
  `)).rows;
  check(Number(coverage?.containers) === 18 && Number(coverage.return_lines) === 28, "container/return coverage changed");
  equal(coverage.gross, "226715.15", "Jnah gross containers");
  equal(coverage.return_qty, "97", "Jnah return quantity");
  equal(coverage.returns, "8432.50", "Jnah return credits");
  const residual = toMoney(parent.invoices).minus(toMoney(String(coverage.gross)).minus(String(coverage.returns)));
  check(residual.eq(variance) && residual.plus(amount).eq(opening), "source-derived settlement variance changed");
  equal(await supplierPayable(tx), payable, "Jnah supplier payable");
  const before = await protectedSnapshot(tx);
  const plan = {
    status: apply ? "apply" : "read-only preview", companyId, supplierId, poId, originalVoucherId: originalId,
    purchase: amount, settlementExpense: variance, supplierOpeningBefore: opening, supplierOpeningAfter: "0.00",
    payableBefore: payable, payableAfter: payable, parentInvoiceTotal: parent.invoices,
    jnahGrossContainers: String(coverage.gross), jnahReturnCredits: String(coverage.returns),
    stockUnchanged: true, cashUnchanged: true,
    note: "Reclassify the existing verified supplier liability; no new economic debt is created. Settlement difference is distinct from inventory cost and is recognized on the correction date.",
  };
  if (!apply) return plan;

  const [existingVariance] = (await tx.execute(sql`
    SELECT id FROM ledger_accounts WHERE company_id=17 AND code=${varianceCode} FOR UPDATE
  `)).rows;
  check(!existingVariance, "settlement expense account already exists; review prior correction");
  const [varianceAccount] = (await tx.execute(sql`
    INSERT INTO ledger_accounts(company_id,code,name,account_type,sub_type,opening_balance,opening_balance_side,active)
    VALUES (17,${varianceCode},'Supplier Settlement / Invoice Variance','Indirect Expense','Indirect Expense',0,'Dr',true)
    RETURNING id
  `)).rows;
  check(varianceAccount, "variance account creation failed");
  // Retire the deleted original using the normal audit/idempotency lifecycle; never revive it.
  const retired = await retireVouchersTx(tx, {
    companyId, voucherIds: [originalId], actor,
    reason: "Jnah PO source reconstruction; deleted invoice was represented by supplier opening",
  });
  check(retired.length === 1, "retired original identity changed");
  const dependencies = createDatabasePostingDependencies();
  const correctionDate = "2026-12-01";
  const posted = await postBalancedVoucherTx(tx, {
    voucher: { companyId, voucherType: "Purchase", voucherDate: correctionDate, currency: "USD",
      totalAmount: amount, optional: false, sourceModule: "ERP",
      description: "INVOICE-2 / PO-2024-315 - original invoice 2026-09-02; opening-balance reclassification" },
    entries: [
      { ledgerAccountId: 2681, debitAmount: amount, creditAmount: "0", narration: "PO-2024-315 purchase reconstruction" },
      { supplierId, debitAmount: "0", creditAmount: amount, narration: "Reclassified from supplier opening" },
    ],
    source: infrastructurePostingIdentity("po-import", "17:PO-2024-315", "purchase"), actor,
  }, dependencies);
  check(!posted.replayed, "purchase unexpectedly replayed");
  const settlement = await postBalancedVoucherTx(tx, {
    voucher: { companyId, voucherType: "Journal", voucherDate: correctionDate, currency: "USD",
      totalAmount: variance, optional: false, sourceModule: "ERP",
      description: "Jnah supplier settlement variance: Beirut invoice/dispatch 219415.15 vs Jnah net purchases 218282.65" },
    entries: [
      { ledgerAccountId: Number(varianceAccount.id), debitAmount: variance, creditAmount: "0",
        narration: "Net supplier return and invoice price difference; no stock movement" },
      { supplierId, debitAmount: "0", creditAmount: variance, narration: "Reclassified from supplier opening" },
    ],
    source: infrastructurePostingIdentity("approved-jnah-settlement-20261201", supplierId, "variance"), actor,
  }, dependencies);
  check(!settlement.replayed, "settlement unexpectedly replayed");
  const linked = await tx.execute(sql`
    UPDATE purchase_orders SET voucher_id=${posted.voucher.id}
    WHERE company_id=17 AND id=627 AND voucher_id=13198 RETURNING id
  `);
  check(linked.rows.length === 1, "purchase link changed");
  const updated = await tx.execute(sql`
    UPDATE suppliers SET opening_balance=0 WHERE company_id=17 AND id=28
      AND opening_balance=43155.00 AND opening_balance_side='Cr' RETURNING id
  `);
  check(updated.rows.length === 1, "supplier opening changed");
  await writeAuditEvent({
    ...actor, companyId, action: "repair", tableName: "suppliers", recordId: supplierId,
    recordIdentifier: "JNAH-17-SETTLEMENT-20261201",
    reason: "Reclassify existing opening into original PO and source-verified settlement expense",
    changes: {
      openingBalance: { old: opening, new: "0.00" },
      purchaseVoucher: { old: originalId, new: posted.voucher.id },
      settlementVoucher: { new: settlement.voucher.id },
      payable: { old: payable, new: payable },
      parentInvoiceTotal: { new: parent.invoices },
      jnahReturnCredits: { new: String(coverage.returns) },
    },
  }, tx);
  equal(await supplierPayable(tx), payable, "post-repair supplier payable");
  const after = await protectedSnapshot(tx);
  check(JSON.stringify(before) === JSON.stringify(after), "stock, cash or return history changed");
  return { ...plan, status: "applied", purchaseVoucherId: posted.voucher.id, settlementVoucherId: settlement.voucher.id };
}

runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId, [parentId], "authorized-companies"), async () => {
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`);
    await assertTransactionCompanyScope(tx, companyId);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(20261201,17)`);
    return repair(tx);
  });
  console.log(JSON.stringify(result, null, 2));
}).catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
