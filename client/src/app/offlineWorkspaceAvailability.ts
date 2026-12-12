/** Saved data is not an authenticated session and must never replace a confirmed sign-out. */
export function canTrySavedWorkspace(user: unknown, error: unknown, online: boolean): boolean {
  return user === undefined && (!online || Boolean(error));
}
