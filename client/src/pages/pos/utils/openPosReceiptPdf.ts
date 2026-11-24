/** Open the same authenticated server-rendered receipt used by POS sale printing. */
export function openPosReceiptPdf(voucherId: number): boolean {
  if (!Number.isSafeInteger(voucherId) || voucherId <= 0) return false;
  const pdfUrl = `/api/pos/invoice/${encodeURIComponent(String(voucherId))}/pdf`;
  // A successful open with the noopener feature also returns null. Open a
  // blank tab synchronously so a blocked popup can be reported accurately.
  const receipt = window.open("", "_blank");
  if (!receipt) return false;
  receipt.opener = null;
  receipt.location.replace(pdfUrl);
  return true;
}
