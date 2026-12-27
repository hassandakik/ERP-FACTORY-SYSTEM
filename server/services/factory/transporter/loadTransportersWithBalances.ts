import { db } from "../../../db";
import { factoryTransporters, factoryTransporterTransactions } from "@shared/schema";
import { and, eq, asc, sql } from "drizzle-orm";

export async function loadTransportersWithBalances(companyId: number) {
  const transporters = await db
    .select()
    .from(factoryTransporters)
    .where(and(eq(factoryTransporters.companyId, companyId), eq(factoryTransporters.active, true)))
    .orderBy(asc(factoryTransporters.name));

  const ids = transporters.map((t) => t.id);
  const balances: Record<number, { charged: number; paid: number }> = {};
  if (ids.length > 0) {
    const rows = await db
      .select({
        transporterId: factoryTransporterTransactions.transporterId,
        txType: factoryTransporterTransactions.txType,
        total: sql<string>`COALESCE(SUM(${factoryTransporterTransactions.amount}), 0)`,
      })
      .from(factoryTransporterTransactions)
      .where(eq(factoryTransporterTransactions.companyId, companyId))
      .groupBy(factoryTransporterTransactions.transporterId, factoryTransporterTransactions.txType);

    rows.forEach((r) => {
      if (!balances[r.transporterId]) balances[r.transporterId] = { charged: 0, paid: 0 };
      if (r.txType === "charge") balances[r.transporterId].charged += Number(r.total);
      else balances[r.transporterId].paid += Number(r.total);
    });
  }
  return transporters.map((t) => ({
    ...t,
    totalCharged: balances[t.id]?.charged ?? 0,
    totalPaid: balances[t.id]?.paid ?? 0,
    outstanding: (balances[t.id]?.charged ?? 0) - (balances[t.id]?.paid ?? 0),
  }));
}
