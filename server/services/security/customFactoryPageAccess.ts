import { applyCustomFactoryPageRestriction } from "@shared/customFactoryPages";
import { db } from "../../db";
import { assignedType } from "./customUserTypes";

export async function effectiveCustomFactoryPages(
  companyId: number,
  userId: string,
  role: string | undefined,
  pageKeys: string[]
) {
  const assignment = role === "Normal User" ? await assignedType(db, companyId, userId) : null;
  const restriction = assignment?.entry.factoryPages;
  return {
    ...applyCustomFactoryPageRestriction(pageKeys, restriction),
    cacheControl: restriction === undefined ? "private, max-age=120" : "no-store",
  };
}
