import { db } from "../../../../db";
import { customerOrders } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { HttpError } from "../../../../lib/httpHandlers";
import { assertCustomRecordDeletion } from "../../../security/customBusinessActionGate";
import { releaseDeletedOrderBales } from "../../factoryStockState";
import { logAudit } from "../../../helpers/auditHelpers";

interface DeleteCustomerOrderInput {
  orderId: number;
  companyId: number;
  verifiedDelete: true | undefined;
  userId: string;
  sessionUsername: string | undefined;
}

export function deleteCustomerOrder({
  orderId,
  companyId,
  verifiedDelete,
  userId,
  sessionUsername,
}: DeleteCustomerOrderInput) {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(customerOrders)
      .where(
        and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId), isNull(customerOrders.deletedAt))
      )
      .for("update");
    // Both conditions are caller errors, and throwing plain Errors from
    // inside the transaction meant the catch reported them as 500s. The
    // checks stay inside the transaction so the row stays locked between
    // the read and the soft-delete.
    if (!order) throw new HttpError(404, "Order not found");
    if (verifiedDelete)
      await assertCustomRecordDeletion(tx, {
        companyId,
        userId,
        resource: "factory.customer_orders",
        recordDate: order.orderDate,
      });

    if (order.status === "FINALIZED") {
      throw new HttpError(409, "Cannot delete a finalized invoice. Cancel it first if needed.");
    }

    await releaseDeletedOrderBales(tx, companyId, orderId);

    await tx
      .update(customerOrders)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(
        and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId), isNull(customerOrders.deletedAt))
      );
    await logAudit(
      {
        userId,
        username: sessionUsername || userId,
        companyId,
        action: "delete",
        tableName: "factory_customer_orders",
        recordId: orderId,
        recordIdentifier: `Order #${orderId}`,
        changes: null,
      },
      tx
    );
  });
}
