import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { activeLinkedReceipt } from "../../services/intercompany/activeLinkedReceipt";
import { parseId } from "../../lib/parseId";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import type { Express } from "express";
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
import { readHistoricalFreightContext } from "../../services/intercompany/historicalFreightAccount";
import { withTradeScope, assertTradeAccess } from "../../services/intercompany/tradeSync";
import { toMoney } from "../../lib/money";
import { registerPurchaseOrderFreightRoutes } from "./registerPurchaseOrderFreightRoutes";
import { registerContainerPurchaseOrderRoutes } from "./registerContainerPurchaseOrderRoutes";
import { getSessionUserId } from "../../lib/requestContext";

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
      if (!userRole || !hasRolePermission(userRole, "company.privileged")) {
        return res.status(403).json({ message: "Only Admin and Owner can view purchase orders" });
      }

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

      // The role gate above reads req.session.currentRole, which is the role
      // held in the *selected* company. While this route only served the
      // selected company that was the same thing. Now that membership in
      // another company is enough to reach the row, it is not: a caller who is
      // Admin here and an ordinary member elsewhere would otherwise read that
      // other company's purchase orders on the strength of this company's
      // role. So for a purchase order outside the selected company, the
      // privileged role is required in the company that owns it.
      if (po.companyId !== req.session.currentCompanyId) {
        const companyRoles = await storage.getUserCompaniesWithRoles(getSessionUserId(req));
        const isDeveloperAccount = companyRoles.some((entry) => hasRolePermission(entry.role, "system.developer"));
        const owningRole = companyRoles.find((entry) => Number(entry.companyId) === po.companyId)?.role;
        if (!isDeveloperAccount && !isPrivilegedRole(owningRole)) {
          return res.status(403).json({
            message: "Access denied: Purchase order belongs to a different company",
          });
        }
      }

      // Get line items for this PO
      const lineItems = await db.query.poLineItems.findMany({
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
      const poFreight = toMoney(po.freight).toNumber();
      const poSurcharge = toMoney(po.surcharge).toNumber();
      const poFumigation = toMoney(po.fumigation).toNumber();
      const poDocCharges = toMoney(po.documentCharges).toNumber();
      const poDiscount = toMoney(po.discount).toNumber();
      const poOtherCharges = toMoney(po.otherCharges).toNumber();

      const finalCharges = {
        freight: poFreight.toString(),
        surcharge: poSurcharge.toString(),
        fumigation: poFumigation.toString(),
        documentCharges: poDocCharges.toString(),
        discount: poDiscount.toString(),
        otherCharges: poOtherCharges.toString(),
      };

      // If all charges are 0 AND charges haven't been explicitly edited, try to fetch from containerCharges table
      // This ensures that if user edited charges to 0, we respect that instead of showing container charges
      if (
        poFreight === 0 &&
        poSurcharge === 0 &&
        poFumigation === 0 &&
        poDocCharges === 0 &&
        poDiscount === 0 &&
        poOtherCharges === 0 &&
        !po.chargesEdited
      ) {
        const containerChargesData = await db.query.containerCharges.findMany({
          where: eq(containerCharges.containerId, po.containerId),
        });

        for (const charge of containerChargesData) {
          const amount = toMoney(charge.amount).toNumber();
          switch (charge.chargeType) {
            case "Freight":
              finalCharges.freight = Math.abs(amount).toString();
              break;
            case "Surcharge":
              finalCharges.surcharge = Math.abs(amount).toString();
              break;
            case "Fumigation":
              finalCharges.fumigation = Math.abs(amount).toString();
              break;
            case "Document Charges":
              finalCharges.documentCharges = Math.abs(amount).toString();
              break;
            case "Discount":
              finalCharges.discount = Math.abs(amount).toString();
              break;
            case "Other Charges":
              finalCharges.otherCharges = Math.abs(amount).toString();
              break;
          }
        }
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
          const links = await db
            .select()
            .from(intercompanyTradeLineLinks)
            .where(eq(intercompanyTradeLineLinks.tradeId, trade.id));
          const source = po.companyId === trade.sourceCompanyId;
          const localIds = new Set(lineItems.map((item) => item.id));
          const rows = links
            .map((l) => ({ lineLinkId: l.id, localLineId: source ? l.sourceLineId : l.destinationLineId }))
            .filter((l) => localIds.has(l.localLineId));
          const identity = {
            initiatingCompanyId: Number(req.session.currentCompanyId),
            actorUserId: String(req.session.userId),
            actorRole: String(req.session.currentRole),
          };
          let freightContext = null;
          if (trade.originKind === "historical-po" && po.companyId === identity.initiatingCompanyId) {
            await assertTradeAccess(trade.id, identity);
            freightContext = await withTradeScope(identity, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
              readHistoricalFreightContext(
                db,
                { tradeId: trade.id, containerId: po.containerId, propertiesId: trade.sourceCompanyId },
                true
              )
            );
          }
          linkedEdit = {
            tradeId: trade.id,
            version: trade.version,
            originKind: trade.originKind,
            freightContext,
            editable:
              po.companyId === req.session.currentCompanyId &&
              container?.status === "OTW" &&
              po.status === "Open" &&
              trade.receivedId === null &&
              rows.length > 0 &&
              rows.length === links.length &&
              rows.length === localIds.size &&
              new Set(rows.map((r) => r.localLineId)).size === rows.length,
            rows,
          };
        }
      }
      res.json({
        ...po,
        linkedEdit,
        items: lineItems,
        supplierName: supplier?.legalName || "Unknown Supplier",
        supplierCode: supplier?.code || "",
        containerNumber: container?.containerNumber || "",
        ...(linkedEdit
          ? {
              freight: po.freight ?? "0",
              surcharge: po.surcharge ?? "0",
              fumigation: po.fumigation ?? "0",
              documentCharges: po.documentCharges ?? "0",
              discount: po.discount ?? "0",
              otherCharges: po.otherCharges ?? "0",
            }
          : finalCharges),
        itemsTotal: po.itemsTotal?.toString() || "0",
      });
    } catch (error: unknown) {
      logger.error("Get PO error:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
