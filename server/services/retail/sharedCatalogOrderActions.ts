import { pool } from "../../db";
import { requestOrderPhoneCode, reserveVerifiedOnlineOrder } from "./onlineOrderPhoneVerification";

type ChallengeInput = Parameters<typeof requestOrderPhoneCode>[2];
type SendCode = Parameters<typeof requestOrderPhoneCode>[4];
type ReserveInput = Parameters<typeof reserveVerifiedOnlineOrder>[2];

/** Public shared-catalog phone challenge and order reservation on the shared pool (routes/sharedRetailCatalog.ts). */
export function requestCatalogOrderPhoneCode(
  companyId: number,
  input: ChallengeInput,
  secret: string,
  sendCode: SendCode
) {
  return requestOrderPhoneCode(pool, companyId, input, secret, sendCode);
}

export function reserveCatalogOnlineOrder(companyId: number, input: ReserveInput, code: string, secret: string) {
  return reserveVerifiedOnlineOrder(pool, companyId, input, code, secret);
}
