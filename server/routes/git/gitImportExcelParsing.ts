// Extracted from ./registerGitExcelImportRoutes.ts
import { excelSerialDateParts } from "../../lib/uploadedWorkbook";
import { parseMoneyInput } from "../../lib/money";

// Plain digits, or digits grouped in thousands with commas ("1,250.50"). A comma
// anywhere else ("1,25") is ambiguous and refused rather than guessed.
const IMPORT_AMOUNT = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;
const MAX_IMPORT_AMOUNT = 1_000_000_000;

/** A non-negative amount from an Excel cell, or null when the cell is not exactly one number. */
export function parseImportAmount(value: unknown): string | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 && value <= MAX_IMPORT_AMOUNT ? String(value) : null;
  }
  const text = String(value).trim();
  if (!IMPORT_AMOUNT.test(text)) return null;
  const amount = parseMoneyInput(text.replace(/,/g, ""));
  if (!amount || amount.gt(MAX_IMPORT_AMOUNT)) return null;
  return amount.toString();
}

/** Convert any value to a plain string — handles JS Date objects from Excel */
export function toStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    // Format as YYYY-MM-DD in UTC to avoid timezone shifts
    const y = v.getUTCFullYear();
    const m = String(v.getUTCMonth() + 1).padStart(2, "0");
    const d = String(v.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(v).trim();
}

/**
 * For optional text fields: treats numeric 0 (Excel blank) as empty string.
 */
export function toOptStr(v: unknown): string {
  if (v === null || v === undefined || v === 0 || v === "") return "";
  const s = String(v).trim();
  return s === "0" ? "" : s;
}

/**
 * Convert a value to a YYYY-MM-DD date string.
 * Handles JS Date objects, properly-formatted strings, AND Excel serial numbers
 * (which appear as plain integers like 46043 when the cell has no date format).
 * Treats 0 / "0" / blank as empty (Excel stores empty date cells as 0).
 */
export function toDateStr(v: unknown): string {
  // Numeric 0 = blank date cell in Excel
  if (v === null || v === undefined || v === "" || v === 0) return "";
  if (v instanceof Date) {
    const y = v.getUTCFullYear();
    const m = String(v.getUTCMonth() + 1).padStart(2, "0");
    const d = String(v.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const s = String(v).trim();
  if (!s || s === "0") return "";
  // Already a valid ISO date (YYYY-MM-DD)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // DD/MM/YYYY or D/M/YYYY (most common non-ISO format for this region)
  const dmySlash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmySlash) {
    const dd = String(dmySlash[1]).padStart(2, "0");
    const mm = String(dmySlash[2]).padStart(2, "0");
    const yyyy = dmySlash[3];
    const d2 = new Date(`${yyyy}-${mm}-${dd}`);
    if (!isNaN(d2.getTime())) return `${yyyy}-${mm}-${dd}`;
  }
  // DD-MM-YYYY or D-M-YYYY
  const dmyDash = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dmyDash) {
    const dd = String(dmyDash[1]).padStart(2, "0");
    const mm = String(dmyDash[2]).padStart(2, "0");
    const yyyy = dmyDash[3];
    const d2 = new Date(`${yyyy}-${mm}-${dd}`);
    if (!isNaN(d2.getTime())) return `${yyyy}-${mm}-${dd}`;
  }
  // DD.MM.YYYY
  const dmyDot = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (dmyDot) {
    const dd = String(dmyDot[1]).padStart(2, "0");
    const mm = String(dmyDot[2]).padStart(2, "0");
    const yyyy = dmyDot[3];
    const d2 = new Date(`${yyyy}-${mm}-${dd}`);
    if (!isNaN(d2.getTime())) return `${yyyy}-${mm}-${dd}`;
  }
  // Excel serial number (e.g. 46043 → 2026-02-07)
  return parseIntegerValue(s);
}

// Normalise column header → internal key
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export const COL: Record<string, string> = {
  container: "containerNumber",
  containerno: "containerNumber",
  containernum: "containerNumber",
  containernumber: "containerNumber",
  status: "status",
  platetruckno: "numberPlate",
  platetruck: "numberPlate",
  plate: "numberPlate",
  numberplate: "numberPlate",
  truck: "numberPlate",
  trucknumber: "numberPlate",
  plateno: "numberPlate",
  eta: "eta",
  etayyyymmdd: "eta",
  neweta: "eta",
  newetayyyymmdd: "eta",
  newarrivaldate: "eta",
  arrivaldate: "eta",
  borderdate: "borderDate",
  borderdateyyyymmdd: "borderDate",
  transporter: "transporter",
  location: "trackingLocation",
  trackinglocation: "trackingLocation",
  agent: "agent",
  dutyfee: "dutyFee",
  duty: "dutyFee",
  transportfee: "transportFee",
  trackingdescription: "trackingDescription",
  description: "trackingDescription",
  freightstatus: "freightStatus",
  freight: "freightStatus",
  docsreceived: "docReceived",
  docs: "docReceived",
  docreceived: "docReceived",
  documentsreceived: "docReceived",
  docssentdate: "docsSentDate",
  docssentdateyyyymmdd: "docsSentDate",
  docssent: "docsSentDate",
  sentdate: "docsSentDate",
  trackinglink: "trackingLink",
  link: "trackingLink",
  tracklink: "trackingLink",
  shopname: "shopName",
  shop: "shopName",
  store: "shopName",
  storename: "shopName",
  clientshop: "shopName",
};

// Status values — stored with exact casing; compare case-insensitively so
// user input like "otw" or "AT PORT" still works.
export const STATUS_CANONICAL: Record<string, string> = {};
for (const s of [
  "OTW",
  "Sea",
  "At Port",
  "Left Dar",
  "At Border",
  "In Transit",
  "Arrived",
  "Offloaded",
  "Closed",
  "Completed",
]) {
  STATUS_CANONICAL[s.toLowerCase()] = s;
}
export const VALID_FREIGHT = new Set(["Yes", "No", "Pending"]);

function parseIntegerValue(s: string) {
  const n = Number(s);
  if (!isNaN(n) && Number.isInteger(n) && n > 1000 && n < 200000) {
    try {
      const parsed = excelSerialDateParts(n);
      if (parsed && parsed.y > 1900 && parsed.y < 2100) {
        const mm = String(parsed.m).padStart(2, "0");
        const dd = String(parsed.d).padStart(2, "0");
        return `${parsed.y}-${mm}-${dd}`;
      }
    } catch {
      /* fall through */
    }
  }
  return s;
}
