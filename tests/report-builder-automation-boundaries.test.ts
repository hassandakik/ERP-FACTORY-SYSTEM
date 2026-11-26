import { execFileSync } from "node:child_process";
import { it, expect } from "vitest";

for (const path of [
  "tests/report-builder-automation-file.node.test.mjs",
  "tests/report-builder-status-policy.node.test.mjs",
]) {
  it("executes the native boundary regressions: " + path, () => {
    const output = execFileSync(
      process.execPath,
      ["--experimental-strip-types", "--test", "--test-reporter=tap", path],
      { encoding: "utf8", timeout: 30000 }
    );
    expect(output).toContain("# tests 4");
    expect(output).toContain("# pass 4");
    expect(output).toContain("# fail 0");
    expect(output).toContain("# cancelled 0");
    expect(output).toContain("# skipped 0");
  });
}
