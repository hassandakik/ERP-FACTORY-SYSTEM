import { describe, expect, it, vi } from "vitest";

import { invalidateUserCompanySessions } from "../server/services/security/namedPermissionService";
import type { DatabasePool } from "../server/db";

/** The pool member the session invalidation calls. */
interface SessionPoolDouble {
  query?(text: string, values?: unknown[]): unknown;
}

describe("named permission session invalidation", () => {
  it("treats a missing lazy session table as an empty session store", async () => {
    const missingTable = Object.assign(new Error("relation session does not exist"), { code: "42P01" });
    const query = vi.fn(async () => Promise.reject(missingTable));
    const pool: SessionPoolDouble = { query };

    await expect(invalidateUserCompanySessions(pool as DatabasePool, "u1", 7)).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("still propagates unrelated database failures", async () => {
    const failure = Object.assign(new Error("connection failed"), { code: "08006" });
    const pool: SessionPoolDouble = { query: vi.fn(async () => Promise.reject(failure)) };

    await expect(invalidateUserCompanySessions(pool as DatabasePool, "u1", 7)).rejects.toBe(failure);
  });
});
