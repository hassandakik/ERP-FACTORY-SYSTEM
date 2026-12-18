/**
 * TEMPORARY CI formatting diagnostic. Removed as soon as the two Phase 3
 * source files match Prettier. Contains only public repository source text.
 */
import { describe, it } from "vitest";
import { readFile } from "node:fs/promises";
import * as prettier from "prettier";
import { printLine } from "../server/lib/cliOutput";

describe("Phase 3 temporary Prettier diagnostic", () => {
  it("prints the exact expected formatting as base64 for correction", async () => {
    for (const path of [
      "server/services/accounting/manual-fx-correction-preflight/manualFxCorrectionPreflight.ts",
      "tests/zambia-fx-voucher-preview.database.test.ts",
    ]) {
      const source = await readFile(path, "utf8");
      const config = await prettier.resolveConfig(path);
      const formatted = await prettier.format(source, { ...config, filepath: path });
      printLine("PHASE3_PRETTIER_BEGIN " + path);
      printLine(Buffer.from(formatted).toString("base64"));
      printLine("PHASE3_PRETTIER_END " + path);
    }
  });
});
