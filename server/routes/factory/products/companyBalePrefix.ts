import { balePrefix } from "@shared/baleArticleCodes";
import { readCompanyBaleSettings } from "../../../services/factory/readCompanyBaleSettings";

export async function companyBalePrefix(companyId: number) {
  const row = await readCompanyBaleSettings(companyId);
  const extra = row?.extra;
  return balePrefix(
    row?.name,
    extra && typeof extra === "object" && "baleArticlePrefix" in extra ? extra.baleArticlePrefix : undefined
  );
}
