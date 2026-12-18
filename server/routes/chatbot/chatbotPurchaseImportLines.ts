import { parseMoneyInput } from "../../lib/money";

/** Every line's quantity and rate, or null when any of them does not parse. */
export function parseImportLines(rawLines: Array<{ qty?: unknown; rate?: unknown }>) {
  const parsedLines = rawLines.flatMap((line) => {
    const qty = parseMoneyInput(line.qty);
    const rate = parseMoneyInput(line.rate);
    return qty && rate ? [{ qty, rate }] : [];
  });
  return parsedLines.length === rawLines.length ? parsedLines : null;
}
