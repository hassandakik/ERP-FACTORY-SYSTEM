import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { notificationRules } from "@shared/schema";
import { dispatchNotification } from "../../lib/notificationService";
import { loadOverdueCustomerBalances } from "./overdueCustomerQuery";

/**
 * Opt-in read-only overdue scan. Reuses the canonical customer balance query;
 * does not create invoices, age ledger entries, or modify payment terms.
 */
export async function runErpOverdueNotifications(): Promise<number> {
  const companies = await db
    .selectDistinct({ companyId: notificationRules.companyId })
    .from(notificationRules)
    .where(and(eq(notificationRules.eventType, "ERP_INVOICE_OVERDUE"), eq(notificationRules.isEnabled, true)));
  if (companies.length === 0) return 0;
  const companySet = new Set(companies.map((row) => row.companyId));
  const candidates = await loadOverdueCustomerBalances();
  const today = new Date().toISOString().slice(0, 10);
  let count = 0;

  for (const row of candidates) {
    if (!companySet.has(row.company_id) || !row.earliest_invoice_date) continue;
    const terms = Number(row.payment_terms_days);
    if (!Number.isSafeInteger(terms) || terms < 0 || terms > 3650) continue;
    const first = new Date(row.earliest_invoice_date);
    if (!Number.isFinite(first.getTime())) continue;
    const due = new Date(first);
    due.setUTCDate(due.getUTCDate() + terms);
    const dueDate = due.toISOString().slice(0, 10);
    if (dueDate > today) continue;
    // One alert per customer/due date, not a new notification every morning.
    await dispatchNotification({
      eventType: "ERP_INVOICE_OVERDUE",
      companyId: row.company_id,
      entityType: "customer",
      entityId: row.id,
      triggeredByUserId: null,
      idempotencyKey: `customer:${row.id}:due:${dueDate}`,
      title: "ERP customer payment overdue",
      message: `${row.legal_name} — outstanding customer balance past ${dueDate}`,
    });
    count += 1;
  }
  logger.info("[ERP Notifications] overdue balance scan complete", {
    eligibleCustomers: count,
    subscribedCompanies: companies.length,
  });
  return count;
}
