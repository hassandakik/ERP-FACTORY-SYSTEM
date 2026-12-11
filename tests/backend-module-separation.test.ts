/**
 * Phase 2 backend module separation. The composition roots (server/routes.ts,
 * inventory, customer, auth and reports route registrars) and the
 * transport-only supplier routes are held by ESLint rules in eslint.config.js
 * (no route handlers, transactions or database imports; server/routes.ts at
 * most 30 lines). Every registered route and its guard chain is pinned by
 * config/route-manifest.json. The accounting behaviour those modules used to
 * pin is exercised over HTTP: container sales in tests/container-sale-http.test.ts,
 * inter-company clearing accounts in tests/transfers-inter-company-retry-coverage.test.ts
 * and the simple transfer clearing account and reversal in
 * tests/transfers-simple-company-transfer-coverage.test.ts.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase 2 backend module separation", () => {
  it("keeps retired compatibility registries deleted", () => {
    for (const path of [
      "server/routesLegacy.ts",
      "server/routes/authRoutesLegacy.ts",
      "server/routes/customerRoutesLegacy.ts",
      "server/routes/reportsRoutesLegacy.ts",
    ]) {
      expect(existsSync(resolve(process.cwd(), path))).toBe(false);
    }
  });
});
