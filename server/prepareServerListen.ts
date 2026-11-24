// Extracted from ./index.ts
import { logger } from "./lib/logger";
import { getErrorMessage } from "./lib/httpHandlers";
import { registerGracefulShutdown } from "./startup/listenWithRetry";

export function prepareServerListen() {
  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);

  // Keep Puppeteer/Chrome out of production baseline RSS. Development keeps
  // the old convenience pre-warm so a missing local Chromium can still be
  // installed automatically; production can opt back in explicitly if needed.
  if (process.env.NODE_ENV !== "production" || process.env.PUPPETEER_PREWARM === "true") {
    void import("./lib/parcelsAppScraper")
      .then(({ ensureChromiumAvailable }) => ensureChromiumAvailable())
      .catch((error: unknown) => {
        logger.warn("[Puppeteer] Optional pre-warm failed", { error: getErrorMessage(error) });
      });
  }

  registerGracefulShutdown();
  return { port };
}
