/** The build the server runs now, or "" when it does not answer with one. */
export async function readServedBuild(signal: AbortSignal): Promise<string> {
  const response = await fetch("/api/build-info", { credentials: "same-origin", cache: "no-store", signal });
  if (!response.ok) return "";
  const body = (await response.json()) as { version?: unknown };
  return typeof body.version === "string" ? body.version : "";
}
