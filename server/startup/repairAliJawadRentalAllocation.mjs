/**
 * Reviewed correction for ERP lease 42, Lubumbashi (unit 66).
 * The start date moved to Nov 1 after October recognition. Both receipts were
 * subsequently linked to November. Existing journals already recognize and
 * settle exactly two installments: move their period links only.
 * Runs inside the startup data transaction, before serving requests.
 */
export async function repairAliJawadRentalAllocation(client) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('rental-contract:1:42'))");
  const { rows: [context] } = await client.query("SELECT current_setting('app.current_company_id', true) AS company");
  await client.query("SELECT set_config('app.current_company_id','1',true)");
  try {
    const { rows: contracts } = await client.query(`
      SELECT id FROM property_contracts
      WHERE id=42 AND company_id=1 AND module='ERP' AND unit_id=66
        AND start_date=DATE '2026-11-01' AND status='ACTIVE'
        AND rental_amount=2950 AND currency='USD'
        AND guarantee_amount=8850 AND guarantee_posted_amount=8850
      FOR UPDATE
    `);
    if (contracts.length !== 1) return 0;
    const { rows: payments } = await client.query(`
      SELECT id FROM property_payments WHERE contract_id=42
      AND company_id=1 AND module='ERP' AND unit_id=66
      AND posting_status='POSTED' AND currency='USD' AND amount=2950
      AND exchange_rate=1 AND for_year=2026 AND for_month=11 AND ledger_row_id=921398
      AND ((id=447 AND voucher_id=16761 AND payment_date=DATE '2026-10-28')
        OR (id=554 AND voucher_id=19240 AND payment_date=DATE '2026-12-05'))
      FOR UPDATE
    `);
    if (payments.length !== 2) return 0; // includes already-repaired state
    const { rows: allPayments } = await client.query("SELECT id FROM property_payments WHERE contract_id=42 FOR UPDATE");
    if (allPayments.length !== 2) return 0;
    const { rows: ledger } = await client.query(`
      SELECT id FROM property_monthly_ledger WHERE contract_id=42
      AND company_id=1 AND module='ERP' AND unit_id=66 AND year=2026
      AND voucher_id IS NULL AND notes IS NULL AND NOT used_prepaid_account
      AND ((id=913605 AND month=10 AND expected_amount=0 AND paid_amount=0
            AND used_advance_account AND accrual_voucher_id=16762)
        OR (id=921398 AND month=11 AND expected_amount=2950 AND paid_amount IN (2950,5900)
            AND NOT used_advance_account AND accrual_voucher_id=18635))
      FOR UPDATE
    `);
    if (ledger.length !== 2) return 0;
    const { rows: allMonths } = await client.query("SELECT id FROM property_monthly_ledger WHERE contract_id=42 FOR UPDATE");
    if (allMonths.length !== 2) return 0;
    // Require the same four live, non-optional journals and exact eight original
    // USD lines. Never manufacture expense/payable/advance recognition.
    const { rows: evidence } = await client.query(`
      SELECT v.id FROM vouchers v WHERE v.company_id=1 AND v.deleted_at IS NULL
      AND NOT v.optional AND v.id IN (16761,16762,18635,19240)
    `);
    if (evidence.length !== 4) return 0;
    const { rows: [lines] } = await client.query(`
      SELECT COUNT(*)::int AS count,
        COUNT(*) FILTER (WHERE (id, voucher_id, ledger_account_id, debit_amount, credit_amount) IN (
          (58660,16761,6,0,2950),(58661,16761,4065,2950,0),
          (58662,16762,1007,2950,0),(58663,16762,4065,0,2950),
          (64300,18635,1007,2950,0),(64301,18635,1021,0,2950),
          (66028,19240,6,0,2950),(66029,19240,1021,2950,0)
        ) AND transaction_currency='USD')::int AS matched
      FROM voucher_entries WHERE company_id=1 AND voucher_id IN (16761,16762,18635,19240)
    `);
    if (lines.count !== 8 || lines.matched !== 8) return 0;
    // The October row has no receipts; reuse it for December. Keep both row IDs
    // and all four voucher IDs intact, with their correct recognition linkage.
    const nov = await client.query(`
      UPDATE property_monthly_ledger SET paid_amount=2950,
        accrual_voucher_id=16762, used_advance_account=true
      WHERE id=921398 AND contract_id=42 AND company_id=1
    `);
    const dec = await client.query(`
      UPDATE property_monthly_ledger SET month=12, expected_amount=2950,
        paid_amount=2950, accrual_voucher_id=18635, used_advance_account=false
      WHERE id=913605 AND contract_id=42 AND company_id=1
    `);
    const receipt = await client.query(`
      UPDATE property_payments SET ledger_row_id=913605, for_month=12
      WHERE id=554 AND contract_id=42 AND company_id=1
    `);
    if (nov.rowCount !== 1 || dec.rowCount !== 1 || receipt.rowCount !== 1) {
      throw new Error("Ali Jawad rental allocation changed during repair");
    }
    return 1;
  } finally {
    await client.query("SELECT set_config('app.current_company_id',$1,true)", [context.company ?? ""]);
  }
}
