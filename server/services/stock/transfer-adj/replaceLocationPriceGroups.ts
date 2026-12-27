import { db } from "../../../db";
import { locationPriceGroups } from "@shared/schema";
import { eq } from "drizzle-orm";

interface ReplaceLocationPriceGroupsInput {
  companyId: number;
  groups: { masterLocationId: number; followerLocationIds: number[] }[];
}

export function replaceLocationPriceGroups({ companyId, groups }: ReplaceLocationPriceGroupsInput) {
  return db.transaction(async (tx) => {
    await tx.delete(locationPriceGroups).where(eq(locationPriceGroups.companyId, companyId));

    const toInsert = groups.flatMap((g) =>
      g.followerLocationIds.map((fid) => ({
        companyId,
        masterLocationId: g.masterLocationId,
        followerLocationId: fid,
      }))
    );
    if (toInsert.length > 0) {
      await tx.insert(locationPriceGroups).values(toInsert);
    }
  });
}
