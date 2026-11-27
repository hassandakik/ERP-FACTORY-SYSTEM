/**
 * Scanner and copied Arabic/RTL text can contain invisible Unicode directional
 * and zero-width formatting marks. They are not part of the printed barcode.
 * Keep this in sync with the canonical Ground Scan database index.
 */
export function normalizeGroundScanReference(reference: string): string {
  return reference
    .replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "")
    .trim()
    .toUpperCase();
}
