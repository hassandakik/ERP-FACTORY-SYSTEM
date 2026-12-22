import { apiRequest } from "@/lib/queryClient";
import { parseAuthenticatedUser } from "@/contracts/sessionContracts";

type AuthenticatedUser = NonNullable<ReturnType<typeof parseAuthenticatedUser>>;

export interface CompanySwitchResult {
  ok: boolean;
  revision?: string;
  /**
   * The signed-in user as GET /api/auth/me reports it after the switch (the
   * new company's role and flags). Absent from older servers, or when it does
   * not describe the requested company; the caller then reloads the user.
   */
  user?: AuthenticatedUser;
}

function switchedUser(value: unknown, companyId: number): AuthenticatedUser | undefined {
  if (value == null) return undefined;
  try {
    const user = parseAuthenticatedUser(value);
    return user?.currentCompanyId === companyId ? user : undefined;
  } catch {
    return undefined;
  }
}

/** POST /api/auth/set-company: moves the server session to another company. */
export async function switchCompanyOnServer(companyId: number): Promise<CompanySwitchResult> {
  try {
    const response = await apiRequest("POST", "/api/auth/set-company", { companyId });
    if (!response.ok || typeof response.json !== "function") return { ok: response.ok };
    const payload = (await response.json().catch(() => null)) as { companyRevision?: unknown; user?: unknown } | null;
    // Older servers do not return a revision; use legacy compatibility.
    const revision = typeof payload?.companyRevision === "string" ? payload.companyRevision : undefined;
    return { ok: true, revision, user: switchedUser(payload?.user, companyId) };
  } catch {
    return { ok: false };
  }
}
