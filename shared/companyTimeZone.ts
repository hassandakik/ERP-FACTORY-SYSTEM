/** The business runs on Beirut time: used for every company that has no timezone saved in Settings. */
export const DEFAULT_COMPANY_TIME_ZONE = "Asia/Beirut";

/** The timezone of a company: the one saved in Settings, else Beirut (also when the saved one is not valid). */
export function companyTimeZone(saved: string | null | undefined): string {
  const timeZone = saved?.trim();
  if (!timeZone) return DEFAULT_COMPANY_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone });
    return timeZone;
  } catch {
    return DEFAULT_COMPANY_TIME_ZONE;
  }
}
