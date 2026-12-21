import { eq } from "drizzle-orm";
import { companies, factorySettings } from "@shared/schema";
import { balePrefix } from "@shared/baleArticleCodes";
import { db } from "../../../db";

export async function companyBalePrefix(companyId: number) {
  const [row] = await db
    .select({ name: companies.name, extra: factorySettings.extraSettings })
    .from(companies)
    .leftJoin(factorySettings, eq(factorySettings.companyId, companies.id))
    .where(eq(companies.id, companyId));
  const extra = row?.extra;
  return balePrefix(
    row?.name,
    extra && typeof extra === "object" && "baleArticlePrefix" in extra ? extra.baleArticlePrefix : undefined
  );
}
