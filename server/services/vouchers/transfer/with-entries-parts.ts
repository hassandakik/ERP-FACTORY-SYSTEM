import { storage } from "../../../storage";
import type { VoucherUpdate } from "../../../routes/vouchers/transfer/with-entries-helpers";

/** An absent location is unchanged; null clears it. */
export async function setVoucherLocation(voucherUpdates: VoucherUpdate, locationId: number | null | undefined) {
  if (locationId === undefined) return;
  voucherUpdates.locationId = locationId;
  if (locationId) {
    const location = await storage.getLocationById(locationId);
    if (location) voucherUpdates.locationName = location.name;
  } else {
    voucherUpdates.locationName = null;
  }
}
