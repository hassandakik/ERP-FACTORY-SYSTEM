import { db } from "../../../db";
import { factoryPosSales, customers } from "@shared/schema";
import { sql, eq, and, type SQL } from "drizzle-orm";

export async function loadPosSalesSummary(conditions: SQL<unknown>[]) {
  const byCustomer = await db
    .select({
      customerId: factoryPosSales.customerId,
      customerName: sql<string>`COALESCE(${customers.legalName}, ${factoryPosSales.customerName}, 'Walk-in / Cash')`,
      sales: sql<number>`COUNT(${factoryPosSales.id})`,
      totalAmount: sql<string>`COALESCE(SUM(${factoryPosSales.totalAmount}), '0')`,
      depositAmount: sql<string>`COALESCE(SUM(${factoryPosSales.depositAmount}), '0')`,
      cashSales: sql<string>`COALESCE(SUM(CASE WHEN ${factoryPosSales.paymentType} = 'CASH' THEN ${factoryPosSales.totalAmount} ELSE 0 END), '0')`,
      creditSales: sql<string>`COALESCE(SUM(CASE WHEN ${factoryPosSales.paymentType} = 'CREDIT' THEN ${factoryPosSales.totalAmount} ELSE 0 END), '0')`,
    })
    .from(factoryPosSales)
    .leftJoin(customers, eq(factoryPosSales.customerId, customers.id))
    .where(and(...conditions))
    .groupBy(factoryPosSales.customerId, customers.legalName, factoryPosSales.customerName)
    .orderBy(sql`SUM(${factoryPosSales.totalAmount}) DESC`);

  // Grand total
  const [grand] = await db
    .select({
      sales: sql<number>`COUNT(${factoryPosSales.id})`,
      totalAmount: sql<string>`COALESCE(SUM(${factoryPosSales.totalAmount}), '0')`,
      depositAmount: sql<string>`COALESCE(SUM(${factoryPosSales.depositAmount}), '0')`,
      cashSales: sql<string>`COALESCE(SUM(CASE WHEN ${factoryPosSales.paymentType} = 'CASH' THEN ${factoryPosSales.totalAmount} ELSE 0 END), '0')`,
      creditSales: sql<string>`COALESCE(SUM(CASE WHEN ${factoryPosSales.paymentType} = 'CREDIT' THEN ${factoryPosSales.totalAmount} ELSE 0 END), '0')`,
    })
    .from(factoryPosSales)
    .where(and(...conditions));
  return {
    byCustomer,
    grand: grand ?? { sales: 0, totalAmount: "0", depositAmount: "0", cashSales: "0", creditSales: "0" },
  };
}
