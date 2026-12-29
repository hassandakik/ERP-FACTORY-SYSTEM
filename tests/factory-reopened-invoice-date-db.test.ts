import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  companies,
  customers,
  customerOrders,
  customerOrderCharges,
  customerBalances,
  factoryDaybookEntries,
  vouchers,
} from "@shared/schema";
import { db } from "../server/db";
import {
  captureOriginalInvoiceDateTx,
  reopenedInvoiceBusinessDate,
} from "../server/services/factory/customer-orders/finalize-loading/reopenedInvoiceBusinessDate";

describe("reopened invoice historical business date", () => {
  it("preserves the exact SALE date, recovers legacy retired charge evidence, and refuses missing or conflicting evidence", async () => {
    const rollback = new Error("fixture rollback");
    await expect(
      db.transaction(async (tx) => {
        const code = randomUUID();
        const [company] = await tx
          .insert(companies)
          .values({ code, name: "Historical invoice date fixture", companyType: "factory" })
          .returning();
        const [customer] = await tx
          .insert(customers)
          .values({ companyId: company.id, code, legalName: "Date fixture buyer" })
          .returning();
        const [order] = await tx
          .insert(customerOrders)
          .values({
            companyId: company.id,
            customerId: customer.id,
            orderDate: "2026-01-01",
            status: "VERIFIED",
            invoiceNumber: "INV-" + code.slice(0, 12),
            finalizedAt: new Date("2026-03-06T00:30:00Z"),
          })
          .returning();
        await expect(reopenedInvoiceBusinessDate(tx, order)).rejects.toThrow(/business date is missing/);
        await tx.insert(customerBalances).values({
          companyId: company.id,
          customerId: customer.id,
          referenceType: "INVOICE",
          referenceId: order.id,
          transactionDate: "2026-03-05",
          transactionType: "SALE",
          debitAmount: "25",
          balance: "25",
        });
        const evidence = await captureOriginalInvoiceDateTx(tx, company.id, order.id);
        expect(JSON.parse(evidence)).toEqual({ originalInvoiceBusinessDate: "2026-03-05" });
        await tx.insert(factoryDaybookEntries).values({
          companyId: company.id,
          txDate: "2026-03-20",
          txType: "INVOICE_REVERTED",
          referenceTable: "customer_orders",
          referenceId: order.id,
          description: "Reverted original invoice",
          metaJson: evidence,
        });
        expect(await reopenedInvoiceBusinessDate(tx, order)).toBe("2026-03-05");
        expect(
          await tx
            .select()
            .from(customerBalances)
            .where(and(eq(customerBalances.companyId, company.id), eq(customerBalances.referenceId, order.id)))
        ).toHaveLength(0);
        // Model an invoice already reopened before original SALE evidence was recorded.
        await tx
          .delete(factoryDaybookEntries)
          .where(and(eq(factoryDaybookEntries.companyId, company.id), eq(factoryDaybookEntries.referenceId, order.id)));
        const [charge] = await tx
          .insert(customerOrderCharges)
          .values({ orderId: order.id, name: "Freight", amount: "25", chargeType: "OTHER" })
          .returning();
        const originalNumber = `CHARGE-${order.invoiceNumber}-${charge.id}-1`;
        // The database keeps the original number only when a posted voucher is retired.
        const insertRetiredCharge = async (date: string, number: string) => {
          const [posted] = await tx
            .insert(vouchers)
            .values({
              companyId: company.id,
              voucherNumber: originalNumber,
              voucherType: "Journal",
              voucherDate: date,
              currency: "USD",
              sourceModule: "FACTORY",
              totalAmount: "25",
            })
            .returning();
          await tx
            .update(vouchers)
            .set({ voucherNumber: number, deletedAt: new Date() })
            .where(eq(vouchers.id, posted.id));
        };
        await insertRetiredCharge("2026-03-05", originalNumber + "~DEL1");
        expect(await reopenedInvoiceBusinessDate(tx, order)).toBe("2026-03-05");
        await insertRetiredCharge("2026-03-07", originalNumber + "~DEL2");
        await expect(reopenedInvoiceBusinessDate(tx, order)).rejects.toThrow(/evidence conflicts/);
        throw rollback;
      })
    ).rejects.toBe(rollback);
  });
});
