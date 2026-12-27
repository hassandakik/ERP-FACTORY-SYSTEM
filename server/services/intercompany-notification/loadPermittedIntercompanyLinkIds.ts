import { db } from "../../db";
import { intercompanyAccountLinks, userCompanyRoles } from "@shared/schema";
import { inArray, eq } from "drizzle-orm";

interface LoadPermittedIntercompanyLinkIdsInput {
  candidateLinkIds: number[];
  userId: string;
}

export async function loadPermittedIntercompanyLinkIds({
  candidateLinkIds,
  userId,
}: LoadPermittedIntercompanyLinkIdsInput) {
  const candidateLinks = await db
    .select({ id: intercompanyAccountLinks.id, destCompanyId: intercompanyAccountLinks.destCompanyId })
    .from(intercompanyAccountLinks)
    .where(inArray(intercompanyAccountLinks.id, candidateLinkIds));

  const userCompanies = await db
    .select({ companyId: userCompanyRoles.companyId })
    .from(userCompanyRoles)
    .where(eq(userCompanyRoles.userId, userId));
  const userCompanySet = new Set(userCompanies.map((r) => r.companyId));

  const linkIds = candidateLinks.filter((l) => userCompanySet.has(l.destCompanyId)).map((l) => l.id);
  return linkIds;
}
