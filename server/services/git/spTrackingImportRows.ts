import { excelSerialDateParts } from "../../lib/uploadedWorkbook";
import { z } from "zod";
import { emptyBody, emptyQuery, type RequestSchemas } from "../../lib/validateRequest";
import { SP_GIT_STATUSES } from "../../lib/spGitTracking";
import { SP_IMPORT_COLUMNS } from "../spTrackingImportRows";

export const aliases: Record<string, keyof typeof SP_IMPORT_COLUMNS | "containerNumber"> = {
  container: "containerNumber",
  containerno: "containerNumber",
  containernumber: "containerNumber",
  status: "status",
  platetruckno: "numberPlate",
  platetruck: "numberPlate",
  numberplate: "numberPlate",
  trucknumber: "numberPlate",
  eta: "eta",
  etayyyymmdd: "eta",
  neweta: "eta",
  borderdate: "borderDate",
  borderdateyyyymmdd: "borderDate",
  transporter: "transporter",
  location: "trackingLocation",
  trackinglocation: "trackingLocation",
  agent: "agent",
  dutyfee: "dutyFee",
  transportfee: "transportFee",
  docsreceived: "docReceived",
  docreceived: "docReceived",
  docssentdate: "docsSentDate",
  docssentdateyyyymmdd: "docsSentDate",
  trackinglink: "trackingLink",
  trackingdescription: "trackingDescription",
  description: "trackingDescription",
  freightstatus: "freightStatus",
  shopname: "shopName",
  shop: "shopName",
  bldocs: "blDocs",
};
export const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
export const str = (value: unknown): string =>
  value == null ? "" : value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim();
const isoDate = (value: unknown): string | null => {
  if (value == null || value === "" || value === 0) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const raw = str(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const dmy = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const serial = Number(raw);
  if (Number.isInteger(serial) && serial > 1000 && serial < 200000) {
    const parsed = excelSerialDateParts(serial);
    if (parsed) return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }
  throw new Error("Invalid date");
};

/** Open container ids keyed by their trimmed, upper-cased container number. */
export function containerIdsByNumber(
  rows: Array<{ id: number; container_number: string | null }>
): Map<string, number> {
  const mapped = new Map<string, number>();
  for (const row of rows) {
    if (row.container_number) mapped.set(row.container_number.trim().toUpperCase(), row.id);
  }
  return mapped;
}

// Multipart upload of a single `file`; no form fields are read.
export const spImportExcelInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
export const spImportUndoInput = {
  query: emptyQuery,
  body: z.strictObject({ importId: z.string().optional() }),
} satisfies RequestSchemas;

export function isTemplateNumber(number: string) {
  return !number || number.includes("REQUIRED") || number === "MSKU1234567" || number === "TCNU9876543";
}
export function trackingPatch(normalized: Record<string, unknown>) {
  const patch: Record<string, unknown> = {};
  for (const name of Object.keys(SP_IMPORT_COLUMNS) as Array<keyof typeof SP_IMPORT_COLUMNS>) {
    const v = normalized[name];
    if (v == null || v === "") continue;

    patch[name] = trackingValue(name, v);
  }
  return patch;
}
function trackingValue(name: keyof typeof SP_IMPORT_COLUMNS, v: unknown) {
  if (name === "eta" || name === "borderDate" || name === "docsSentDate") return isoDate(v);
  if (name === "dutyFee" || name === "transportFee") return logisticsAmount(v);
  if (name === "freightStatus") return freightStatus(v);
  if (name === "docReceived") return ["yes", "y", "true", "1"].includes(str(v).toLowerCase());
  if (name === "status") return activeStatus(v);
  return str(v);
}
function logisticsAmount(v: unknown) {
  const amt = Number(str(v).replace(/,/g, ""));
  if (!Number.isFinite(amt) || amt < 0 || amt > 1_000_000_000) throw new Error("Invalid logistics amount");
  return String(amt);
}
function freightStatus(value: unknown) {
  const canonical = ["Yes", "No", "Pending"].find((v) => v.toLowerCase() === str(value).toLowerCase());
  if (!canonical) throw new Error("Freight status must be Yes, No or Pending");
  return canonical;
}
function activeStatus(v: unknown) {
  const canonical = SP_GIT_STATUSES.find((status) => status.toLowerCase() === str(v).toLowerCase());
  if (!canonical) throw new Error("Invalid active GIT status (offload through the proper workflow)");
  return canonical;
}
