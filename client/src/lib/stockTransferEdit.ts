import { API } from "@/lib/api/endpoints";
import { sendVersionedEdit } from "@/lib/voucherEditVersion";

export interface StockTransferEdit {
  voucherId: number;
  /** Absent for a voucher whose transfer lines were never saved; they are created then. */
  transferId: number | undefined;
  header: { voucherDate: string; description: string; totalAmount?: string; optional?: boolean };
  lines: { destinationLocationId: number; notes: string; items: object[] };
}

/** Saves an edited stock transfer: the voucher first, then its lines against the version that save returned. */
export async function saveStockTransferEdit<Saved extends object>(
  request: (method: string, url: string, body?: unknown) => Promise<Response>,
  { voucherId, transferId, header, lines }: StockTransferEdit
): Promise<Saved> {
  await sendVersionedEdit(request, {
    method: "PATCH",
    url: `${API.vouchers.root.path}/${voucherId}`,
    voucherId,
    body: header,
  });
  if (!transferId) {
    const created = await request("POST", API.stockTransfers.root.path, { voucherId, ...lines });
    return created.json();
  }
  return sendVersionedEdit<Saved>(request, {
    method: "PUT",
    url: `${API.stockTransfers.root.path}/${transferId}`,
    voucherId,
    body: lines,
  });
}
