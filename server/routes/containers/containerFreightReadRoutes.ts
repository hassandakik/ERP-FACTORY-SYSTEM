import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { activePurchaseLines } from "../../services/intercompany/activePurchaseLines";
import { activeLinkedReceipt } from "../../services/intercompany/activeLinkedReceipt";
import { parseId } from "../../lib/parseId";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import type { Express, Request } from "express";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { getAccessibleCompanyIds, isPrivilegedRole } from "../../security/companyAccessBoundary";
import { containers, containerCharges, purchaseOrders, poLineItems, suppliers } from "@shared/schema";
import { eq, and, or } from "drizzle-orm";
import {
  intercompanyTrades,
  intercompanyTradeSourcePos,
  intercompanyTradeLineLinks,
  intercompanyImportBatchContainers,
  intercompanyImportBatches,
  intercompanyDestinationReceipts,
} from "@shared/schema";
import { hasIntercompanyTradesTable } from "../../lib/intercompanyTradeAvailability";
import { registerPurchaseOrderFreightRoutes } from "./registerPurchaseOrderFreightRoutes";
import { registerContainerPurchaseOrderRoutes } from "./registerContainerPurchaseOrderRoutes";
import { getSessionUserId } from "../../lib/requestContext";
import { applyContainerCharges, linkedPoCharges, storedPoCharges } from "./purchaseOrderDetailCharges";
import { readPurchaseOrderEditVersionForClient } from "../../services/accounting/voucher/voucherEditVersion";
import { linkedEditFreightContext } from "../../services/containers/purchaseOrderLinkedEdit";
import { buildLinkedPoEditContext } from "./linkedPoEditContext";

export function registerContainerFreightReadRoutes(app: Express) {
  registerPurchaseOrderFreightRoutes(app);
  registerPurchaseOrderDetailRoutes(app);
}

function registerPurchaseOrderDetailRoutes(app: Express) {
  // ── Global PO / Parent JV sync-all endpoint ──────────────────────────────
  // Scans every PO in the current company, recalculates exact amounts, and
  // updates only mismatched local vouchers + mismatched parent INTERCO-PARENT
  // vouchers. Idempotent — safe to run multiple times.

  registerContainerPurchaseOrderRoutes(app);
  // Export single container with all details (JSON)

  app.get("/api/purchase-orders/:id", requireAuth, async (req, res) => {
    try {
      const id = parseId(req.params.id);
      if (id === null) return res.status(400).json({ message: "Invalid id" });
      if (isNaN(id)) {
        return res.status(400).json({ message: "Invalid purchase order ID" });
      }
      // Check role permissions - only Admin and Owner can view purchase orders
      const userRole = req.session.currentRole;
      const hasOnlyAdminOwnerCan = () => !userRole || !hasRolePermission(userRole, "company.privileged");
      if (hasOnlyAdminOwnerCan()) {
        return res.status(403).json({ message: "Only Admin and Owner can view purchase orders" });
      }

      // Read first: a write during this read makes the edit stale instead of silently lost.
      const editVersion = await readPurchaseOrderEditVersionForClient(id, Number(req.session.currentCompanyId));
      const po = await db.query.purchaseOrders.findFirst({
        where: eq(purchaseOrders.id, id),
      });

      if (!po) {
        return res.status(404).json({ message: "Purchase order not found" });
      }

      // Verify the caller belongs to the owning company. Comparing against
      // req.session.currentCompanyId alone refused purchase orders in the
      // caller's other companies, which is a read regression: the company
      // selector chooses a view, membership decides access.
      const accessiblePoCompanyIds = await getAccessibleCompanyIds(getSessionUserId(req));
      if (!accessiblePoCompanyIds.has(po.companyId)) {
        return res.status(403).json({
          message: "Access denied: Purchase order belongs to a different company",
        });
      }

      if (po.companyId !== req.session.currentCompanyId && !(await isPrivilegedInCompany(req, po.companyId))) {
        return res.status(403).json({
          message: "Access denied: Purchase order belongs to a different company",
        });
      }
      // Get line items for this PO
      let lineItems = await db.query.poLineItems.findMany({
        where: eq(poLineItems.poId, id),
      });

      // Get supplier info
      const supplier = await db.query.suppliers.findFirst({
        where: eq(suppliers.id, po.supplierId),
      });

      // Get container info
      const container = await db.query.containers.findFirst({
        where: eq(containers.id, po.containerId),
      });

      // Check if PO has no charges stored - if so, fetch from containerCharges table
      const { finalCharges, noStoredCharges } = storedPoCharges(po);
      // If all charges are 0 AND charges haven't been explicitly edited, try to fetch from containerCharges table
      // This ensures that if user edited charges to 0, we respect that instead of showing container charges
      if (noStoredCharges) {
        const containerChargesData = await db.query.containerCharges.findMany({
          where: eq(containerCharges.containerId, po.containerId),
        });
        applyContainerCharges(finalCharges, containerChargesData);
      }
      // Only the selected company's own PO can be edited from this screen.
      // Resolve its active canonical trade and line identities on the server.
      let linkedEdit = null;
      if (await hasIntercompanyTradesTable()) {
        const matches = await db
          .select({
            id: intercompanyTrades.id,
            version: intercompanyTrades.version,
            sourceCompanyId: intercompanyTrades.sourceCompanyId,
            destinationCompanyId: intercompanyTrades.destinationCompanyId,
            destinationPoId: intercompanyTrades.destinationPoId,
            originKind: intercompanyImportBatches.originKind,
            receivedId: intercompanyDestinationReceipts.id,
          })
          .from(intercompanyTrades)
          .innerJoin(
            intercompanyImportBatchContainers,
            eq(intercompanyImportBatchContainers.tradeId, intercompanyTrades.id)
          )
          .innerJoin(
            intercompanyImportBatches,
            eq(intercompanyImportBatches.id, intercompanyImportBatchContainers.batchId)
          )
          .leftJoin(intercompanyTradeSourcePos, eq(intercompanyTradeSourcePos.tradeId, intercompanyTrades.id))
          .leftJoin(
            intercompanyDestinationReceipts,
            and(eq(intercompanyDestinationReceipts.tradeId, intercompanyTrades.id), activeLinkedReceipt())
          )
          .where(
            and(
              eq(intercompanyTrades.physicalContainerId, po.containerId),
              eq(intercompanyTrades.state, "active"),
              or(
                and(
                  eq(intercompanyTrades.destinationCompanyId, po.companyId),
                  eq(intercompanyTrades.destinationPoId, po.id)
                ),
                and(
                  eq(intercompanyTrades.sourceCompanyId, po.companyId),
                  eq(intercompanyTradeSourcePos.sourcePoId, po.id)
                )
              )
            )
          );
        const unique = [...new Map(matches.map((row) => [row.id, row])).values()];
        if (unique.length > 1) return res.status(409).json({ message: "Ambiguous linked PO identity" });
        if (unique.length === 1) {
          const trade = unique[0];
          const { rows, links, localIds, lines, source } = await editorRows(trade.id, po.companyId === trade.sourceCompanyId, lineItems);
          lineItems = lines;
          const identity = {
            initiatingCompanyId: Number(req.session.currentCompanyId),
            actorUserId: String(req.session.userId),
            actorRole: String(req.session.currentRole),
          };
          const freightContext = await linkedEditFreightContext({ trade, po, identity });
          linkedEdit = buildLinkedPoEditContext({
            trade,
            freightContext,
            source,
            rows,
            linkCount: links.length,
            localCount: localIds.size,
            po,
            container,
            identity,
          });
        }
      }
      const buildPoLinkedEditItemsResponse = () => ({
        ...po,
        editVersion,
        linkedEdit,
        items: lineItems,
        ...purchaseOrderHeader(supplier, container),
        ...(linkedEdit ? linkedPoCharges(po) : finalCharges),
        itemsTotal: displayItemsTotal(po.itemsTotal),
      });
      res.json(buildPoLinkedEditItemsResponse());
    } catch (error: unknown) {
      logger.error("Get PO error:", { error: error });
      sendHttpError(res, error);
    }
  });
}

/**
 * The role gate of the detail route reads req.session.currentRole, which is the
 * role held in the *selected* company. Membership in another company is enough
 * to reach that company's purchase orders, so a caller who is Admin here and an
 * ordinary member there would otherwise read them on the strength of this
 * company's role. For a purchase order outside the selected company, the
 * privileged role is required in the company that owns it.
 */
async function isPrivilegedInCompany(req: Request, companyId: number): Promise<boolean> {
  const companyRoles = await storage.getUserCompaniesWithRoles(getSessionUserId(req));
  const owningRole = companyRoles.find((entry) => Number(entry.companyId) === companyId)?.role;
  return (
    companyRoles.some((entry) => hasRolePermission(entry.role, "system.developer")) || isPrivilegedRole(owningRole)
  );
}

function purchaseOrderHeader(
  supplier: Pick<typeof suppliers.$inferSelect, "legalName" | "code"> | undefined,
  container: Pick<typeof containers.$inferSelect, "containerNumber"> | null | undefined
) {
  return {
    supplierName: supplier?.legalName || "Unknown Supplier",
    supplierCode: supplier?.code || "",
    containerNumber: container?.containerNumber || "",
  };
}
function displayItemsTotal(value: typeof purchaseOrders.$inferSelect.itemsTotal) {
  return value?.toString() || "0";
}

async function editorRows(tradeId: number, source: boolean, lineItems: (typeof poLineItems.$inferSelect)[]) {
  const allLinks = await db
    .select()
    .from(intercompanyTradeLineLinks)
    .where(eq(intercompanyTradeLineLinks.tradeId, tradeId));
  const { links, lines } = await activePurchaseLines(db, tradeId, lineItems, allLinks, source);
  lineItems = lines;
  const localIds = new Set(lineItems.map((item) => item.id));
  const rows = links
    .map((l) => ({ lineLinkId: l.id, localLineId: source ? l.sourceLineId : l.destinationLineId }))
    .filter((l) => localIds.has(l.localLineId));
  return { rows, links, localIds, lines, source };
}
