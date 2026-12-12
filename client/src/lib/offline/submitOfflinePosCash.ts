import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { isOfflinePosCashInput } from "@shared/offlinePosCashPolicy";
import { offlineError } from "./offlineError";
import { getAppDate } from "../queryClientGetAppDate";

type OfflinePosCapture = (user: unknown, method: string, url: string, data: unknown) => Promise<never>;

/** The narrow POS pilot accepts only the current company-local business day.
 * Validate before touching the encrypted queue. Inject the queue transport in
 * focused tests; production uses the real browser capture implementation.
 */
export async function submitOfflinePosCash(
  user: { role?: string } | null | undefined,
  method: string,
  url: string,
  data: unknown,
  capture?: OfflinePosCapture
): Promise<never> {
  if (!hasRolePermission(user?.role, "pos.terminal") || !isOfflinePosCashInput(data, getAppDate())) {
    throw offlineError("OFFLINE_WRITE_NOT_AVAILABLE");
  }
  const save = capture ?? (await import("./browserCapture")).captureOfflineWriteForSignedInUser;
  return save(user, method, url, data);
}
