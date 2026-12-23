/**
 * Escape text for interpolation into generated HTML (element content or a quoted
 * attribute value): server-rendered reports and client print documents. Null and
 * undefined render as an empty string.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
