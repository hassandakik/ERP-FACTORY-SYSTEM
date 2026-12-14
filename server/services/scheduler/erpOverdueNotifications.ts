import { and, eq } from "drizzle-orm";
import { db, pool } from "../../db";
import { logger } from "../../lib/logger";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { notificationRules } from "@shared/schema";
import { dispatchNotification } from "../../lib/notificationService";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { loadOverdueCustomerBalances, type OverdueCustomerBalanceRow } from "./overdueCustomerQuery";

async function loadNotificationSnapshot(companySet: Set<number>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const snapshot = await runWithPinnedDbClient(client, async () => {
      // The legacy loader uses both pool.query and Drizzle. Pin both to this
      // snapshot so a concurrent fresh debit cannot be paired with an old date.
      const candidates = await loadOverdueCustomerBalances();
      const dates = new Map<number, string>();
      const rows: Array<OverdueCustomerBalanceRow & { businessDate: string }> = [];
      for (const row of candidates) {
        if (!companySet.has(row.company_id)) continue;
        let businessDate = dates.get(row.company_id);
        if (!businessDate) {
          businessDate = await companyBusinessDate(row.company_id);
          dates.set(row.company_id, businessDate);
        }
        rows.push({ ...row, businessDate });
      }
      return rows;
    });
    await client.query("COMMIT");
    return snapshot;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      // ROLLBACK fails only if the connection is gone; the original error is rethrown.
    });
    throw error;
  } finally {
    client.release();
  }
}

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
  const candidates = await loadNotificationSnapshot(companySet);
  let count = 0;

  for (const row of candidates) {
    if (!companySet.has(row.company_id) || !row.latest_posted_debit_date) continue;
    const terms = Number(row.payment_terms_days);
    if (!Number.isSafeInteger(terms) || terms < 0 || terms > 3650) continue;
    // Without invoice-level settlement matching, the oldest historical debit
    // cannot establish the age of today's balance. A fresh debit conservatively
    // defers this alert until even the newest posted debit is past its terms.
    const latest = new Date(row.latest_posted_debit_date);
    if (!Number.isFinite(latest.getTime())) continue;
    const due = new Date(latest);
    due.setUTCDate(due.getUTCDate() + terms);
    const dueDate = due.toISOString().slice(0, 10);
    if (dueDate >= row.businessDate) continue;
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
