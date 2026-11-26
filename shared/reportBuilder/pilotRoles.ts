/** Company roles admitted to the restricted Report Builder pilot. Membership must
 * still be unrestricted (no location, cash-account, POS or hidden-field limits).
 */
export const REPORT_PILOT_ROLES: readonly string[] = ["Developer", "Admin"];

/** Per-user, per-company switch an administrator turns on in Settings > Users.
 * Required in the company that owns the report; REPORT_BUILDER_ENABLED remains
 * the server-wide master switch.
 */
export const REPORT_BUILDER_USE_PERMISSION = "reports.builder.use";

export function isReportPilotRole(role: string | null | undefined): boolean {
  return !!role && REPORT_PILOT_ROLES.includes(role);
}
