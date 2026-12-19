import { searchAny } from "@shared/searchNormalization";
/**
 * gitHelpers.ts — Shared helpers for GIT (Global In-Transit) read routes.
 *
 * Read-only. No INSERT / UPDATE / DELETE anywhere in this file.
 * All DB calls are SELECT-only.
 */

import { containers, intercompanyTrades, intercompanyDestinationReceipts } from "../../shared/schema";
import { activeLinkedReceipt } from "../services/intercompany/activeLinkedReceipt";
import { linkedReceiptEffectiveDate } from "../services/intercompany/linkedReceiptEffectiveFields";
import { inArray, sql } from "drizzle-orm";
import { type EnrichedContainer, type GitFilterQuery } from "./gitHelpersHelpers";
// ── Filter ────────────────────────────────────────────────────────────────────

export function applyGitFilters(rows: EnrichedContainer[], f: GitFilterQuery): EnrichedContainer[] {
  let out = rows;

  if (f.status) {
    const s = f.status.toLowerCase();
    out = out.filter((r) => r.status.toLowerCase() === s);
  }
  if (f.transporter) {
    const t = f.transporter.toLowerCase();
    out = out.filter((r) => (r.transporter ?? "").toLowerCase().includes(t));
  }
  if (f.agent) {
    const a = f.agent.toLowerCase();
    out = out.filter((r) => (r.agent ?? "").toLowerCase().includes(a));
  }
  if (f.location) {
    const l = f.location.toLowerCase();
    out = out.filter((r) => (r.trackingLocation ?? "").toLowerCase().includes(l));
  }

  const term = f.search || f.q;
  if (term) {
    out = out.filter((r) => searchAny(term, r.containerNumber, r.shopName, r.agent, r.transporter));
  }

  if (f.docsReady === "true") {
    out = out.filter((r) => r.docsReadyNotSent);
  }
  if (f.delayed === "true") {
    out = out.filter((r) => r.daysDelayed !== null && r.daysDelayed > 0);
  }
  if (f.overdue === "true") {
    out = out.filter((r) => r.isOverdue);
  }

  return out;
}

// ── Summary builder ───────────────────────────────────────────────────────────

export function excludeReceivedLinkedContainers(companyIds: number[]) {
  const trade = intercompanyTrades;
  const receipt = intercompanyDestinationReceipts;
  return sql`NOT EXISTS (
      SELECT 1 FROM ${trade}
      INNER JOIN ${receipt}
        ON ${receipt.tradeId} = ${trade.id}
        AND ${receipt.relationshipId} = ${trade.relationshipId}
        AND ${receipt.destinationCompanyId} = ${trade.destinationCompanyId}
      WHERE ${trade.physicalContainerId} = ${containers.id}
        AND ${trade.sourceCompanyId} = ${containers.companyId}
        AND ${trade.state} = 'active'
        AND (${inArray(trade.sourceCompanyId, companyIds)} OR ${inArray(trade.destinationCompanyId, companyIds)})
        AND ${activeLinkedReceipt()}
        AND ${linkedReceiptEffectiveDate} IS NOT NULL
    )`;
}
