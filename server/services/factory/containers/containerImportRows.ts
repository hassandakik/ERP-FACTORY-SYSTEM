import { parseMoneyInput, toMoney } from "../../../lib/money";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

// Rows come from the client's Excel mapper (all strings). The handler checks
// each row and reports per-row errors, so the values stay loosely typed here.
const cell = z.string().nullable().optional();
export const importContainersInput = {
  query: emptyQuery,
  body: z.strictObject({
    rows: z
      .array(
        z.strictObject({
          containerNumber: cell,
          supplierName: cell,
          origin: cell,
          totalKg: cell,
          ratePerKg: cell,
          currencyCode: cell,
          fxRateToUsd: cell,
          fxSource: cell,
          arrivalDate: cell,
          notes: cell,
          status: cell,
          commissionAmount: cell,
          commissionCurrencyCode: cell,
        })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

/** Daybook description parts of an imported container: number, supplier, kg and rate when present. */
export function containerImportDescriptionParts(input: {
  containerNumber: string;
  supplierName: string | null | undefined;
  totalKg: number;
  ratePerKg: number;
  currencyCode: string;
}) {
  const { containerNumber, supplierName, totalKg, ratePerKg, currencyCode } = input;
  return [
    containerNumber,
    supplierName?.trim() || null,
    totalKg > 0 ? `${totalKg.toLocaleString()} kg` : null,
    ratePerKg > 0 ? `${ratePerKg} ${currencyCode}/kg` : null,
  ].filter(Boolean);
}

const VALID_STATUSES = ["PENDING", "IN_TRANSIT", "AVAILABLE", "OFFLOADED"];
const VALID_CURRENCIES = ["USD", "EUR", "AUD", "LBP", "GBP", "XOF", "XAF", "CFA"];

type ImportRow = NonNullable<z.infer<typeof importContainersInput.body>["rows"]>[number];
type RowError = { error: string };
type ImportFx = { fxSource: "manual" | "auto"; manualRate: number | null };
type ParsedImportRow = ImportFx & { status: string; currencyCode: string; ratePerKg: number; totalKg: number };

/** The row's FX source and, for a MANUAL row, its own rate to USD. */
function parseImportFx(row: ImportRow, rowNum: number, currencyCode: string): RowError | ImportFx {
  const fxSource = (row.fxSource || "").toUpperCase() === "MANUAL" ? "manual" : "auto";
  let manualRate: number | null = null;
  if (fxSource === "manual" && row.fxRateToUsd) {
    const parsedManualRate = toMoney(row.fxRateToUsd).toNumber();
    if (currencyCode !== "USD" && !(parsedManualRate > 0)) {
      return { error: `Row ${rowNum} (${row.containerNumber}): Invalid manual fxRateToUsd for ${currencyCode}` };
    }
    manualRate = parsedManualRate;
  } else if (fxSource === "manual") {
    return { error: `Row ${rowNum} (${row.containerNumber}): fxSource is MANUAL but fxRateToUsd was not provided` };
  }
  return { fxSource, manualRate };
}

/** Checks one import row's status, currency, amounts and FX source; the first problem is reported. */
export function parseImportRow(row: ImportRow, rowNum: number): RowError | ParsedImportRow {
  const status = (row.status || "PENDING").toUpperCase();
  if (!VALID_STATUSES.includes(status)) {
    return {
      error: `Row ${rowNum} (${row.containerNumber}): Invalid status "${row.status}". Must be one of: ${VALID_STATUSES.join(", ")}`,
    };
  }

  const currencyCode = (row.currencyCode || "USD").toUpperCase();
  if (!VALID_CURRENCIES.includes(currencyCode)) {
    return { error: `Row ${rowNum} (${row.containerNumber}): Invalid currency "${row.currencyCode}"` };
  }

  const ratePerKg = toMoney(row.ratePerKg).toNumber();
  const totalKg = toMoney(row.totalKg).toNumber();

  if (row.totalKg && parseMoneyInput(row.totalKg) === null) {
    return { error: `Row ${rowNum} (${row.containerNumber}): Invalid Total Kg value` };
  }
  if (row.ratePerKg && parseMoneyInput(row.ratePerKg) === null) {
    return { error: `Row ${rowNum} (${row.containerNumber}): Invalid Rate/Kg value` };
  }

  const fx = parseImportFx(row, rowNum, currencyCode);
  if ("error" in fx) return fx;
  const { fxSource, manualRate } = fx;
  return { status, currencyCode, ratePerKg, totalKg, fxSource, manualRate };
}
