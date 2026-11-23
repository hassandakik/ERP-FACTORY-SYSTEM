/** Open the same authenticated server-rendered receipt used by POS sale printing. */
export function openPosReceiptPdf(voucherId: number): boolean {
  if (!Number.isSafeInteger(voucherId) || voucherId <= 0) return false;
  const pdfUrl = `/api/pos/invoice/${encodeURIComponent(String(voucherId))}/pdf`;
  return window.open(pdfUrl, "_blank", "noopener,noreferrer") !== null;
}
