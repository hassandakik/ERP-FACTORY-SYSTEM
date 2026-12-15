/**
 * Another tab's committed rate revision arrives as an "fx" realtime message:
 * it refreshes rate-dependent reads (including the normally manual current
 * Net Position report), leaves unrelated stable and voucher reads alone, and
 * flushes both browser response-cache layers. Ordinary accounting writes keep
 * the manual-refresh safeguard for heavy reports.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bandwidthScopeFor,
  createPendingInvalidation,
  mergePendingInvalidation,
  pendingInvalidation,
  queryMatchesPendingInvalidation,
  resetPendingInvalidation,
} from "@/hooks/queryMatchesPendingInvalidation";

afterEach(() => resetPendingInvalidation());

const matches = (queryKey: unknown[]) => queryMatchesPendingInvalidation({ queryKey }, pendingInvalidation);

describe("realtime fx invalidation", () => {
  it("refreshes rate-dependent reads, even a mounted current Net Position, and flushes all cached bodies", () => {
    mergePendingInvalidation({ type: "invalidate", topics: ["fx"] });
    expect(matches(["/api/exchange-rates", 7])).toBe(true);
    expect(matches(["/api/stats/net-profit", 7])).toBe(true);
    expect(matches(["/api/vouchers", 7])).toBe(false);
    expect(matches(["/api/auth/me"])).toBe(false);
    expect(bandwidthScopeFor(pendingInvalidation)).toBe("all");
  });

  it("keeps heavy reports on manual refresh for an ordinary accounting write", () => {
    mergePendingInvalidation({ type: "invalidate", topics: ["accounting"] });
    expect(matches(["/api/stats/net-profit", 7])).toBe(false);
    expect(matches(["/api/daybook", 7])).toBe(true);
    expect(bandwidthScopeFor(pendingInvalidation)).toBe("live");
    expect(bandwidthScopeFor(createPendingInvalidation())).toBe("live");
  });
});
