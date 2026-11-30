/** The report's authoritative FX rows, not a new accounting calculation. */
export interface FxHistoryBreakdown {
  label: string;
  native?: string;
  usd: number;
  sourceKey?: string;
  bookUsd?: number;
  currentUsd?: number;
}
export interface FxTotalRow {
  value: number;
  breakdown?: FxHistoryBreakdown[];
}
export interface FxAccountEvidence {
  sourceKey: string;
  label: string;
  currencies: string[];
}
export interface FxReportAccount extends FxAccountEvidence {
  gain: number | null;
  loss: number | null;
  details: FxHistoryBreakdown[];
}

/** Display only accounts with a non-zero net FX amount at USD-cent precision. */
export function hasVisibleFxResult(account: FxReportAccount): boolean {
  const net = (account.gain ?? 0) - (account.loss ?? 0);
  return Number.isFinite(net) && Math.round(Math.abs(net) * 100) > 0;
}

export function buildFxReportAccounts(
  gain?: FxTotalRow, loss?: FxTotalRow, evidence: FxAccountEvidence[] = [],
): FxReportAccount[] {
  const rows = new Map<string, FxReportAccount>();
  for (const account of evidence) {
    rows.set(account.sourceKey, { ...account, gain: null, loss: null, details: [] });
  }
  for (const [side, total] of [["gain", gain], ["loss", loss]] as const) {
    (total?.breakdown ?? []).forEach((detail, index) => {
      // Missing IDs must never collapse unrelated accounts with the same name.
      const key = detail.sourceKey || `unlinked:${side}:${index}`;
      const row: FxReportAccount = rows.get(key) ?? {
        sourceKey: key, label: detail.label, currencies: [], gain: null, loss: null, details: [],
      };
      row.label = detail.label;
      row[side] = (row[side] ?? 0) + Math.abs(detail.usd);
      row.details.push(detail);
      row.currencies = [...new Set([...row.currencies, ...(detail.native?.match(/\b[A-Z]{3}\b/g) ?? [])])].sort();
      rows.set(key, row);
    });
  }
  return [...rows.values()].sort((a, b) =>
    (Math.abs((b.gain ?? 0) - (b.loss ?? 0)) - Math.abs((a.gain ?? 0) - (a.loss ?? 0))) ||
    a.label.localeCompare(b.label),
  );
}
