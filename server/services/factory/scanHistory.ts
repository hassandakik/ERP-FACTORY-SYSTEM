/** Who scanned a bale first and when, for the message of a repeated scan. */
import { errorFacts, type ErrorFact } from "@shared/errorFacts";

export interface EarlierScan {
  reference_number: string;
  article_code: string | null;
  scanned_at: string | null;
  scanned_by: string | null;
}

/** Columns to select from a scan table aliased `s`, joined to `users u`. */
export const EARLIER_SCAN_COLUMNS = `s.reference_number, s.article_code,
  to_char(s.scanned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI "UTC"') AS scanned_at, u.username AS scanned_by`;

/** `This bale has already been scanned: B-1001, by omar at 2026-12-25 09:14 UTC.` */
export function repeatedScan(
  reference: string,
  earlier: EarlierScan | undefined,
  day?: string | null
): { message: string; facts: ErrorFact[] } {
  const by = earlier?.scanned_by ? ` by ${earlier.scanned_by}` : "";
  const at = earlier?.scanned_at ? ` at ${earlier.scanned_at}` : "";
  const scan = by || at ? `,${by}${at}` : "";
  return {
    message: `This bale has already been scanned${day ? ` for ${day}` : ""}: ${reference}${scan}.`,
    facts: errorFacts({
      bale: reference,
      article: earlier?.article_code,
      date: day,
      scannedBy: earlier?.scanned_by,
      scannedAt: earlier?.scanned_at,
    }),
  };
}
