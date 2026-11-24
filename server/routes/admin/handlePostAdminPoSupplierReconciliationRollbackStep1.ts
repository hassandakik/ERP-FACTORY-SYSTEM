// Extracted from ./poSupplierReconciliationRoutes.ts
import type { Response } from "express";
import type { PoolClient } from "pg";

export async function handlePostAdminPoSupplierReconciliationRollbackStep1(
  client: PoolClient,
  apply: boolean,
  selectedCompanyId: number,
  res: Response,
  accessibleCompanyIds: Set<number>
) {
  await client.query("BEGIN");
  if (apply) {
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [73002, selectedCompanyId]);
  }

  const companyRows = await client.query<{ id: number }>(
    `SELECT id
                     FROM companies
                    WHERE id = $1 OR parent_company_id = $1
                    ORDER BY id`,
    [selectedCompanyId]
  );
  if (!companyRows.rows.some((row) => row.id === selectedCompanyId)) {
    await client.query("ROLLBACK");
    return { done: true as const, value: res.status(404).json({ message: "Company not found" }) };
  }
  // A child company joins the run only when the caller can access it too:
  // a parent selection never reaches a subsidiary outside the user's companies.
  const companyIds = companyRows.rows.map((row) => row.id).filter((id) => accessibleCompanyIds.has(id));

  // These names/descriptions were introduced only by the historical
  // reconstruction repair. Keep the predicate intentionally narrow.
  const generated = await client.query<{
    id: number;
    company_id: number;
    voucher_number: string;
    total_amount: string;
  }>(
    `SELECT id, company_id, voucher_number, total_amount
                     FROM vouchers
                    WHERE company_id = ANY($1::int[])
                      AND deleted_at IS NULL
                      AND (
                        voucher_number LIKE 'RECON-PO-%'
                        OR (
                          voucher_number LIKE 'IC-%-RECON-%'
                          AND description ILIKE '%Historical PO reconciliation%'
                        )
                      )
                    ORDER BY id`,
    [companyIds]
  );
  const generatedVoucherIds = generated.rows.map((row) => row.id);

  const insertedEntryRows = await client.query<{
    id: number;
    voucher_id: number;
    supplier_id: number | null;
    credit_amount: string;
    debit_amount: string;
  }>(
    `SELECT ve.id, ve.voucher_id, ve.supplier_id, ve.credit_amount, ve.debit_amount
                     FROM voucher_entries ve
                     JOIN vouchers v ON v.id = ve.voucher_id
                    WHERE v.company_id = ANY($1::int[])
                      AND v.deleted_at IS NULL
                      AND ve.narration LIKE 'PO % - Supplier reconciliation'
                      AND NOT (ve.voucher_id = ANY($2::int[]))
                    ORDER BY ve.id`,
    [companyIds, generatedVoucherIds.length ? generatedVoucherIds : [-1]]
  );

  const impactRows = await client.query<{
    supplier_id: number | null;
    supplier_name: string | null;
    balance_increase: string;
  }>(
    `WITH rollback_entries AS (
                      SELECT ve.supplier_id,
                             ve.credit_amount::numeric - ve.debit_amount::numeric AS net
                        FROM voucher_entries ve
                       WHERE ve.voucher_id = ANY($2::int[])
                      UNION ALL
                      SELECT ve.supplier_id,
                             ve.credit_amount::numeric - ve.debit_amount::numeric AS net
                        FROM voucher_entries ve
                        JOIN vouchers v ON v.id = ve.voucher_id
                       WHERE v.company_id = ANY($1::int[])
                         AND v.deleted_at IS NULL
                         AND ve.narration LIKE 'PO % - Supplier reconciliation'
                         AND NOT (ve.voucher_id = ANY($2::int[]))
                    )
                    SELECT re.supplier_id,
                           s.legal_name AS supplier_name,
                           COALESCE(SUM(re.net), 0)::text AS balance_increase
                      FROM rollback_entries re
                      LEFT JOIN suppliers s ON s.id = re.supplier_id
                     WHERE re.supplier_id IS NOT NULL
                     GROUP BY re.supplier_id, s.legal_name
                     ORDER BY ABS(COALESCE(SUM(re.net), 0)) DESC`,
    [companyIds, generatedVoucherIds.length ? generatedVoucherIds : [-1]]
  );
  return { done: false as const, companyIds, generated, generatedVoucherIds, insertedEntryRows, impactRows };
}
