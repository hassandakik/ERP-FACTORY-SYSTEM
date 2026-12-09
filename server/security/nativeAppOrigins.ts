/**
 * Origins of the bundled native apps, trusted for credentialed CORS and by the
 * origin guard.
 *
 * - `capacitor://localhost` (iOS) and `ionic://localhost` are app schemes a
 *   web page cannot use.
 * - `https://localhost` is the Android WebView origin (capacitor.config.ts sets
 *   `androidScheme: "https"`), so the production Android app needs it.
 * - `http://localhost` is only a local development origin (an Android build
 *   with the old http scheme, or a dev server). Any page served from plain
 *   http on the user's own machine has it, so it is trusted in development
 *   only.
 */
const PRODUCTION_NATIVE_APP_ORIGINS = new Set(["capacitor://localhost", "ionic://localhost", "https://localhost"]);
const DEVELOPMENT_ONLY_NATIVE_APP_ORIGINS = new Set(["http://localhost"]);

export function isNativeAppOrigin(
  origin: string | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV
): boolean {
  if (!origin) return false;
  if (PRODUCTION_NATIVE_APP_ORIGINS.has(origin)) return true;
  return nodeEnv === "development" && DEVELOPMENT_ONLY_NATIVE_APP_ORIGINS.has(origin);
}
