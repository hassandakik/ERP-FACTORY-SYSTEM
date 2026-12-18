import { describe, expect, it, vi } from "vitest";

const gateway = vi.hoisted(() => ({ runDataQuery: vi.fn(async () => ({ rows: [] })) }));
vi.mock("../server/chat/aiProviders", () => ({
  callAIWithFallback: vi.fn(async () => ({ response: '{"queryType":"profit_and_loss"}' })),
}));
vi.mock("../server/chat/reports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/chat/reports")>()),
  runDataQuery: gateway.runDataQuery,
}));

import type { AIProvider } from "../server/chat/aiProviders";
import { runPhase1DataQuery } from "../server/chat/dataQuery";
import { findReportDomain, reportDomains } from "../server/chat/reports";
import {
  findReportImplementation,
  implementedReportQueryTypes,
} from "../server/chat/reports/implementations/reportImplementationRegistry";

// The registry is the implementation of record: phase shards claim their
// query types and the schema-compatibility shard overrides the few whose legacy
// SQL drifted (container_cost_breakdown has no phase 5 handler left).
function implementedQueryTypes(): string[] {
  return implementedReportQueryTypes.filter((queryType) => findReportImplementation(queryType) !== undefined);
}

/** Not an AIProvider name; the gateway routing does not depend on the provider. */
const notAProvider: string = "openai";

describe("Phase 6 chat reporting architecture", () => {
  it("sends a classified chat data query through the stable report gateway", async () => {
    await runPhase1DataQuery({
      userMessage: "show me the profit and loss report",
      companyId: 7,
      selectedProvider: notAProvider as AIProvider,
      skip: false,
    });
    expect(gateway.runDataQuery).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: 7, params: expect.objectContaining({ queryType: "profit_and_loss" }) })
    );
  });

  it("registers seven focused domains", () => {
    expect(reportDomains.map((domain) => domain.domain).sort()).toEqual([
      "accounting",
      "containers",
      "customers-suppliers",
      "factory",
      "inventory",
      "operations",
      "sales",
    ]);
  });

  it("gives all 71 report types exactly one owner and implementation", () => {
    const owned = reportDomains.flatMap((domain) => [...domain.queryTypes]);
    const implemented = implementedQueryTypes();
    expect(owned).toHaveLength(71);
    expect(new Set(owned).size).toBe(71);
    expect(implemented).toHaveLength(71);
    expect(new Set(implemented).size).toBe(71);
    expect([...owned].sort()).toEqual([...implemented].sort());
    for (const queryType of implemented) expect(findReportDomain(queryType), queryType).toBeDefined();
  });
  // Shard and facade sizes are held by the code-line policy ratchet (npm run audit:file-lines).
});
