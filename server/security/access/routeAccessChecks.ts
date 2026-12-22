import type { RouteRoles } from "./validateRouteAccessRule";

export function validateCompanyBinding(record: Record<string, unknown>, problems: string[], where: string) {
  const companyBound = record.companyScope !== "none" && record.companyScope !== "context-optional";
  if (!companyBound) {
    if (record.permission !== "none") problems.push(`${where}: permission needs a company-bound companyScope`);
    if (record.policies !== undefined) problems.push(`${where}: policies need a company-bound companyScope`);
    if (record.roles !== "any" && (record.roles as RouteRoles | undefined)?.company) {
      problems.push(`${where}: roles.company needs a company-bound companyScope`);
    }
  }
  if (record.auth === "service-token" && record.companyScope !== "none") {
    problems.push(`${where}: a service-token route must not use a session company scope`);
  }
}
