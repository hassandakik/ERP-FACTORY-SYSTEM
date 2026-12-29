import { projectPartialReturnDetail } from "../../services/containers/projectPartialReturnDetail";
import { browserReceivingFingerprint } from "../../offline/browserSync/browserReceivingSnapshot";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { RequestHandler } from "express";
import type { Container } from "@shared/schema";
import { parseId } from "../../lib/parseId";
import { sendHttpError } from "../../lib/httpHandlers";
import { storage } from "../../storage";
import { testCutoverTarget } from "../../services/intercompany/propertiesTestCutoverAuthority";
import { hasIntercompanyTradesTable } from "../../lib/intercompanyTradeAvailability";
import {
  activeLinkedReceiptForTrade,
  containerOffloadRecordId,
  findActiveLinkedTrades,
  findVisibleContainer,
  linkedContainerSold,
  linkedReceiptLocalCharges,
  linkedTradeOriginKind,
  type LinkedContainerReceipt,
  type LinkedContainerTrade,
} from "../../services/containers/containerDetailReads";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

type CompanyPo = Awaited<ReturnType<typeof storage.getPurchaseOrdersByContainerForCompany>>[number];

type LinkedTradeEvidence = {
  origin: string | undefined;
  receipt: LinkedContainerReceipt | undefined;
  localCharges: unknown;
  sold: boolean;
};

/**
 * The POs a company sees. Destination views must show the local resale
 * PO/supplier, not the Properties external creditor (the canonical record is
 * not changed); null when that single PO is not the company's to see.
 */
function visiblePurchaseOrders(
  companyPos: CompanyPo[],
  trade: LinkedContainerTrade | undefined,
  companyId: number,
  destinationView: boolean
): CompanyPo[] | null {
  if (!destinationView) return companyPos;
  const pos = companyPos.filter((po) => po.id === trade?.destinationPoId);
  return trade && trade.destinationCompanyId === companyId && pos.length === 1 ? pos : null;
}

/** Origin, active receipt, recorded local charges (destination view only) and sale of a linked trade. */
async function linkedTradeEvidence(
  trade: LinkedContainerTrade | undefined,
  destinationView: boolean
): Promise<LinkedTradeEvidence> {
  if (!trade) return { origin: undefined, receipt: undefined, localCharges: undefined, sold: false };
  const origin = await linkedTradeOriginKind(trade.id);
  const receipt = await activeLinkedReceiptForTrade(trade);
  if (!receipt) return { origin, receipt, localCharges: undefined, sold: false };
  const localCharges = destinationView ? await linkedReceiptLocalCharges(trade, receipt.id) : undefined;
  const sold = await linkedContainerSold(trade, receipt.id);
  return { origin, receipt, localCharges, sold };
}

/** The container as the company sees it: the local supplier, and an active receipt's status and date. */
function visibleContainer(
  container: Container,
  pos: CompanyPo[],
  { receipt, sold }: LinkedTradeEvidence,
  destinationView: boolean
) {
  return {
    ...container,
    ...(destinationView ? { supplierId: pos[0].supplierId } : {}),
    ...(receipt && !receipt.suspended ? { status: sold ? "SOLD" : "OFFLOADED", offloadDate: receipt.postingDate } : {}),
  };
}

/** The offload id the frontend links to; a destination receipt without an offload record links by -receipt id. */
async function detailOffloadId(
  container: Container,
  receipt: LinkedContainerReceipt | undefined,
  destinationView: boolean
): Promise<number | null> {
  const destinationReceipt = receipt && destinationView ? receipt : undefined;
  if (container.status !== "OFFLOADED" && !destinationReceipt) return null;
  const offloadId = await containerOffloadRecordId(container.id);
  return offloadId ?? (destinationReceipt ? -destinationReceipt.id : null);
}

/** Sale and exact correction apply to an active (not suspended) unsold historical receipt. */
function saleAndCorrectionAvailable({ origin, receipt, sold }: LinkedTradeEvidence, destinationView: boolean) {
  return (
    destinationView &&
    receipt !== undefined &&
    !receipt.suspended &&
    !sold &&
    origin === "historical-po" &&
    testCutoverTarget()
  );
}

/** The linked receipt; local charge fields only for the destination view. */
function receivedView({ receipt, localCharges }: LinkedTradeEvidence, destinationView: boolean) {
  if (!receipt) return null;
  return {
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
  };
}

function linkedTradeView(trade: LinkedContainerTrade, evidence: LinkedTradeEvidence, destinationView: boolean) {
  return {
    ...trade,
    originKind: evidence.origin,
    ...(saleAndCorrectionAvailable(evidence, destinationView)
      ? { saleAvailable: true, correctionAvailable: true }
      : {}),
    received: receivedView(evidence, destinationView),
    destinationView,
  };
}

/** Container details with POs, line items and charges; intercompany destination views show the local resale PO. */
export const getContainerDetail: RequestHandler = async (req, res, next) => {
  // The all-containers Excel export is registered later (containerDocumentsRoutes);
  // without this it answered 400 "Invalid id" here and could never be reached.
  if (req.params.id === "export-all") return next();
  try {
    const containerId = parseId(req.params.id);
    if (containerId === null) return res.status(400).json({ message: "Invalid id" });
    const companyId = req.session.currentCompanyId;
    if (!companyId) return sendNoCompanySelected(res);

    // The production ERP may not have the optional intercompany tables.
    // Build owner-only SQL in that case, without referencing a missing table.
    const hasTradeTable = await hasIntercompanyTradesTable();
    const container = await findVisibleContainer(containerId, companyId, hasTradeTable);
    if (!container) return res.status(404).json({ message: "Container not found" });

    const linked = await findActiveLinkedTrades(hasTradeTable, containerId, container.companyId, companyId);
    if (linked.length > 1)
      return res.status(409).json({ message: "Container has ambiguous active linked purchase orders" });
    const trade = linked[0];
    const companyPos = await storage.getPurchaseOrdersByContainerForCompany(containerId, companyId);
    const destinationView = container.companyId !== companyId;
    const pos = visiblePurchaseOrders(companyPos, trade, companyId, destinationView);
    if (!pos) return res.status(404).json({ message: "Container not found" });

    const evidence = await linkedTradeEvidence(trade, destinationView);
    const charges = await storage.getChargesByContainer(containerId);
    const allLineItems = await Promise.all(pos.map((po) => storage.getLineItemsByPO(po.id)));
    const projection = await projectPartialReturnDetail({
      container,
      pos,
      allLineItems,
      charges,
      trade,
      destinationView,
    });
    const posWithItems = projection.pos;
    // The offload id lets the frontend link to the offload detail page.
    const offloadId = await detailOffloadId(container, evidence.receipt, destinationView);

    res.json({
      container: { ...visibleContainer(container, pos, evidence, destinationView), ...projection.containerFields },
      pos: posWithItems,
      charges: projection.charges,
      // Only ordinary, own-company, prepared USD receipts get this
      // precondition. The server verifies it again while holding write locks.
      ...(process.env.OFFLINE_BROWSER_SYNC_ENABLED === "1" &&
      !trade &&
      !destinationView &&
      hasRolePermission(req.session.currentRole, "system.admin")
        ? { offlineReceivingFingerprint: browserReceivingFingerprint(companyId, container, posWithItems, charges) }
        : {}),

      offloadId,
      ...(trade ? { linkedTrade: linkedTradeView(trade, evidence, destinationView) } : {}),
    });
  } catch (error: unknown) {
    sendHttpError(res, error);
  }
};
