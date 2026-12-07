import { and, eq } from "drizzle-orm";
import { companies, intercompanyAuditEvents } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../db";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { withinTrustedPair } from "./getTradingSetup";
import { TradingImportError } from "./containerTradingWorkbook";
import { SUPPLIER_HISTORY_EVENT, type SupplierHistoryEvidence } from "./supplierHistoryEvidence";
import { auditDigest } from "./cutoverAuditCore";

type Payload = { targetSupplierId: number; sourceSupplierId: number; historyDigest: string; history: SupplierHistoryEvidence["history"]; rehearsalOnly?: boolean };

/** A separate archive, not a replacement for the live ledger. Only explicitly
 * committed, non-rehearsal history may be shown; no duplicate accounting rows.
 */
export async function readCentralizedSupplierHistory(input: { propertiesCompanyId: number; targetSupplierId: number; userId: string; role: string }) {
  const { propertiesCompanyId, targetSupplierId, userId, role } = input;
  if (role !== "Developer") throw new TradingImportError(403, "Historical cross-company archive requires Developer access");
  const allowed = await getAccessibleCompanyIds(userId);
  if (!allowed.has(propertiesCompanyId)) throw new TradingImportError(403, "Properties company is not authorized");
  return withinTrustedPair(propertiesCompanyId, [...allowed].filter((id) => id !== propertiesCompanyId), async () => {
    const [company] = await db.select({ id: companies.id }).from(companies).where(and(eq(companies.id, propertiesCompanyId), eq(companies.companyType, "properties"), eq(companies.active, true)));
    const [target] = await db.select({ id: companyScopedSuppliers.id }).from(companyScopedSuppliers).where(and(eq(companyScopedSuppliers.id, targetSupplierId), eq(companyScopedSuppliers.companyId, propertiesCompanyId)));
    if (!company || !target) throw new TradingImportError(404, "Properties supplier not found");
    const events = await db.select({ eventKey: intercompanyAuditEvents.eventKey, payload: intercompanyAuditEvents.payload }).from(intercompanyAuditEvents)
      .where(and(eq(intercompanyAuditEvents.sourceCompanyId, propertiesCompanyId), eq(intercompanyAuditEvents.eventType, SUPPLIER_HISTORY_EVENT), eq(intercompanyAuditEvents.sourceReference, String(targetSupplierId))))
      .orderBy(intercompanyAuditEvents.id).limit(1001);
    if (events.length > 1000) throw new TradingImportError(409, "Historical archive requires partitioned retrieval");
    const histories: Array<{ historyDigest: string; history: SupplierHistoryEvidence["history"] }> = [];
    const seen = new Set<number>();
    for (const event of events) {
      const payload = event.payload as Payload;
      if (payload.rehearsalOnly !== false) continue;
      const h = payload.history;
      if (!h || h.targetSupplierId !== targetSupplierId || h.propertiesCompanyId !== propertiesCompanyId ||
        payload.sourceSupplierId !== h.sourceSupplierId || payload.targetSupplierId !== targetSupplierId ||
        h.displayOnly !== true || h.countsInCurrentLedger !== false || auditDigest(h) !== payload.historyDigest ||
        seen.has(h.sourceSupplierId)) throw new TradingImportError(409, "Historical archive failed integrity verification");
      if (!allowed.has(h.sourceCompanyId) || h.rows.some((row) => !allowed.has(row.companyId)) ||
        h.purchaseOrders.some((po) => !allowed.has(po.companyId)) ||
        h.originalBalanceByCompany.some((row) => !allowed.has(row.companyId))) throw new TradingImportError(403, "Historical posting company is not authorized");
      seen.add(h.sourceSupplierId);
      histories.push({ historyDigest: payload.historyDigest, history: h });
    }
    return { targetSupplierId, propertiesCompanyId, histories, displayOnly: true, countsInCurrentLedger: false };
  });
}
