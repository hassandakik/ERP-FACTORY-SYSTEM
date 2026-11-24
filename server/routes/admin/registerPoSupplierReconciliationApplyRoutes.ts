// Extracted from ./poSupplierReconciliationRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { pool } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { runWithCompanyRequestRuntimeContext } from "../../services/security/companyRequestRuntimeContext";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import {
  classifyPoSupplierPosting,
  expectedPoSupplierPayable,
  parentImportVoucherNumberPattern,
} from "../../services/accounting/poSupplierReconciliation";
import { editPostedVoucherWithClient, VoucherCorrectionError } from "../../services/factory/factoryVoucherCorrection";
import { validateRequest } from "../../lib/validateRequest";
import { poSupplierReconciliationInput } from "./poSupplierReconciliationSchemas";
import {
  failPoSupplierReconciliation,
  finishPoReconciliation,
  loadReconciliationPoRows,
  resolvePoReconciliationRequest,
} from "./poSupplierReconciliationApplySteps";

export function registerPoSupplierReconciliationApplyRoutes(app: Express) {
  /**
   * Reconcile the supplier payable produced by every imported PO in one company.
   * A parent selection also covers its explicitly linked children the caller
   * can access. Dry-run is the default. apply=true repairs only unambiguous missing/stale entries; a
   * cross-voucher duplicate is reported and deliberately left untouched.
   */
  app.post(
    "/api/admin/po-supplier-reconciliation",
    requireAuth,
    requireRole("Admin"),
    validateRequest(poSupplierReconciliationInput),
    async (req, res) => {
      const reconciliationRequest = await resolvePoReconciliationRequest(req, res);
      if (reconciliationRequest.done) return reconciliationRequest.value;
      const { apply, requestContext, authorizedCompanyIds } = reconciliationRequest;

      return runWithCompanyRequestRuntimeContext({ ...requestContext, authorizedCompanyIds }, () =>
        runWithDatabaseScopeRuntimeContext(
          createTenantDatabaseScope(requestContext.companyId, authorizedCompanyIds, "authorized-companies"),
          async () => {
            const client = await pool.connect();
            try {
              const loaded = await loadReconciliationPoRows(client, res, reconciliationRequest);
              if (loaded.done) return loaded.value;
              const { companyIds, poRows } = loaded;

              const results: Array<Record<string, unknown>> = [];
              let repaired = 0;
              for (const po of poRows.rows) {
                if (!po.supplier_id) {
                  results.push({
                    poId: po.id,
                    poNumber: po.po_number,
                    companyId: po.company_id,
                    status: "missing_supplier",
                  });
                  continue;
                }

                const isSubsidiary = po.parent_company_id != null;
                const expectedCompanyId = po.parent_company_id ?? po.company_id;
                const expected = expectedPoSupplierPayable({
                  ...po,
                  itemsTotal: po.items_total,
                  documentCharges: po.document_charges,
                  otherCharges: po.other_charges,
                  freightPaidBy: po.freight_paid_by,
                  isSubsidiary,
                });

                let voucherIds: number[] = [];
                if (!isSubsidiary && po.voucher_id) {
                  voucherIds = [po.voucher_id];
                } else if (isSubsidiary) {
                  const markerKey = `infra:po-import:${po.company_id}:${po.po_number}:parent-intercompany`;
                  const voucherMatches = await client.query<{ id: number }>(
                    `SELECT DISTINCT v.id
               FROM vouchers v
               LEFT JOIN accounting_posting_requests apr ON apr.voucher_id = v.id
              WHERE v.company_id = $1
                AND v.deleted_at IS NULL
                AND (
                  apr.idempotency_key = $2
                  OR (
                    v.voucher_number LIKE $3
                    AND ($5::text IS NULL OR v.description LIKE '%' || $5 || '%')
                  )
                  OR (
                    v.voucher_number LIKE $4
                    AND ($5::text IS NULL OR v.description LIKE '%' || $5 || '%')
                  )
                )
              ORDER BY v.id`,
                    [
                      expectedCompanyId,
                      markerKey,
                      parentImportVoucherNumberPattern(po.company_id, po.po_number),
                      `INTERCO-PARENT-${po.po_number}-%`,
                      po.container_number,
                    ]
                  );
                  voucherIds = voucherMatches.rows.map((row) => row.id);
                }

                const entryRows = voucherIds.length
                  ? await client.query<{ id: number; voucher_id: number; credit_amount: string }>(
                      `SELECT ve.id, ve.voucher_id, ve.credit_amount
                 FROM voucher_entries ve
                 JOIN vouchers v ON v.id = ve.voucher_id
                WHERE ve.voucher_id = ANY($1::int[])
                  AND ve.supplier_id = $2
                  AND v.company_id = $3
                  AND v.deleted_at IS NULL
                  AND COALESCE(v.optional, false) = false
                  AND ve.credit_amount::numeric > 0
                ORDER BY ve.voucher_id, ve.id`,
                      [voucherIds, po.supplier_id, expectedCompanyId]
                    )
                  : { rows: [] as Array<{ id: number; voucher_id: number; credit_amount: string }> };

                let classification = classifyPoSupplierPosting(
                  expected,
                  entryRows.rows.map((entry) => entry.credit_amount)
                );
                let repairStatus: "not_requested" | "repaired" | "manual_review" = "not_requested";

                const rebuiltVoucher = false;
                if (apply && classification.status !== "matched") {
                  let canonicalVoucherId = isSubsidiary ? voucherIds[0] : po.voucher_id;

                  // A missing canonical voucher is not enough evidence to recreate a
                  // historical liability. Older data can already be represented by
                  // opening balances, legacy journals, or migrated intercompany entries.
                  // Leave these rows for manual review instead of inventing a new
                  // supplier credit that can double-count the payable.

                  // Serialize repairs per voucher and refresh the supplier credits after
                  // taking the lock. Without the refresh, two apply requests can both
                  // observe a missing credit and insert duplicates.
                  if (canonicalVoucherId) {
                    const voucherLock = await client.query<{ id: number }>(
                      `SELECT id
                 FROM vouchers
                WHERE id = $1
                  AND company_id = $2
                FOR UPDATE`,
                      [canonicalVoucherId, expectedCompanyId]
                    );
                    if (voucherLock.rowCount !== 1) {
                      repairStatus = "manual_review";
                      canonicalVoucherId = null;
                    }
                    if (voucherIds.length) {
                      const refreshedEntries = await client.query<{
                        id: number;
                        voucher_id: number;
                        credit_amount: string;
                      }>(
                        `SELECT ve.id, ve.voucher_id, ve.credit_amount
                   FROM voucher_entries ve
                   JOIN vouchers v ON v.id = ve.voucher_id
                  WHERE ve.voucher_id = ANY($1::int[])
                    AND ve.supplier_id = $2
                    AND v.company_id = $3
                    AND v.deleted_at IS NULL
                    AND COALESCE(v.optional, false) = false
                    AND ve.credit_amount::numeric > 0
                  ORDER BY ve.voucher_id, ve.id`,
                        [voucherIds, po.supplier_id, expectedCompanyId]
                      );
                      entryRows.rows = refreshedEntries.rows;
                      classification = classifyPoSupplierPosting(
                        expected,
                        entryRows.rows.map((entry) => entry.credit_amount)
                      );
                    }
                  }

                  const distinctEntryVouchers = new Set(entryRows.rows.map((entry) => entry.voucher_id));
                  if (!canonicalVoucherId || distinctEntryVouchers.size > 1) {
                    repairStatus = "manual_review";
                  } else if (entryRows.rows.length === 0) {
                    // Missing historical supplier credits are never safe to invent from
                    // the PO total alone. They may already be represented by opening
                    // balances or migrated journals outside this voucher.
                    repairStatus = "manual_review";
                  } else if (distinctEntryVouchers.size === 1) {
                    const totals = await client.query<{ debits: string; other_credits: string }>(
                      `SELECT COALESCE(SUM(debit_amount::numeric), 0)::text AS debits,
                      COALESCE(SUM(CASE WHEN supplier_id = $2 THEN 0 ELSE credit_amount::numeric END), 0)::text
                        AS other_credits
                 FROM voucher_entries
                WHERE voucher_id = $1`,
                      [canonicalVoucherId, po.supplier_id]
                    );
                    const remainsBalanced = expected
                      .plus(totals.rows[0]?.other_credits ?? "0")
                      .eq(totals.rows[0]?.debits ?? "0");
                    if (!remainsBalanced) {
                      repairStatus = "manual_review";
                    } else {
                      const [kept, ...duplicates] = entryRows.rows;
                      // Phase 22 (C), G4: an audited open-period edit of the posted
                      // voucher (header and lines before/after in this transaction);
                      // a voucher in a closed period is left for manual review.
                      try {
                        await editPostedVoucherWithClient(
                          client,
                          {
                            companyId: expectedCompanyId,
                            voucherId: canonicalVoucherId!,
                            reason: "po-supplier-reconciliation",
                            actor: { userId: req.session.userId, username: req.session.username },
                          },
                          async () => {
                            await client.query(
                              `UPDATE voucher_entries
                          SET debit_amount = '0',
                              credit_amount = $1,
                              transaction_currency = COALESCE(transaction_currency, 'USD'),
                              transaction_debit_amount = '0',
                              transaction_credit_amount = $1,
                              base_debit_amount = '0',
                              base_credit_amount = $1,
                              historical_exchange_rate = COALESCE(historical_exchange_rate, 1),
                              rate_convention = COALESCE(rate_convention, 'IDENTITY')
                        WHERE id = $2`,
                              [expected.toFixed(2), kept.id]
                            );
                            if (duplicates.length > 0) {
                              await client.query(`DELETE FROM voucher_entries WHERE id = ANY($1::int[])`, [
                                duplicates.map((row) => row.id),
                              ]);
                            }
                          }
                        );
                      } catch (editError) {
                        if (!(editError instanceof VoucherCorrectionError)) throw editError;
                        repairStatus = "manual_review";
                      }
                      if (repairStatus !== "manual_review") {
                        repairStatus = "repaired";
                        repaired += 1;
                      }
                    }
                  }

                  if (repairStatus === "repaired" && voucherIds.length) {
                    const finalEntries = await client.query<{ credit_amount: string }>(
                      `SELECT ve.credit_amount
                 FROM voucher_entries ve
                 JOIN vouchers v ON v.id = ve.voucher_id
                WHERE ve.voucher_id = ANY($1::int[])
                  AND ve.supplier_id = $2
                  AND v.company_id = $3
                  AND v.deleted_at IS NULL
                  AND COALESCE(v.optional, false) = false
                  AND ve.credit_amount::numeric > 0
                ORDER BY ve.voucher_id, ve.id`,
                      [voucherIds, po.supplier_id, expectedCompanyId]
                    );
                    classification = classifyPoSupplierPosting(
                      expected,
                      finalEntries.rows.map((entry) => entry.credit_amount)
                    );
                  }
                }

                results.push({
                  poId: po.id,
                  poNumber: po.po_number,
                  sourceCompanyId: po.company_id,
                  balanceCompanyId: expectedCompanyId,
                  supplierId: po.supplier_id,
                  voucherIds,
                  rebuiltVoucher,
                  ...classification,
                  repairStatus,
                });
              }

              return await finishPoReconciliation(client, req, res, reconciliationRequest, {
                companyIds,
                results,
                repaired,
              });
            } catch (error: unknown) {
              return await failPoSupplierReconciliation(client, res, error);
            } finally {
              client.release();
            }
          }
        )
      );
    }
  );
}
