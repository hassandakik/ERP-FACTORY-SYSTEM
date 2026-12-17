import type { z } from "zod";
import { pool } from "../../db";
import { phoneChallengeInput, requestOrderPhoneCode, reserveVerifiedOnlineOrder } from "./onlineOrderPhoneVerification";

/** Issues a catalog checkout phone code for a company on the application pool. */
export function requestCatalogOrderPhoneCode(
  companyId: number,
  input: z.infer<typeof phoneChallengeInput>,
  secret: string,
  sendCode: (phone: string, code: string) => Promise<boolean>
) {
  return requestOrderPhoneCode(pool, companyId, input, secret, sendCode);
}

/** Confirms the phone code and reserves the catalog order on the application pool. */
export function reserveCatalogOnlineOrder(
  companyId: number,
  input: { phone: string; requestId: string },
  code: string,
  secret: string
) {
  return reserveVerifiedOnlineOrder(pool, companyId, input, code, secret);
}
