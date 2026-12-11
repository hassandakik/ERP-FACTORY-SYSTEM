// Extracted from ./registerPoSupplierReconciliationApplyRoutes.ts
import type { Request, Response } from "express";
import type { PoolClient } from "pg";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { getCompanyRequestRuntimeContext } from "../../services/security/companyRequestRuntimeContext";

/** Company selection, authentication and company-access checks before the reconciliation runs. */
export async function resolvePoReconciliationRequest(req: Request, res: Response) {
  const selectedCompanyId = Number(req.body?.companyId ?? req.session.currentCompanyId);
  const apply = req.body?.apply === true;
  if (!Number.isInteger(selectedCompanyId) || selectedCompanyId <= 0) {
    return { done: true as const, value: res.status(400).json({ message: "A valid companyId is required" }) };
  }

  const userId = String(req.session.userId ?? "").trim();
  const requestContext = getCompanyRequestRuntimeContext();
  if (!userId || !requestContext) {
    return { done: true as const, value: res.status(401).json({ message: "Authentication required" }) };
  }

  const accessibleCompanyIds = await getAccessibleCompanyIds(userId);
  if (!accessibleCompanyIds.has(selectedCompanyId)) {
    return { done: true as const, value: res.status(403).json({ message: "No access to this company" }) };
  }
  const authorizedCompanyIds = [...accessibleCompanyIds];
  return {
    done: false as const,
    selectedCompanyId,
    apply,
    requestContext,
    accessibleCompanyIds,
    authorizedCompanyIds,
  };
}

type PoReconciliationRequest = Extract<Awaited<ReturnType<typeof resolvePoReconciliationRequest>>, { done: false }>;

/** Opens the run (BEGIN, apply lock) and loads the selected company tree's imported POs. */
export async function loadReconciliationPoRows(
  client: PoolClient,
  res: Response,
  {
    apply,
    selectedCompanyId,
    accessibleCompanyIds,
  }: Pick<PoReconciliationRequest, "apply" | "selectedCompanyId" | "accessibleCompanyIds">
) {
  await client.query("BEGIN");
  if (apply) {
    // Only one historical PO reconciliation may mutate a selected company
    // tree at a time. This also serializes voucher reconstruction for POs
    // that do not yet have any accounting voucher to lock.
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [73001, selectedCompanyId]);
  }
  const companyRows = await client.query<{
    id: number;
    name: string;
    parent_company_id: number | null;
  }>(
    `SELECT id, name, parent_company_id
           FROM companies
          WHERE id = $1 OR parent_company_id = $1
          ORDER BY id`,
    [selectedCompanyId]
  );
  if (!companyRows.rows.some((company) => company.id === selectedCompanyId)) {
    await client.query("ROLLBACK");
    return { done: true as const, value: res.status(404).json({ message: "Company not found" }) };
  }

  // A child company joins the run only when the caller can access it too.
  const companyIds = companyRows.rows.map((company) => company.id).filter((id) => accessibleCompanyIds.has(id));
  const poRows = await client.query<{
    id: number;
    company_id: number;
    po_number: string;
    supplier_id: number | null;
    voucher_id: number | null;
    container_number: string | null;
    items_total: string | null;
    freight: string | null;
    surcharge: string | null;
    fumigation: string | null;
    document_charges: string | null;
    discount: string | null;
    other_charges: string | null;
    freight_paid_by: string | null;
    parent_company_id: number | null;
    source_company_name: string;
    created_date: string;
    freight_own_account_id: number | null;
    freight_parent_account_id: number | null;
  }>(
    `SELECT po.id, po.company_id, po.po_number, po.supplier_id, po.voucher_id,
                c.container_number, po.items_total, po.freight, po.surcharge,
                po.fumigation, po.document_charges, po.discount, po.other_charges,
                po.freight_paid_by, po.freight_own_account_id, po.freight_parent_account_id,
                po.created_at::date::text AS created_date, co.name AS source_company_name, co.parent_company_id
           FROM purchase_orders po
           JOIN companies co ON co.id = po.company_id
           LEFT JOIN containers c ON c.id = po.container_id
          WHERE po.company_id = ANY($1::int[])
          ORDER BY po.company_id, po.id`,
    [companyIds]
  );

  return { done: false as const, companyIds, poRows };
}

/** Status counts, the apply audit row, COMMIT/ROLLBACK and the response. */
export async function finishPoReconciliation(
  client: PoolClient,
  req: Request,
  res: Response,
  { apply, selectedCompanyId }: Pick<PoReconciliationRequest, "apply" | "selectedCompanyId">,
  { companyIds, results, repaired }: { companyIds: number[]; results: Array<Record<string, unknown>>; repaired: number }
) {
  const counts = results.reduce<Record<string, number>>((acc, result) => {
    const status = String(result.status);
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});

  if (apply && repaired > 0) {
    await client.query(
      `INSERT INTO audit_log
            (user_id, username, company_id, action, table_name, record_identifier, changes)
           VALUES ($1, $2, $3, 'reconcile', 'po_supplier_payables', $4, $5::jsonb)`,
      [
        req.session.userId,
        req.session.username || "unknown",
        selectedCompanyId,
        `po-supplier-reconciliation:${selectedCompanyId}`,
        JSON.stringify({ repaired, counts, companyIds }),
      ]
    );
  }

  if (apply) await client.query("COMMIT");
  else await client.query("ROLLBACK");

  return res.json({ dryRun: !apply, selectedCompanyId, companies: companyIds, counts, repaired, results });
}

/** The failure path: roll back, log and answer 500. */
export async function failPoSupplierReconciliation(client: PoolClient, res: Response, error: unknown) {
  await client.query("ROLLBACK").catch(() => undefined);
  logger.error("PO supplier reconciliation failed", { error });
  return res.status(500).json({ message: getErrorMessage(error) });
}
