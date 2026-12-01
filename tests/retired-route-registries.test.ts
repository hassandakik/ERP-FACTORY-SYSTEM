import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Which registrar mounts each route, with which guards and in which order, is
 * checked behaviourally by tests/route-manifest.test.ts against the live app
 * (config/route-manifest.json). This guard only keeps the retired legacy
 * registries from coming back as files.
 */
describe("retired route registries", () => {
  for (const retired of [
    "server/routesLegacy.ts",
    "server/routes/reportsRoutesLegacy.ts",
    "server/routes/customerRoutesLegacy.ts",
  ]) {
    it(`${retired} stays deleted`, () => {
      expect(fs.existsSync(path.join(process.cwd(), retired))).toBe(false);
    });
  }
});
