// Extracted from ../../routes/containers/containerFreightWriteRoutes.ts
import { HttpError } from "../../lib/httpHandlers";
import { containers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { syncIntercoParentVoucher } from "../../routes/containers/containerHelpers";
import { updateLockedPurchaseOrder } from "../../routes/containers/updateLockedPurchaseOrder";
import type { DbTransaction } from "../../db";
export async function syncFreightParentTx(
  tx: DbTransaction,
  req: Parameters<typeof updateLockedPurchaseOrder>[0]["req"],
  edit: Parameters<typeof updateLockedPurchaseOrder>[0]["cfw1"],
  linkedParentCompanyId: Parameters<typeof updateLockedPurchaseOrder>[0]["linkedParentCompanyId"]
) {
  const { existingPO, newHasParentFreight, newFreightParentAccountId, newGrandTotal, newFreight } = edit;
  // ── Inter-company sync — runs unconditionally after every charges-only update.
  // (Branch 1/items path runs its own sync inside the transaction above.)
  // Pass grossTotal (not supplierTotal) so the DR subsidiary entry is correct,
  // and include freight opts so the parent CR is split between supplier + freight account.
  {
    const _b2ParentId = linkedParentCompanyId;
    if (_b2ParentId && existingPO.companyId !== _b2ParentId) {
      const _b2NewPoNum =
        req.body.poNumber && req.body.poNumber !== existingPO.poNumber ? (req.body.poNumber as string) : null;
      const _b2PoNums = _b2NewPoNum ? [existingPO.poNumber, _b2NewPoNum] : existingPO.poNumber;
      const _b2ContainerRow = existingPO.containerId
        ? (
            await tx
              .select({ containerNumber: containers.containerNumber })
              .from(containers)
              .where(eq(containers.id, existingPO.containerId))
              .limit(1)
          )[0]
        : undefined;
      const _b2Sync = await syncIntercoParentVoucher(
        tx,
        _b2PoNums,
        newGrandTotal,
        _b2ContainerRow?.containerNumber,
        newHasParentFreight && newFreightParentAccountId
          ? {
              freightAmount: newFreight,
              freightParentAccountId: newFreightParentAccountId,
              subsidiaryCompanyId: existingPO.companyId,
            }
          : undefined,
        _b2ParentId,
        existingPO.companyId
      );
      if (!_b2Sync.found) {
        throw new HttpError(
          409,
          "Parent intercompany journal missing for this container; purchase-order edit was not saved."
        );
      }
    }
  }
}
