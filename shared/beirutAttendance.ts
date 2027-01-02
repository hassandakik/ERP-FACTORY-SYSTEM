// Only this tenant has opted into the one-scan attendance policy.
export const BEIRUT_FACTORY_ID = 12;
export const FIRST_AUTOMATIC_DAY = "2027-01-02";

export function usesScanAttendance(companyId: number | undefined | null, date: string) {
  return companyId === BEIRUT_FACTORY_ID && date >= FIRST_AUTOMATIC_DAY;
}
