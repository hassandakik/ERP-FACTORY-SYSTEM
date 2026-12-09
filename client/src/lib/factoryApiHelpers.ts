import { formatNumber } from "@/lib/format/numbers";
// Extracted from ./factoryApi.ts

export type AppMode = "erp" | "factory" | "properties";

export interface PostOffloadImpactPreviewResponse {
  confirmationToken: string;
  preview: {
    containerNumber: string;
    currentContainerCostPerKgUsd: string;
    projectedContainerCostPerKgUsd: string;
    fullContainerValueDeltaUsd: string;
    containerRemainingKg: string;
    remainingFraction: string;
    supplierLockedRateBefore: string | null;
    supplierLockedRateProjected: string | null;
    supplierInventoryValueDeltaUsd: string;
    historicalReplaySafe: boolean;
    historicalReplayBlockedReasons: string[];
    scope: {
      supplierOwnedSources: number;
      affectedSourceRows: number;
      affectedBatches: number;
      openBatches: number;
      completedBatches: number;
      availableBales: number;
      finalizedBalesExcluded: number;
    };
  };
}

export interface PostOffloadReconciliationResponse {
  postOffloadReconciliation?: {
    reports?: {
      queryKeys?: unknown;
    };
  };
}

export type RequestDelegate = (method: string, url: string, data?: unknown) => Promise<Response>;

function money(value: string | number | null | undefined): string {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed)
    ? formatNumber(parsed, { minimumFractionDigits: 2, maximumFractionDigits: 6 })
    : "0.00";
}

export function buildPostOffloadImpactConfirmation(preview: PostOffloadImpactPreviewResponse["preview"]): string {
  const remainingPercent = Math.max(0, Math.min(100, Number(preview.remainingFraction || 0) * 100));
  const lines = [
    `Container: ${preview.containerNumber}`,
    `Container cost/kg: $${money(preview.currentContainerCostPerKgUsd)} → $${money(preview.projectedContainerCostPerKgUsd)}`,
    `Full container value change: $${money(preview.fullContainerValueDeltaUsd)}`,
    `Remaining inventory: ${money(preview.containerRemainingKg)} kg (${remainingPercent.toFixed(2)}%)`,
    `Current inventory value change: $${money(preview.supplierInventoryValueDeltaUsd)}`,
  ];

  if (preview.supplierLockedRateBefore || preview.supplierLockedRateProjected) {
    lines.push(
      `Supplier locked rate: $${money(preview.supplierLockedRateBefore)} → $${money(preview.supplierLockedRateProjected)}`
    );
  }

  lines.push(
    "",
    `Historical scope: ${preview.scope.supplierOwnedSources} supplier source(s), ${preview.scope.affectedBatches} batch(es), ${preview.scope.availableBales} available bale(s).`
  );

  if (preview.scope.completedBatches > 0) {
    lines.push(`${preview.scope.completedBatches} completed batch(es) are included in the protected replay.`);
  }
  if (preview.scope.finalizedBalesExcluded > 0) {
    lines.push(
      `WARNING: ${preview.scope.finalizedBalesExcluded} sold/finalized bale(s) are excluded from automatic replay and will still require the protected admin repair flow.`
    );
  }
  if (!preview.historicalReplaySafe) {
    const reasons = preview.historicalReplayBlockedReasons.join(", ") || "historical replay safety checks failed";
    lines.push(
      `WARNING: Historical replay is currently blocked (${reasons}). The charge can be recorded, but historical production costs may require admin repair.`
    );
  }

  lines.push("", "Continue and save these charges?");
  return lines.join("\n");
}

export function jsonResponseFrom(source: Response, payload: unknown): Response {
  const headers = new Headers(source.headers);
  headers.set("Content-Type", "application/json");
  headers.delete("Content-Length");
  return new Response(JSON.stringify(payload), {
    status: source.status,
    statusText: source.statusText,
    headers,
  });
}
