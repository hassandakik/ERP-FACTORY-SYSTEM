import { describe, expect, it } from "vitest";
import { summarizePreparedPageReads } from "@/lib/offline/offlineBackgroundCatalog";

describe("offline preparation coverage reporting", () => {
  it("does not mark a company with no reviewed page recipes as ready", () => {
    expect(summarizePreparedPageReads({ completed: 0, attempted: 0, known: 0, partial: false })).toMatchObject({
      state: "partial",
      detail: expect.stringContaining("No reviewed"),
    });
  });

  it("counts known variants omitted from a bounded run as incomplete", () => {
    expect(summarizePreparedPageReads({ completed: 50, attempted: 50, known: 68, partial: false })).toMatchObject({
      state: "partial",
      detail: expect.stringContaining("18"),
    });
  });

  it("distinguishes a complete reviewed batch from complete offline coverage", () => {
    expect(summarizePreparedPageReads({ completed: 12, attempted: 12, known: 12, partial: false })).toMatchObject({
      state: "ready",
      detail: expect.stringContaining("Other screens"),
    });
  });

  it("reports incomplete or interrupted runs even with no explicit failed request", () => {
    for (const partial of [false, true]) {
      expect(summarizePreparedPageReads({ completed: 2, attempted: 3, known: 3, partial }).state).toBe("partial");
    }
    expect(summarizePreparedPageReads({ completed: 3, attempted: 3, known: 3, partial: true }).state).toBe("partial");
  });
});
