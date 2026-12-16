/**
 * Temporary Phase 4 CI formatting diagnostic. Remove after formatting repair.
 */
import { describe, it } from "vitest";
import { readFile } from "node:fs/promises";
import * as prettier from "prettier";
import { printLine } from "../server/lib/cliOutput";

describe("Phase 4 temporary Prettier diagnostic", () => {
  it("emits exact formatted source for Phase 4 files", async () => {
    for (const path of [
      "server/services/accounting/manual-fx-correction-verification/manualFxCorrectionAudit.ts",
      "server/services/accounting/manual-fx-correction-verification/manualFxCorrectionVerification.ts",
      "tests/zambia-fx-audit.test.ts",
      "tests/zambia-fx-reclassification.database.test.ts",
    ]) {
      const source = await readFile(path, "utf8");
      const config = await prettier.resolveConfig(path);
      const formatted = await prettier.format(source, { ...config, filepath: path });
      printLine("PHASE4_PRETTIER_BEGIN " + path);
      printLine(Buffer.from(formatted).toString("base64"));
      printLine("PHASE4_PRETTIER_END " + path);
    }
  });
});
