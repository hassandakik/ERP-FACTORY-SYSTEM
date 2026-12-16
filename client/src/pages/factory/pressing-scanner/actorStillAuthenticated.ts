// Extracted from ./usePressingOfflineSync.ts
import { type PressingActor } from "./pressingOfflineQueue";

export async function actorStillAuthenticated(actor: PressingActor): Promise<boolean> {
  try {
    const response = await fetch("/api/factory/pressing-machines/me", {
      credentials: "include",
      cache: "no-store",
    });
    if (!response.ok) return false;
    const current: unknown = await response.json();
    if (!current || typeof current !== "object") return false;
    const session = current as { companyId?: number; userId?: string; canScan?: boolean };
    return session.companyId === actor.companyId && session.userId === actor.userId && session.canScan === true;
  } catch {
    return false;
  }
}
