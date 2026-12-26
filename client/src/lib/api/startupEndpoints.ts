/**
 * The few addresses every shell needs before a page opens. They sit apart from
 * OFFLINE_API, which includes them, so startup does not load the whole offline
 * list. Startup code imports this file; everything else uses OFFLINE_API.
 */
import { API } from "./endpoints";

export const STARTUP_API = {
  identity: {
    me: API.auth.me.path,
    sessionCompany: "/api/auth/session-company",
    userCompanies: "/api/user/companies",
  },
  auth: {
    login: "/api/auth/login",
    twoFactorEnrollStart: API.auth.twoFactorEnrollStart.path,
    twoFactorEnrollConfirm: API.auth.twoFactorEnrollConfirm.path,
    twoFactorVerify: API.auth.twoFactorVerify.path,
    logout: "/api/auth/logout",
    csrfToken: "/api/csrf-token",
  },
  voucherWithEntries: "/api/vouchers/with-entries",
} as const;
