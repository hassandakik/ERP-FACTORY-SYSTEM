import { errorStatus } from "../../../lib/httpHandlers";

/** Who reversed or offloaded the container, for the sales' audit rows. */
export interface OffloadSalesActor {
  userId?: string;
  username?: string;
}

/** The same person, as the posting engine names them. */
export function offloadSalesActor(actor: {
  userId?: string | number | null;
  username?: string | null;
}): OffloadSalesActor {
  return { userId: actor.userId == null ? undefined : String(actor.userId), username: actor.username ?? undefined };
}

/**
 * True for a refusal of the books (a closed month, a sale with linked
 * settlements, stock too short to issue again): that one sale is left as it is
 * and the container's own work carries on. Anything else is a fault and stops it.
 */
export function isSaleChangeRefusal(error: unknown): boolean {
  const status = errorStatus(error);
  return status >= 400 && status < 500;
}
