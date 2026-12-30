import { purchaseFreightAmounts } from "./purchaseFreightAmounts";
// Extracted from ./containerFreightWriteRoutes.ts: a stage of containerFreightWriteRoutes.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { parseId } from "../../lib/parseId";
import { db } from "../../db";
import { storage } from "../../storage";
import { ledgerAccounts } from "@shared/schema";
import type { InsertPurchaseOrder } from "@shared/schema";
import { eq, and, inArray, sql } from "drizzle-orm";
import { differsByMoreThanTolerance as differs } from "../../services/containers/updateIntercoParentVoucherAmount";
import { toMoney } from "../../lib/money";
import { assertCurrentPurchaseOrderVersion } from "../../services/accounting/voucher/assertEditVersion";
import { expectedVoucherVersion } from "../../services/accounting/voucher/voucherEditVersion";
import { applyPurchaseOrderItemsUpdate } from "./purchaseOrderItemsUpdate";
import { assertZmwPurchaseEditAllowed, convertNativeChargeEdits } from "./purchaseOrderZmwEdit";
import type { Request, Response } from "express";
import { getSessionCompanyId } from "../../lib/requestContext";

export async function containerFreightWriteRoutesStep({ req, res }: { req: Request; res: Response }) {
  const id = parseId(req.params.id);
  if (id === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  if (isNaN(id)) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid purchase order ID" }) };
  }

  const existingPO = await storage.getPurchaseOrderByIdForCompany(id, getSessionCompanyId(req));
  if (!existingPO) {
    return { done: true as const, value: res.status(404).json({ message: "Purchase order not found" }) };
  }
  const heldFreight = await refuseLegacyFreightChange(req, res, existingPO);
  if (heldFreight) return heldFreight;

  // Verify purchase order belongs to current company
  if (existingPO.companyId !== req.session.currentCompanyId) {
    return {
      done: true as const,
      value: res.status(403).json({
        message: "Access denied: Purchase order belongs to a different company",
      }),
    };
  }

  // A posted Kwacha PO keeps its currency and locked rate (409 otherwise).
  const nativeZmw = assertZmwPurchaseEditAllowed(existingPO, req.body);

  // Check edit permissions based on role
  const userRole = req.session.currentRole;
  if (!userRole) {
    return { done: true as const, value: res.status(403).json({ message: "User role not found" }) };
  }

  // Only Admin and Owner can edit purchase orders
  if (!hasRolePermission(userRole, "company.privileged")) {
    return {
      done: true as const,
      value: res.status(403).json({ message: "Only Admin and Owner can edit purchase orders" }),
    };
  }

  // The container lock of purchaseOrderEditConcurrencyGuard.ts is held for the
  // whole request, so no other edit can commit between this check and the write.
  await assertCurrentPurchaseOrderVersion(db, existingPO, {
    expectedVersion: expectedVoucherVersion(req.body),
    route: "PATCH /api/purchase-orders/:id",
  });

  // Check if container is offloaded - if so, prevent stock item changes that would cause import cycle imbalance
  const container = await storage.getContainerByIdForCompany(existingPO.containerId, getSessionCompanyId(req));
  const matchesIsArray = () => container?.status === "OFFLOADED" && Array.isArray(req.body.items);
  if (matchesIsArray()) {
    const refusal = await checkOffloadedItems(req, res, id);
    if (refusal) return refusal;
  }
  // Update line items if provided. The items path reprices the whole PO and
  // is a complete response on its own; it lives in ./purchaseOrderItemsUpdate.
  if (req.body.items && Array.isArray(req.body.items)) {
    return { done: true as const, value: res.json(await applyPurchaseOrderItemsUpdate(req, { id, existingPO })) };
  }

  if (id===1072 && existingPO.companyId===13) return {done:true as const,value:res.status(409).json({message:"Save the full PO in the order editor so the Angola sale is updated together."})};
  // Charge-only Kwacha edits: keep the native amounts and rewrite the
  // request's charges to historical USD at the locked rate before the
  // existing voucher, parent and inventory synchronizers run.
  const resolveNativeChargeChanges = () => (nativeZmw ? convertNativeChargeEdits(existingPO, req.body) : {});
  const nativeChargeChanges: Partial<InsertPurchaseOrder> = resolveNativeChargeChanges();
  const allowedUpdates = allowedPurchaseUpdates(req, nativeChargeChanges);
  const invalid = await checkFreightAccounts(allowedUpdates, existingPO.companyId, res);
  if (invalid) return invalid;
  const chargesWereEdited = chargeFieldsPresent(req);
  const applyChargesWereEdited = () => {
    if (chargesWereEdited) {
      allowedUpdates.chargesEdited = true;
    }
  };
  applyChargesWereEdited();

  return {
    done: false as const,
    id,
    existingPO,
    container,
    allowedUpdates,
    chargesWereEdited,
    ...purchaseFreightAmounts(req, existingPO),
  };
}

/**
 * A protected legacy PO keeps its original vouchers; its freight changes only
 * through the reviewed historical freight adjustment.
 */
async function refuseLegacyFreightChange(
  req: Request,
  res: Response,
  existingPO: { id: number; freight: string | null }
) {
  if (req.body?.freight === undefined) return null;
  if (!differs(toMoney(req.body.freight), toMoney(existingPO.freight ?? "0"))) return null;
  const held = await db.execute<{ held: boolean }>(
    sql`SELECT EXISTS(SELECT 1 FROM public.properties_cutover_po_history h WHERE h.po_id=${existingPO.id}) AS held`
  );
  if (!held.rows[0]?.held) return null;
  return {
    done: true as const,
    value: res.status(409).json({
      code: "HISTORICAL_PO_FREIGHT_ADJUSTMENT_REQUIRED",
      message:
        "This PO is protected cutover history. Change its freight with Account Migration → Legacy freight adjustment, which posts a reviewed adjustment instead of rewriting the original vouchers.",
    }),
  };
}

async function checkOffloadedItems(req: Request, res: Response, id: number) {
  const existingLineItems = await storage.getLineItemsByPO(id);
  const existingStockItemIds = new Set(existingLineItems.map((item) => item.stockItemId));

  // Check if any stock item is being changed (swapped)
  // Normalize stockItemId to number to avoid type mismatch if client sends strings
  for (const item of req.body.items) {
    const stockItemId = item.stockItemId ? Number(item.stockItemId) : null;
    if (stockItemId && !existingStockItemIds.has(stockItemId)) {
      return {
        done: true as const,
        value: res.status(400).json({
          message:
            "Cannot change stock items on an offloaded container. The inventory has already been added with the original items. Changing stock items would cause an import cycle imbalance. To fix this, first reverse the container offload, then edit the PO, then re-offload.",
        }),
      };
    }
  }
}

function allowedPurchaseUpdates(req: Request, nativeChargeChanges: Partial<InsertPurchaseOrder>) {
  // Only allow updating specific fields if no items provided
  const allowedUpdates: Partial<InsertPurchaseOrder> = { ...nativeChargeChanges };

  for (const key of [
    "poNumber",
    "itemsTotal",
    "currency",
    "status",
    "freight",
    "surcharge",
    "fumigation",
    "documentCharges",
    "discount",
    "otherCharges",
    "freightPaidBy",
  ] as const) {
    if (req.body[key] !== undefined) allowedUpdates[key] = req.body[key];
  }
  if (req.body.freightOwnAccountId !== undefined)
    allowedUpdates.freightOwnAccountId =
      req.body.freightOwnAccountId === null
        ? null
        : req.body.freightOwnAccountId
          ? Number(req.body.freightOwnAccountId)
          : null;
  if (req.body.freightParentAccountId !== undefined)
    allowedUpdates.freightParentAccountId =
      req.body.freightParentAccountId === null
        ? null
        : req.body.freightParentAccountId
          ? Number(req.body.freightParentAccountId)
          : null;

  return allowedUpdates;
}
async function checkFreightAccounts(allowedUpdates: Partial<InsertPurchaseOrder>, companyId: number, res: Response) {
  // Account references are company-owned. Validate them before changing the
  // PO so a foreign ID cannot be persisted or reach voucher accounting.
  const requestedLedgerAccountIds = [allowedUpdates.freightOwnAccountId, allowedUpdates.freightParentAccountId].filter(
    (accountId): accountId is number => typeof accountId === "number"
  );
  if (requestedLedgerAccountIds.length > 0) {
    const scopedAccounts = await db
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), inArray(ledgerAccounts.id, requestedLedgerAccountIds)));
    const scopedAccountIds = new Set(scopedAccounts.map((account) => account.id));
    if (requestedLedgerAccountIds.some((accountId) => !scopedAccountIds.has(accountId))) {
      return {
        done: true as const,
        value: res.status(400).json({
          message: "Freight ledger account must belong to the purchase order company",
        }),
      };
    }
  }
}
function chargeFieldsPresent(req: Request) {
  // Set chargesEdited flag if any charge field was modified
  const chargesWereEdited =
    req.body.freight !== undefined ||
    req.body.surcharge !== undefined ||
    req.body.fumigation !== undefined ||
    req.body.documentCharges !== undefined ||
    req.body.discount !== undefined ||
    req.body.otherCharges !== undefined;
  return chargesWereEdited;
}
