import { eq } from "drizzle-orm";
import { companySettings } from "@shared/schema";

import { db, type DatabaseOrTransaction } from "../../db";
import { businessDayOf, getCompanyBusinessDate } from "../../lib/dateUtils";

/**
 * Today's business date (YYYY-MM-DD) of a company: its configured timezone
 * (company_settings.timezone), Beirut when none is set (getCompanyBusinessDate).
 * Used for voucher dates written "today" and as the default as-of date of the
 * "latest rate" lookups, which never use a rate dated after it (wave 17 C).
 */
export async function companyBusinessDate(companyId: number, executor: DatabaseOrTransaction = db): Promise<string> {
  return getCompanyBusinessDate(await savedCompanyTimeZone(companyId, executor));
}

/** The company's calendar day (YYYY-MM-DD) at a stored moment: the day a stock movement made then belongs to. */
export async function companyDayOf(
  companyId: number,
  instant: string,
  executor: DatabaseOrTransaction = db
): Promise<string> {
  return businessDayOf(instant, await savedCompanyTimeZone(companyId, executor));
}

/** The timezone saved for a company, or null; businessDayOf and getCompanyBusinessDate read null as Beirut. */
export async function savedCompanyTimeZone(
  companyId: number,
  executor: DatabaseOrTransaction = db
): Promise<string | null> {
  const [settings] = await executor
    .select({ timezone: companySettings.timezone })
    .from(companySettings)
    .where(eq(companySettings.companyId, companyId))
    .limit(1);
  return settings?.timezone ?? null;
}
