import { db } from "../../../db";
import { containerFreight, containerFreightPayments } from "@shared/schema";
import { eq, inArray } from "drizzle-orm";

export async function loadContainerFreightStatus(companyId: number) {
  const allFreight = await db.select().from(containerFreight).where(eq(containerFreight.companyId, companyId));
  const freightIds = allFreight.map((f) => f.id);
  let allPayments: (typeof containerFreightPayments.$inferSelect)[] = [];
  if (freightIds.length > 0) {
    allPayments = await db
      .select()
      .from(containerFreightPayments)
      .where(inArray(containerFreightPayments.containerFreightId, freightIds));
  }
  const paymentsByFreight = new Map<number, number>();
  for (const p of allPayments) {
    paymentsByFreight.set(p.containerFreightId, (paymentsByFreight.get(p.containerFreightId) || 0) + Number(p.amount));
  }
  const statusByContainer: Record<number, { totalFreight: number; totalPaid: number; status: string }> = {};
  for (const fr of allFreight) {
    const cid = fr.containerId;
    if (!statusByContainer[cid]) statusByContainer[cid] = { totalFreight: 0, totalPaid: 0, status: "NONE" };
    statusByContainer[cid].totalFreight += Number(fr.freightAmount);
    statusByContainer[cid].totalPaid += paymentsByFreight.get(fr.id) || 0;
  }
  for (const cid of Object.keys(statusByContainer)) {
    const s = statusByContainer[Number(cid)];
    const resolveTotalFreightNonePaid = () =>
      s.totalFreight === 0 ? "NONE" : s.totalPaid >= s.totalFreight ? "PAID" : s.totalPaid > 0 ? "PARTIAL" : "UNPAID";
    s.status = resolveTotalFreightNonePaid();
  }
  return statusByContainer;
}
