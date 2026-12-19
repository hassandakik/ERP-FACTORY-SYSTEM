import { COL, norm, parseImportAmount, toDateStr, toOptStr, toStr, VALID_FREIGHT } from "./gitImportExcelParsing";

export function applyDocumentReceipt(v: string, updateData: Record<string, unknown>) {
  if (v === "yes" || v === "y" || v === "true" || v === "1") {
    updateData.docReceived = true;
  } else if (v === "no" || v === "n" || v === "false" || v === "0" || v === "") {
    updateData.docReceived = false;
  }
}

export function applyFreightStatus(freightStatus: string, updateData: Record<string, unknown>) {
  if (freightStatus && VALID_FREIGHT.has(freightStatus)) {
    updateData.freightStatus = freightStatus;
  }
}

export function readCharges(rawMap: Record<string, unknown>, updateData: Record<string, unknown>) {
  const shopName = toOptStr(rawMap.shopName);
  if (shopName) updateData.shopName = shopName;

  // ── Date fields: serial numbers + blanks safely handled ──────────────
  const etaDate = toDateStr(rawMap.eta);
  if (etaDate) updateData.eta = etaDate;

  const borderDate = toDateStr(rawMap.borderDate);
  if (borderDate) updateData.borderDate = borderDate;

  const docsSentDate = toDateStr(rawMap.docsSentDate);
  if (docsSentDate) updateData.docsSentDate = docsSentDate;

  // ── Numeric money fields: 0 is a valid value ─────────────────────────
  // Thousands separators are accepted; any cell that is not exactly one
  // amount is reported for the row, never truncated to its leading digits.
  let badAmount: string | null = null;
  for (const [field, label] of [
    ["dutyFee", "duty fee"],
    ["transportFee", "transport fee"],
  ] as const) {
    const value = rawMap[field];
    // A blank cell (including one holding only spaces) leaves the fee unchanged.
    if (value === undefined || value === null || String(value).trim() === "") continue;
    const amount = parseImportAmount(value);
    if (amount === null) {
      badAmount = `invalid ${label} "${toStr(value)}"`;
      break;
    }
    updateData[field] = amount;
  }
  return badAmount;
}

export function applyTransportFields(rawMap: Record<string, unknown>, updateData: Record<string, unknown>) {
  const numberPlate = toOptStr(rawMap.numberPlate);
  if (numberPlate) updateData.numberPlate = numberPlate;

  const transporter = toOptStr(rawMap.transporter);
  if (transporter) updateData.transporter = transporter;

  const trackingLocation = toOptStr(rawMap.trackingLocation);
  if (trackingLocation) updateData.trackingLocation = trackingLocation;

  const agent = toOptStr(rawMap.agent);
  if (agent) updateData.agent = agent;

  const trackingDescription = toOptStr(rawMap.trackingDescription);
  if (trackingDescription) updateData.trackingDescription = trackingDescription;

  const trackingLink = toOptStr(rawMap.trackingLink);
  if (trackingLink) updateData.trackingLink = trackingLink;
}

export function findContainerMatches(
  byNumber: Map<string, { id: number; containerNumber: string; companyId: number }[]>,
  ctrNum: string,
  selectedCompanyId: number
) {
  const candidates = byNumber.get(ctrNum) ?? [];
  // Prefer local records where the same number also exists in the parent;
  // never silently update an arbitrary container when matches are ambiguous.
  const owned = candidates.filter((candidate) => candidate.companyId === selectedCompanyId);
  const matches = owned.length ? owned : candidates;
  return matches;
}

export function isInstructionRow(lowerCtr: string) {
  return (
    lowerCtr.includes("required") ||
    lowerCtr.includes("used to match") ||
    lowerCtr.includes("container #") ||
    lowerCtr.includes("yyyy-mm-dd")
  );
}

export function readImportRow(raw: Record<string, unknown>) {
  const rawMap: Record<string, unknown> = {};
  const row: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(raw)) {
    const mapped = COL[norm(rawKey)];
    if (mapped) {
      rawMap[mapped] = rawVal;
      row[mapped] = toStr(rawVal);
    }
  }

  // ── Container number is the only required field ──────────────────────
  const ctrNum = row.containerNumber?.trim().toUpperCase() ?? "";
  return { rawMap, ctrNum };
}

export function indexContainers(
  allContainers: { id: number; containerNumber: string; companyId: number }[],
  byNumber: Map<string, { id: number; containerNumber: string; companyId: number }[]>
) {
  for (const candidate of allContainers) {
    const key = candidate.containerNumber.trim().toUpperCase();
    byNumber.set(key, [...(byNumber.get(key) ?? []), candidate]);
  }
}
