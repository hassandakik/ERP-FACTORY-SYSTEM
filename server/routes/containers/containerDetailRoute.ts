import type { RequestHandler } from "express";
import { activeLinkedReceipt } from "../../services/intercompany/activeLinkedReceipt";
import {
  linkedReceiptEffectiveDate,
  linkedReceiptEffectiveSuspended,
  linkedReceiptEffectiveVersion,
} from "../../services/intercompany/linkedReceiptEffectiveFields";
import { parseId } from "../../lib/parseId";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import {
  containers,
  containerOffloads,
  intercompanyTrades,
  intercompanyDestinationReceipts,
  intercompanyImportBatchContainers,
  intercompanyImportBatches,
  intercompanyAuditEvents,
} from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { testCutoverTarget } from "../../services/intercompany/propertiesTestCutoverAuthority";
import { hasIntercompanyTradesTable } from "../../lib/intercompanyTradeAvailability";
import { containerDetailVisibilityCondition } from "../../lib/containerDetailVisibilityCondition";

/** Container details with POs, line items and charges; intercompany destination views show the local resale PO. */
export const getContainerDetail: RequestHandler = async (req, res, next) => {
  // The all-containers Excel export is registered later (containerDocumentsRoutes);
  // without this it answered 400 "Invalid id" here and could never be reached.
  if (req.params.id === "export-all") return next();
  try {
    const containerId = parseId(req.params.id);
    if (containerId === null) return res.status(400).json({ message: "Invalid id" });
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });

    // The production ERP may not have the optional intercompany tables.
    // Build owner-only SQL in that case, without referencing a missing table.
    const hasTradeTable = await hasIntercompanyTradesTable();
    const [container] = await db
      .select()
      .from(containers)
      .where(containerDetailVisibilityCondition(containerId, companyId, hasTradeTable))
      .limit(1);

    if (!container) {
      return res.status(404).json({ message: "Container not found" });
    }

    const linked = hasTradeTable
      ? await db
          .select({
            id: intercompanyTrades.id,
            version: intercompanyTrades.version,
            relationshipId: intercompanyTrades.relationshipId,
            sourceCompanyId: intercompanyTrades.sourceCompanyId,
            destinationCompanyId: intercompanyTrades.destinationCompanyId,
            destinationPoId: intercompanyTrades.destinationPoId,
          })
          .from(intercompanyTrades)
          .where(
            and(
              eq(intercompanyTrades.physicalContainerId, containerId),
              eq(intercompanyTrades.sourceCompanyId, container.companyId),
              eq(intercompanyTrades.state, "active"),
              sql`(${intercompanyTrades.sourceCompanyId}=${companyId} OR ${intercompanyTrades.destinationCompanyId}=${companyId})`
            )
          )
          .limit(2)
      : [];
    if (linked.length > 1)
      return res.status(409).json({ message: "Container has ambiguous active linked purchase orders" });
    const trade = linked[0];
    const companyPos = await storage.getPurchaseOrdersByContainerForCompany(containerId, companyId);
    // Destination views must show the local resale PO/supplier, not the
    // Properties external creditor. The canonical record is not changed.
    const destinationView = container.companyId !== companyId;
    const pos = destinationView ? companyPos.filter((po) => po.id === trade?.destinationPoId) : companyPos;
    if (destinationView && (!trade || trade.destinationCompanyId !== companyId || pos.length !== 1))
      return res.status(404).json({ message: "Container not found" });
    const origin = trade
      ? (
          await db
            .select({ kind: intercompanyImportBatches.originKind })
            .from(intercompanyImportBatchContainers)
            .innerJoin(
              intercompanyImportBatches,
              eq(intercompanyImportBatches.id, intercompanyImportBatchContainers.batchId)
            )
            .where(eq(intercompanyImportBatchContainers.tradeId, trade.id))
            .limit(1)
        )[0]?.kind
      : undefined;
    const receipt = trade
      ? (
          await db
            .select({
              id: intercompanyDestinationReceipts.id,
              postingDate: linkedReceiptEffectiveDate,
              suspended: linkedReceiptEffectiveSuspended,
              lifecycleVersion: linkedReceiptEffectiveVersion,
              locationId: intercompanyDestinationReceipts.locationId,
              landedCost: intercompanyDestinationReceipts.landedCost,
              localChargeTotal: intercompanyDestinationReceipts.localChargeTotal,
              localChargeVoucherId: intercompanyDestinationReceipts.localChargeVoucherId,
            })
            .from(intercompanyDestinationReceipts)
            .innerJoin(
              intercompanyTrades,
              and(
                eq(intercompanyTrades.id, intercompanyDestinationReceipts.tradeId),
                eq(intercompanyTrades.destinationCompanyId, intercompanyDestinationReceipts.destinationCompanyId),
                eq(intercompanyTrades.relationshipId, intercompanyDestinationReceipts.relationshipId)
              )
            )
            .where(
              and(
                eq(intercompanyDestinationReceipts.tradeId, trade.id),
                eq(intercompanyDestinationReceipts.destinationCompanyId, trade.destinationCompanyId),
                activeLinkedReceipt()
              )
            )
            .orderBy(sql`${intercompanyDestinationReceipts.id} DESC`)
            .limit(1)
        )[0]
      : undefined;
    const receiptAudit =
      trade && receipt && destinationView
        ? (
            await db
              .select({
                payload: sql<unknown>`coalesce((select edit.payload from intercompany_audit_events edit
          where edit.event_type='linked-transport-edit' and edit.source_reference=${String(receipt.id)}
            and edit.source_company_id=${trade.sourceCompanyId}
            and edit.relationship_id=${trade.relationshipId}
          order by edit.id desc limit 1),${intercompanyAuditEvents.payload})`,
              })
              .from(intercompanyAuditEvents)
              .where(
                and(
                  eq(intercompanyAuditEvents.eventKey, "ic-destination-stock-received:" + receipt.id),
                  eq(intercompanyAuditEvents.eventType, "intercompany-destination-stock-received"),
                  eq(intercompanyAuditEvents.relationshipId, trade.relationshipId),
                  eq(intercompanyAuditEvents.sourceCompanyId, trade.sourceCompanyId)
                )
              )
              .limit(1)
          )[0]
        : undefined;
    const localCharges = (receiptAudit?.payload as { localCharges?: unknown } | undefined)?.localCharges;
    const sold =
      trade && receipt
        ? (
            await db
              .select({ id: intercompanyAuditEvents.id })
              .from(intercompanyAuditEvents)
              .where(
                and(
                  eq(intercompanyAuditEvents.eventKey, "ic-linked-container-sold:" + trade.id),
                  eq(intercompanyAuditEvents.eventType, "intercompany-linked-container-sold"),
                  eq(intercompanyAuditEvents.relationshipId, trade.relationshipId),
                  eq(intercompanyAuditEvents.sourceCompanyId, trade.sourceCompanyId),
                  sql`${intercompanyAuditEvents.payload}->>'receiptId'=${String(receipt.id)}`
                )
              )
              .limit(1)
          ).length === 1
        : false;
    const visibleContainer = {
      ...container,
      ...(destinationView ? { supplierId: pos[0].supplierId } : {}),
      ...(receipt && !receipt.suspended
        ? { status: sold ? "SOLD" : "OFFLOADED", offloadDate: receipt.postingDate }
        : {}),
    };
    const charges = await storage.getChargesByContainer(containerId);

    // Get line items for all POs
    const allLineItems = await Promise.all(pos.map((po) => storage.getLineItemsByPO(po.id)));

    const posWithItems = pos.map((po, index) => ({
      ...po,
      items: allLineItems[index],
    }));

    // Fetch offload ID so the frontend can link to the offload detail page
    let offloadId: number | null = null;
    if (container.status === "OFFLOADED" || (receipt && destinationView)) {
      const [offloadRow] = await db
        .select({ id: containerOffloads.id })
        .from(containerOffloads)
        .where(eq(containerOffloads.containerId, containerId))
        .limit(1);
      offloadId = offloadRow?.id ?? (receipt && destinationView ? -receipt.id : null);
    }

    res.json({
      container: visibleContainer,
      pos: posWithItems,
      charges,
      offloadId,
      ...(trade
        ? {
            linkedTrade: {
              ...trade,
              originKind: origin,
              // Sale and exact correction apply to an active (not suspended) unsold historical receipt.
              ...(destinationView &&
              receipt &&
              !receipt.suspended &&
              !sold &&
              origin === "historical-po" &&
              testCutoverTarget()
                ? { saleAvailable: true, correctionAvailable: true }
                : {}),
              received: receipt
                ? {
                    id: receipt.id,
                    postingDate: receipt.postingDate,
                    suspended: receipt.suspended,
                    lifecycleVersion: receipt.lifecycleVersion,
                    locationId: receipt.locationId,
                    landedCost: receipt.landedCost,
                    ...(destinationView
                      ? {
                          localChargeTotal: receipt.localChargeTotal,
                          localChargeVoucherId: receipt.localChargeVoucherId,
                          localCharges: Array.isArray(localCharges) ? localCharges : undefined,
                        }
                      : {}),
                  }
                : null,
              destinationView,
            },
          }
        : {}),
    });
  } catch (error: unknown) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
};
