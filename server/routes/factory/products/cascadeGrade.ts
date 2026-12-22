import { baleGrades } from "@shared/baleArticleCodes";
import { companyBalePrefix } from "../../../services/factory/companyBalePrefix";

export async function resolveGradePrefix(companyId: number, grade: unknown) {
  const prefix = await companyBalePrefix(companyId);
  return baleGrades(prefix).find((item) => item.value === grade)?.prefix;
}
