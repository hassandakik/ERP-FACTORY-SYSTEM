/** Deliberately narrow full-data pilot. No role default, synthetic Developer
 * membership, client permission or location-scoped permission grants access.
 */
export interface PilotMembership {
  role: string;
  assignedLocationId: number | null;
  cashAccountId: number | null;
  posStation: number | null;
  posViewOnly: boolean;
}
export function pilotMembershipAllowed(input: {
  active: boolean;
  hiddenFields: readonly string[];
  companyActive: boolean;
  memberships: readonly PilotMembership[];
  hasLocationRestrictions: boolean;
}): boolean {
  const m = input.memberships[0];
  return (
    input.active &&
    input.companyActive &&
    !input.hiddenFields.length &&
    !input.hasLocationRestrictions &&
    input.memberships.length === 1 &&
    m.role === "Developer" &&
    m.assignedLocationId === null &&
    m.cashAccountId === null &&
    m.posStation === null &&
    !m.posViewOnly
  );
}
export function pilotActorEnabled(actorId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    env.REPORT_BUILDER_ENABLED === "true" &&
    !!actorId &&
    (env.REPORT_BUILDER_PILOT_USER_IDS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .includes(actorId)
  );
}
