import { labelSet } from "@/i18n/labelSet";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

export type TransporterDirectoryRow = {
  id: number;
  name: string;
  phone: string | null;
  totalCharged: number;
  totalPaid: number;
  outstanding: number;
};

export const transporterFields = ["name", "phone", "totalCharged", "totalPaid", "outstanding"] as const;
export type TransporterField = (typeof transporterFields)[number];
export const transporterLabels = labelSet(
  {
    name: "factory-loading.transporter",
    phone: "factory-loading.phone",
    totalCharged: "factory-loading.totalChargedUsd",
    totalPaid: "factory-loading.totalPaidUsd",
    outstanding: "factory-loading.outstandingUsd",
  },
  factoryLoadingText
);
export const transporterKinds = {
  name: "text",
  phone: "text",
  totalCharged: "number",
  totalPaid: "number",
  outstanding: "number",
} as const satisfies Record<TransporterField, HeaderKind>;

export const transporterValues: Readonly<Record<TransporterField, (row: TransporterDirectoryRow) => string | null>> = {
  name: (row) => row.name || null,
  phone: (row) => row.phone || null,
  totalCharged: (row) => String(row.totalCharged),
  totalPaid: (row) => String(row.totalPaid),
  outstanding: (row) => String(row.outstanding),
};

// The list endpoint returns every active row and includes companyId from its database row.
// Reject mismatched or new paginated shapes instead of treating them as the full company directory.
export function readFactoryTransporterDirectory(
  result: unknown,
  companyId: number | undefined
): TransporterDirectoryRow[] | null {
  if (!Number.isSafeInteger(companyId) || !companyId || companyId <= 0 || !Array.isArray(result)) return null;
  const seen = new Set<number>();
  const rows: TransporterDirectoryRow[] = [];
  for (const raw of result as unknown[]) {
    if (!raw || typeof raw !== "object") return null;
    const entry = raw as Record<string, unknown>;
    if (
      entry.companyId !== companyId ||
      typeof entry.id !== "number" ||
      !Number.isSafeInteger(entry.id) ||
      entry.id <= 0 ||
      seen.has(entry.id) ||
      typeof entry.name !== "string" ||
      !isFiniteAmount(entry.totalCharged) ||
      !isFiniteAmount(entry.totalPaid) ||
      !isFiniteAmount(entry.outstanding)
    )
      return null;
    seen.add(entry.id);
    rows.push({
      id: entry.id,
      name: entry.name,
      phone: typeof entry.phone === "string" ? entry.phone : null,
      totalCharged: entry.totalCharged,
      totalPaid: entry.totalPaid,
      outstanding: entry.outstanding,
    });
  }
  return rows;
}

function isFiniteAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
