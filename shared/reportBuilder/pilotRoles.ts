/** Company roles admitted to the restricted Report Builder pilot. Membership must
 * still be unrestricted (no location, cash-account, POS or hidden-field limits)
 * and the user must be listed in REPORT_BUILDER_PILOT_USER_IDS.
 */
export const REPORT_PILOT_ROLES: readonly string[] = ["Developer", "Admin"];

export function isReportPilotRole(role: string | null | undefined): boolean {
  return !!role && REPORT_PILOT_ROLES.includes(role);
}
