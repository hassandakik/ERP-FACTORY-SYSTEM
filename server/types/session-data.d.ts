import "express-session";

declare module "express-session" {
  interface SessionData {
    /** Set only on a fresh personal password or passkey login. */
    hmdPersonalLogin?: string;
    csrfToken?: string;
    role?: string;
    factoryRole?: string;
    /** Epoch ms until which a factory admin override grants elevated access. */
    factoryAdminOverrideUntil?: number;
    /** Username of the admin whose credentials opened the override window. */
    factoryAdminOverrideBy?: string;
    /** Cached display name for the pinned factory company (hint only). */
    factoryCompanyName?: string;
    currentCompanyName?: string | null;
    /** Epoch ms of the last company switch; orders concurrent session writes. */
    companySelectedAt?: number;
    ip?: string | null;
    userAgent?: string | null;
    loginAt?: string;
    name?: string;
    email?: string;
    passkeyChallenge?: string;
    /**
     * A sign-in whose password was right but which still owes a second factor
     * (server/routes/auth/twoFactorRoutes.ts). Holds no authenticated state:
     * userId is set only once the second factor is accepted.
     */
    pendingTwoFactor?: {
      userId: string;
      username: string;
      personal: boolean;
      startedAt: number;
      attempts: number;
      enrolled: boolean;
      /** Sealed secret offered for enrolment, until the first code confirms it. */
      enrollmentSecret?: string;
    };
    /**
     * An authenticator being set up from My Settings
     * (server/routes/auth/twoFactorAccountRoutes.ts): the sealed secret
     * offered, until the first code from the app confirms it.
     */
    twoFactorSetup?: {
      secret: string;
      startedAt: number;
    };
    /**
     * Named security permissions cached on the session by
     * hydrateSessionNamedPermissions, together with the company they were
     * loaded for. Both are written by that function and read by every named
     * permission check; declaring them here removes the `SecuritySession`
     * casts each security adapter used to redeclare for itself.
     */
    securityPermissions?: string[];
    securityPermissionsCompanyId?: number | null;
    user?: {
      role?: string;
    };
  }
}
