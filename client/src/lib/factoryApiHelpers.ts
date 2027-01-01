import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { formatNumber } from "@/lib/format/numbers";
import { panelsText } from "@/i18n/catalog/panels";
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

/** The preview keeps up to six decimals: a cost per kg can be a fraction of a cent. */
const IMPACT_DIGITS = { minimumFractionDigits: 2, maximumFractionDigits: 6 };

const impactUsd = (value: string | number | null | undefined) =>
  formatMoneyDisplay(value ?? 0, { currency: "USD", ...IMPACT_DIGITS, placeholder: "$0.00" });

const impactNumber = (value: string | number | null | undefined) =>
  formatNumber(value ?? 0, { ...IMPACT_DIGITS, placeholder: "0.00" });

export function buildPostOffloadImpactConfirmation(preview: PostOffloadImpactPreviewResponse["preview"]): string {
  const remainingPercent = Math.max(0, Math.min(100, Number(preview.remainingFraction || 0) * 100));
  const lines = [
    `Container: ${preview.containerNumber}`,
    panelsText("panels.containerCostKg", {
      money: impactUsd(preview.currentContainerCostPerKgUsd),
      money2: impactUsd(preview.projectedContainerCostPerKgUsd),
    }),
    panelsText("panels.fullContainerValueChange", { money: impactUsd(preview.fullContainerValueDeltaUsd) }),
    panelsText("panels.remainingInventoryKg", {
      money: impactNumber(preview.containerRemainingKg),
      remainingPercent: remainingPercent.toFixed(2),
    }),
    panelsText("panels.currentInventoryValueChange", { money: impactUsd(preview.supplierInventoryValueDeltaUsd) }),
  ];

  if (preview.supplierLockedRateBefore || preview.supplierLockedRateProjected) {
    lines.push(
      panelsText("panels.supplierLockedRate", {
        money: impactUsd(preview.supplierLockedRateBefore),
        money2: impactUsd(preview.supplierLockedRateProjected),
      })
    );
  }

  lines.push(
    "",
    panelsText("panels.historicalScopeSupplierSource", {
      supplierOwnedSources: preview.scope.supplierOwnedSources,
      affectedBatches: preview.scope.affectedBatches,
      availableBales: preview.scope.availableBales,
    })
  );

  if (preview.scope.completedBatches > 0) {
    lines.push(`${preview.scope.completedBatches} completed batch(es) are included in the protected replay.`);
  }
  if (preview.scope.finalizedBalesExcluded > 0) {
    lines.push(
      panelsText("panels.warningSoldFinalizedBale", { finalizedBalesExcluded: preview.scope.finalizedBalesExcluded })
    );
  }
  if (!preview.historicalReplaySafe) {
    const reasons = preview.historicalReplayBlockedReasons.join(", ") || "historical replay safety checks failed";
    lines.push(panelsText("panels.warningHistoricalReplayIs", { reasons }));
  }

  lines.push("", panelsText("panels.continueAndSaveThese"));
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
