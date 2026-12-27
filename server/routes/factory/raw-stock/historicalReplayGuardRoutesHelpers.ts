// Extracted from ./historicalReplayGuardRoutes.ts

export async function readCurrentNetPosition(req: import("express").Request): Promise<number | null> {
  try {
    const port = Number(process.env.PORT || 5000);
    if (!Number.isInteger(port) || port <= 0 || port > 65535 || typeof fetch !== "function") {
      return null;
    }
    // Use a fixed loopback origin rather than the request Host header. This keeps the
    // read-only projection independent of proxy/Host input and preserves the user's
    // authenticated session through the forwarded cookie.
    const response = await fetch(`http://127.0.0.1:${port}/api/factory/net-position`, {
      method: "GET",
      headers: {
        cookie: String(req.headers?.cookie || ""),
        accept: "application/json",
      },
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { netPosition?: unknown };
    const value = Number(payload.netPosition);
    return Number.isFinite(value) ? value : null;
  } catch {
    // Financial impact remains useful even when the independent Net Position route
    // cannot be reached (for example during isolated tests or before HTTP startup).
    return null;
  }
}
