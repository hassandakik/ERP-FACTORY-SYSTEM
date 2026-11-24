import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { notificationHistoryQuery } from "../server/lib/notificationHistoryQuery";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

describe("Phase 6 notification history", () => {
  it("accepts existing query parameters and validated history cursors", () => {
    expect(notificationHistoryQuery.parse({ unread: "true" })).toEqual({ unread: "true" });
    expect(notificationHistoryQuery.parse({ history: "true", beforeId: "42", limit: "31" })).toEqual({
      history: "true",
      beforeId: 42,
      limit: 31,
    });
  });

  it("rejects malformed or unbounded requests", () => {
    for (const query of [
      { limit: "0" },
      { limit: "101" },
      { limit: "-1" },
      { limit: "NaN" },
      { beforeId: "2147483648" },
      { beforeId: ["1", "2"] },
      { unread: "yes" },
      { type: "unknown" },
      { companyId: "12" },
    ]) {
      expect(notificationHistoryQuery.safeParse(query).success).toBe(false);
    }
  });

  it("keeps cursor pagination inside the recipient and active company scope", () => {
    const routes = read("server/routes/notificationRoutes.ts");
    expect(routes).toContain("eq(notifications.recipientUserId, userId)");
    expect(routes).toContain("eq(notifications.companyId, companyId)");
    expect(routes).toContain("lt(notifications.id, beforeId)");
    expect(routes).toContain('history === "true" ? desc(notifications.id)');
  });

  it("keeps query cache isolated by company and history mode", () => {
    const state = read("client/src/components/useNotificationsCenterState.ts");
    expect(state).toContain('companyQueryKey("/api/notifications", companyId, activeTab, history, beforeId)');
    expect(state).toContain("notificationRows.slice(0, pageSize)");
    expect(state).toContain("pageState.companyId === companyId");
    expect(state).toContain("setHistoryState(true)");
    expect(state).toContain('throw new Error("Unable to load notifications")');
  });
});
