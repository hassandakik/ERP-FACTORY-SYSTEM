/**
 * Browser performance telemetry.
 *
 *   POST /api/client-metrics/web-vitals → 204; logs the page's Core Web
 *   Vitals (LCP, INP, CLS) and TTFB as one structured log line.
 *
 * Signed-in callers only, rate limited per user, sampled in the browser
 * (client/src/lib/webVitals.ts). Nothing is stored in the database: the log
 * line is the record. The route path is reduced to its template so ids and
 * query strings never reach the log.
 */
import type { Express, Request } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";

import { requireAuth } from "../../auth";
import { logger } from "../../lib/logger";
import { normaliseRouteTemplate } from "../../lib/traceContext";
import { emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { clientAddressRateLimitKey } from "../../security/clientAddress";

export const WEB_VITAL_NAMES = ["LCP", "INP", "CLS", "TTFB"] as const;

function readPositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const WEB_VITALS_RATE_LIMIT_MAX = readPositiveInt(process.env.WEB_VITALS_RATE_LIMIT_MAX, 12);

const webVitalsInput = {
  query: emptyQuery,
  body: z.strictObject({
    route: z.string().max(500),
    navigationType: z.string().max(40).optional(),
    metrics: z
      .array(
        z.strictObject({
          name: z.enum(WEB_VITAL_NAMES),
          // Milliseconds, except CLS (unitless). An hour bounds any real value.
          value: z.number().finite().min(0).max(3_600_000),
          rating: z.enum(["good", "needs-improvement", "poor"]).optional(),
        })
      )
      .min(1)
      .max(WEB_VITAL_NAMES.length),
  }),
} satisfies RequestSchemas;

function rateKey(req: Request): string {
  const userId = req.session?.userId;
  return userId ? `user:${String(userId)}` : clientAddressRateLimitKey(req);
}

const webVitalsRateLimit = rateLimit({
  windowMs: 60_000,
  limit: WEB_VITALS_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateKey,
  handler: (_req, res) => res.status(429).json({ message: "Too many web-vitals reports." }),
});

export function registerClientMetricsRoutes(app: Express): void {
  app.post(
    "/api/client-metrics/web-vitals",
    requireAuth,
    webVitalsRateLimit,
    validateRequest(webVitalsInput),
    (req, res) => {
      const { body } = validatedInput(req, webVitalsInput);
      const routePath = body.route.split(/[?#]/, 1)[0] || "/";
      logger.info("Web vitals", {
        module: "client-metrics",
        action: "web-vitals",
        page: normaliseRouteTemplate(routePath.startsWith("/") ? routePath : `/${routePath}`),
        navigationType: body.navigationType,
        ...Object.fromEntries(
          body.metrics.map((metric) => [metric.name, metric.name === "CLS" ? metric.value : Math.round(metric.value)])
        ),
        ratings: Object.fromEntries(body.metrics.map((metric) => [metric.name, metric.rating])),
      });
      res.status(204).end();
    }
  );
}
