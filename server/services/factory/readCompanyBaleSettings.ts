import { eq } from "drizzle-orm";
import { companies, factorySettings } from "@shared/schema";
import { db } from "../../db";

export async function readCompanyBaleSettings(companyId: number) {
  const [row] = await db
    .select({ name: companies.name, extra: factorySettings.extraSettings })
    .from(companies)
    .leftJoin(factorySettings, eq(factorySettings.companyId, companies.id))
    .where(eq(companies.id, companyId));
  return row;
}
