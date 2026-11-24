import { execFileSync } from "node:child_process";
import { it, expect } from "vitest";
for (const path of ["tests/report-builder-automation-file.node.test.mjs", "tests/report-builder-status-policy.node.test.mjs"]) {
  it("executes the native boundary regressions: " + path, () => {
    const output = execFileSync(process.execPath, ["--experimental-strip-types", "--test", path], { encoding: "utf8", timeout: 30000 });
    expect(output).toContain("# fail 0");
  });
}
