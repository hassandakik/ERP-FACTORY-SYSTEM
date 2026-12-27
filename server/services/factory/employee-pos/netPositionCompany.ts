import { and, eq } from "drizzle-orm";
import type { SessionData } from "express-session";
import { companies } from "@shared/schema";
import { db } from "../../../db";

export async function resolveNetPositionCompany(session: Partial<SessionData>) {
  // Resolve factory company ID the same way my-access does:
  // 1. pinned factoryCompanyId (if it's a factory-type company)
  // 2. currentCompanyId (if it's factory-type)
  // 3. first active factory-type company in DB
  // 4. fall back to currentCompanyId
  let companyId: number | null = session.factoryCompanyId || null;

  if (!companyId) {
    const currentId = session.currentCompanyId;
    if (currentId) {
      const [cur] = await db
        .select({ id: companies.id, companyType: companies.companyType })
        .from(companies)
        .where(eq(companies.id, currentId));
      if (cur?.companyType === "factory") companyId = cur.id;
    }
  }

  if (!companyId) {
    const [fc] = await db
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.companyType, "factory"), eq(companies.active, true)))
      .limit(1);
    if (fc) companyId = fc.id;
  }

  if (!companyId) companyId = session.currentCompanyId ?? null;
  return companyId;
}
