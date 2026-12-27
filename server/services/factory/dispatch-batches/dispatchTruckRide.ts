import { db } from "../../../db";
import { customerDispatchTruckRides } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { firstRow } from "../../../lib/queryResult";

interface DispatchTruckRideInput {
  rideId: number;
  companyId: number;
}

export function dispatchTruckRide({ rideId, companyId }: DispatchTruckRideInput) {
  return db.transaction(async (tx) => {
    const [ride] = await tx
      .select()
      .from(customerDispatchTruckRides)
      .where(and(eq(customerDispatchTruckRides.id, rideId), eq(customerDispatchTruckRides.companyId, companyId)));
    if (!ride) throw new Error("Ride not found");
    if (ride.status === "DISPATCHED") throw new Error("Ride already dispatched");
    if (ride.status === "CANCELLED") throw new Error("Ride is cancelled");

    // Must have at least one active bale scan
    const countRows = await tx.execute(sql`
          SELECT COUNT(*) AS cnt FROM customer_dispatch_bale_scans
          WHERE truck_ride_id = ${rideId} AND company_id = ${companyId} AND removed_at IS NULL
        `);
    const cnt = parseInt(firstRow<{ cnt: string | null }>(countRows)?.cnt || "0");
    if (cnt === 0) throw new Error("Cannot dispatch a ride with no scanned bales");

    const [updated] = await tx
      .update(customerDispatchTruckRides)
      .set({ status: "DISPATCHED", dispatchedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(customerDispatchTruckRides.id, rideId), eq(customerDispatchTruckRides.companyId, companyId)))
      .returning();

    return updated;
  });
}
