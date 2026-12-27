import { db } from "../../../db";
import { locations, inventory } from "@shared/schema";
import { and, eq, or, ne } from "drizzle-orm";
import { PermanentDeleteRefused, LOCATION_HAS_STOCK_MESSAGE } from "./permanent-delete-helpers";
import { writeAuditEvent } from "../../audit";

interface PurgeLocationInput {
  itemId: number;
  companyId: number;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

export function purgeLocation({ itemId, companyId, sessionUserId, sessionUsername }: PurgeLocationInput) {
  return db.transaction(async (tx) => {
    const [location] = await tx
      .select()
      .from(locations)
      .where(and(eq(locations.id, itemId), eq(locations.companyId, companyId)))
      .for("update");
    const held = await tx
      .select({ id: inventory.id })
      .from(inventory)
      .where(and(eq(inventory.locationId, itemId), or(ne(inventory.quantity, "0"), ne(inventory.totalValue, "0"))))
      .limit(1);
    if (held.length > 0) throw new PermanentDeleteRefused(LOCATION_HAS_STOCK_MESSAGE);
    await tx.delete(locations).where(and(eq(locations.id, itemId), eq(locations.companyId, companyId)));
    await writeAuditEvent(
      {
        userId: sessionUserId ?? "unknown",
        username: sessionUsername || "unknown",
        companyId: companyId,
        action: "delete",
        tableName: "locations",
        recordId: itemId,
        recordIdentifier: location?.code ?? null,
        changes: { permanentDelete: { new: true }, location: { old: location ?? null } },
      },
      tx
    );
  });
}
