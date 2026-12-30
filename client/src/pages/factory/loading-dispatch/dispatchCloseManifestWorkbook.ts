import type { UniversalExcelAppearance } from "@shared/universal-excel/design";
import type { UniversalExcelColumn } from "@shared/universal-excel/engineAsCell";
import type { UniversalExcelWorkbookSpec } from "@shared/universal-excel/engine";
import type { Report } from "./useFactoryLoadingDispatchReportStateTypes";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

export type DispatchClosureTarget = {
  companyId: number;
  orderId: number;
  dispatchId: number;
  closureId: string;
  revision: number;
};

export function parseDispatchClosureTarget(
  scope: { companyId: number | null | undefined; orderId: number; dispatchId: number },
  close: { status: string; revision: number; closureId: string }
): DispatchClosureTarget | null {
  const { companyId, orderId, dispatchId } = scope;
  const { status, revision, closureId } = close;
  if (
    !companyId ||
    status !== "CLOSED" ||
    typeof closureId !== "string" ||
    !/^[1-9]\d*$/.test(closureId) ||
    !Number.isSafeInteger(Number(closureId)) ||
    !Number.isSafeInteger(revision) ||
    revision <= 0
  ) {
    return null;
  }
  return { companyId, orderId, dispatchId, closureId, revision };
}

export function buildDispatchCloseManifestSpec(
  report: Report,
  target: DispatchClosureTarget,
  appearance?: UniversalExcelAppearance
): UniversalExcelWorkbookSpec {
  if (getReportSource(report, target)) {
    throw new Error(factoryLoadingText("factory-loading.theExactClosedDispatch"));
  }

  const uniqueBales = new Map<number, (typeof report.scans)[number]>();
  for (const scan of report.scans) {
    if (
      scan?.dispatchId !== String(target.dispatchId) ||
      !Number.isSafeInteger(scan.baleId) ||
      scan.baleId <= 0 ||
      typeof scan.baleReference !== "string" ||
      !scan.baleReference.trim() ||
      typeof scan.productName !== "string" ||
      !scan.productName.trim() ||
      !Number.isFinite(scan.weightKg) ||
      scan.weightKg < 0
    ) {
      throw new Error(factoryLoadingText("factory-loading.theSavedManifestContains"));
    }
    // The closure comparison counts a bale once, taking the last active scan
    // if a historical anomaly produced repeated scans for the same bale.
    uniqueBales.set(scan.baleId, scan);
  }

  const references = new Set<string>();
  const rows = [...uniqueBales.values()].map((scan) => {
    const barcode = scan.baleReference.trim();
    if (references.has(barcode)) throw new Error(factoryLoadingText("factory-loading.theSavedManifestContains2"));
    references.add(barcode);
    // Explicit allowlist: never forward the report, audit entries or scan objects.
    return { barcode, item: scan.productName, qty: 1, kg: scan.weightKg };
  });
  const totalKg = Math.round(rows.reduce((sum, row) => sum + row.kg, 0) * 1000) / 1000;
  const summary = report.comparison?.summary;
  if (summary?.verifiedBales !== rows.length || summary.verifiedWeightKg !== totalKg) {
    throw new Error(factoryLoadingText("factory-loading.theSavedManifestDoes"));
  }

  return {
    schemaVersion: 1,
    title: factoryLoadingText("factory-loading.dispatchBaleManifest"),
    mode: "report",
    appearance,
    sheets: [
      {
        kind: "table",
        name: "Dispatch",
        columns: [
          barcodeColumn(),
          {
            key: "item",
            header: factoryLoadingText("factory-loading.itemName"),
            type: "text",
            width: 36,
            required: true,
          },
          { key: "qty", header: factoryLoadingText("factory-loading.qty"), type: "integer", required: true },
          { key: "kg", header: "KG", type: "decimal", numFmt: "#,##0.###", required: true },
        ],
        rows,
        footer: { item: "TOTAL", qty: rows.length, kg: totalKg },
        autoFilter: true,
        freezeHeader: true,
      },
    ],
  };
}

function getReportSource(report: Report, target: DispatchClosureTarget) {
  return (
    !report ||
    report.source !== "CLOSURE" ||
    report.loading?.orderId !== target.orderId ||
    report.trip?.id !== String(target.dispatchId) ||
    report.trip.status !== "CLOSED" ||
    report.closure?.id !== target.closureId ||
    report.closure.revision !== target.revision ||
    report.manifestAvailable !== true ||
    !Array.isArray(report.scans) ||
    report.scans.length === 0
  );
}

function barcodeColumn(): UniversalExcelColumn {
  return {
    key: "barcode",
    header: factoryLoadingText("factory-loading.barcode"),
    type: "text",
    width: 24,
    required: true,
  };
}
