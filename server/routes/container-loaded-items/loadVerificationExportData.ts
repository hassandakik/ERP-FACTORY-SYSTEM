// Extracted from ./registerContainerVerificationExportRoutes.ts
import type { Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { parseId, parseOptionalId } from "../../lib/parseId";
import { containers, supplierProformas, suppliers } from "@shared/schema";
import { verifyContainerOwnership } from "../../services/container-loaded-items/_helpers";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { loadComparison, buildComparisonRows } from "../../services/container-loaded-items/loadVerificationExportData";

export async function loadVerificationExportData(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  const supplierId = parseId(req.params.supplierId);
  if (supplierId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  const containerId = parseId(req.params.containerId);
  if (containerId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  const proformaId = parseOptionalId(req.query.proformaId);
  if (!proformaId) return { done: true as const, value: res.status(400).json({ message: "proformaId required" }) };

  if (!(await verifyContainerOwnership(containerId, companyId)))
    return { done: true as const, value: res.status(403).json({ message: "Access denied" }) };

  const [proforma] = await db
    .select()
    .from(supplierProformas)
    .where(
      and(
        eq(supplierProformas.id, proformaId),
        sql`(${supplierProformas.companyId} = ${companyId} OR (${supplierProformas.destinationCompanyId} = ${companyId} AND EXISTS (SELECT 1 FROM companies child WHERE child.id = ${companyId} AND child.parent_company_id = ${supplierProformas.companyId})))`
      )
    );
  if (!proforma) return { done: true as const, value: res.status(404).json(apiError("PROFORMA_NOT_FOUND")) };

  const [container] = await db.select().from(containers).where(eq(containers.id, containerId));
  const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));

  const comparison = await loadComparison(proformaId, containerId, companyId, proforma);

  const { overloaded, lessLoaded, notRequested, priceDiffs, fullComparison } = buildComparisonRows(comparison);
  return {
    done: false as const,
    supplierId,
    containerId,
    proforma,
    container,
    supplier,
    overloaded,
    lessLoaded,
    notRequested,
    priceDiffs,
    fullComparison,
  };
}
