import { describe, expect, it } from "vitest";
import { createHmdReportHistoryBinding } from "../server/services/hmdConnector/reportHistoryBinding";

describe("HMD connector canonical report binding", () => {
  it("is immutable, source-pinned and refuses invented offset pagination", async () => {
    const binding = createHmdReportHistoryBinding({
      erpCommit: "e82a2aa88b69db311f8878f76053e9295c320be7",
      principalUserId: "synthetic-user",
    });
    expect(Object.isFrozen(binding)).toBe(true);
    expect(binding.name).toBe("hmd_report_history");
    await expect(
      binding.run({}, {}, { companyId: 1, input: { limit: 10, offset: 1, filters: {} } })
    ).rejects.toThrow("Canonical report cursor required");
  });
  it("rejects mutable or unpinned construction", () => {
    expect(() => createHmdReportHistoryBinding({ erpCommit: "main", principalUserId: "x" })).toThrow();
    expect(() => createHmdReportHistoryBinding({ erpCommit: "e".repeat(40), principalUserId: "" })).toThrow();
  });
});
