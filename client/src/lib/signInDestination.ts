/**
 * Where to go after signing in: back to the page where an AI assistant asks for
 * permission when the server sent the person here from it, otherwise the ERP's
 * first page. No other address is ever followed.
 */
export function signInDestination(search: string = window.location.search): string {
  const next = new URLSearchParams(search).get("next");
  return next?.startsWith("/oauth/authorize?") ? next : "/";
}
