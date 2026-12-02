/**
 * Category worker ids are normalized safely. Deactivation, the active-only
 * category reads and writes, and the category dialog are exercised in
 * tests/factory-worker-category-membership-http.test.ts and
 * tests/ui/factory-worker-category-dialog.test.tsx.
 */
import { describe, expect, it } from "vitest";
import { normalizeFactoryWorkerIds } from "../server/lib/factoryWorkerCategoryMembership";

describe("factory worker category membership", () => {
  it("normalizes category worker ids safely", () => {
    expect(normalizeFactoryWorkerIds([3, "3", 2, 0, -1, "bad", null, 2])).toEqual([3, 2]);
    expect(normalizeFactoryWorkerIds(null)).toEqual([]);
  });
});
