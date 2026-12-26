import type { HeaderKind } from "@shared/columnHeaderConditions";
import { retailText } from "@/i18n/catalog/retail";

export interface RetailVarianceDisplayRow {
  id: number;
  name: string;
  color: string;
  size: string;
  barcode: string;
  expectedQuantity: number;
  countedQuantity: number | null;
  varianceQuantity: number | null;
  movementDuringCount: number | null;
  movementDelta: number | null;
}

export const varianceNumericFields = [
  "expectedQuantity",
  "countedQuantity",
  "varianceQuantity",
  "movementDuringCount",
  "movementDelta",
] as const;
export const varianceFields = ["product", ...varianceNumericFields] as const;
export type RetailVarianceField = (typeof varianceFields)[number];
export const varianceLabels = {
  get product() {
    return retailText("retail.product");
  },
  get expectedQuantity() {
    return retailText("retail.snapshot");
  },
  get countedQuantity() {
    return retailText("retail.counted");
  },
  get varianceQuantity() {
    return retailText("retail.countVariance");
  },
  get movementDuringCount() {
    return retailText("retail.salesDuringCount");
  },
  get movementDelta() {
    return retailText("retail.movement");
  },
} as const;
export const varianceKinds = {
  product: "text",
  expectedQuantity: "number",
  countedQuantity: "number",
  varianceQuantity: "number",
  movementDuringCount: "number",
  movementDelta: "number",
} as const satisfies Record<RetailVarianceField, HeaderKind>;

function decimal(value: number | null): string | null {
  return value === null ? null : String(value);
}
export const varianceValues = {
  product: (row: RetailVarianceDisplayRow) => row.name || null,
  expectedQuantity: (row: RetailVarianceDisplayRow) => decimal(row.expectedQuantity),
  countedQuantity: (row: RetailVarianceDisplayRow) => decimal(row.countedQuantity),
  varianceQuantity: (row: RetailVarianceDisplayRow) => decimal(row.varianceQuantity),
  movementDuringCount: (row: RetailVarianceDisplayRow) => decimal(row.movementDuringCount),
  movementDelta: (row: RetailVarianceDisplayRow) => decimal(row.movementDelta),
};

function isFiniteQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function isOptionalQuantity(value: unknown): value is number | null {
  return value === null || isFiniteQuantity(value);
}

// The variance endpoint returns all lines for one authorized, immutable finalized session.
export function readFinalizedVarianceRows(
  result: unknown,
  selection: { id: number; locationId: number }
): RetailVarianceDisplayRow[] | null {
  if (!result || typeof result !== "object") return null;
  const report = result as {
    session?: { id?: number; locationId?: number; status?: string; lineCount?: number };
    lines?: unknown;
  };
  if (
    report.session?.id !== selection.id ||
    report.session.locationId !== selection.locationId ||
    report.session.status !== "finalized" ||
    !Array.isArray(report.lines) ||
    report.session.lineCount !== report.lines.length
  )
    return null;
  const ids = new Set<number>();
  const rows: RetailVarianceDisplayRow[] = [];
  for (const raw of report.lines as unknown[]) {
    if (!raw || typeof raw !== "object") return null;
    const line = raw as Record<string, unknown>;
    if (
      typeof line.id !== "number" ||
      !Number.isSafeInteger(line.id) ||
      line.id <= 0 ||
      ids.has(line.id) ||
      !isFiniteQuantity(line.expectedQuantity) ||
      !isOptionalQuantity(line.countedQuantity) ||
      !isOptionalQuantity(line.varianceQuantity) ||
      !isOptionalQuantity(line.movementDuringCount) ||
      !isOptionalQuantity(line.movementDelta)
    )
      return null;
    ids.add(line.id);
    rows.push({
      id: line.id,
      ...varianceItemDetails(line),
      expectedQuantity: line.expectedQuantity,
      countedQuantity: line.countedQuantity,
      varianceQuantity: line.varianceQuantity,
      movementDuringCount: line.movementDuringCount,
      movementDelta: line.movementDelta,
    });
  }
  return rows;
}

function varianceItemDetails(line: Record<string, unknown>) {
  const name = typeof line.productName === "string" ? line.productName : line.name;
  return {
    name: typeof name === "string" ? name : "",
    color: typeof line.color === "string" ? line.color : "",
    size: typeof line.size === "string" ? line.size : "",
    barcode: typeof line.barcode === "string" ? line.barcode : "",
  };
}
