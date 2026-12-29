/** Paths for the roles a user holds in each company (one place, so keys match URLs). */
export const COMPANY_ROLE_PATHS = {
  ownJnahCorrection: "/api/auth/me/jnah-correction-memberships",
  assignments: "/api/user-company-roles",
  assignment: (id: number) => `/api/user-company-roles/${id}`,
} as const;
