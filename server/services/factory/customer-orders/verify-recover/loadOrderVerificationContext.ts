import {
  splitEvenly,
  type RawOrderLineRow,
  type RawOrderRow,
} from "../../../../routes/factory/customer-orders/verify-recover/verification-summary-types";

export function verificationOrder(orderRow: RawOrderRow) {
  return {
    id: orderRow.id,
    companyId: orderRow.company_id,
    customerId: orderRow.customer_id,
    invoiceNumber: orderRow.invoice_number ?? null,
    orderDate: orderRow.order_date,
    proformaIdUsed: orderRow.proforma_id_used ?? null,
    ...orderTotals(orderRow),
    ...shippingAndVerification(orderRow),
    deletedAt: orderRow.deleted_at ?? null,
    createdAt: orderRow.created_at,
    updatedAt: orderRow.updated_at ?? orderRow.created_at,
  };
}
function orderTotals(orderRow: RawOrderRow) {
  return {
    status: orderRow.status ?? "DRAFT",
    subtotalBales: orderRow.subtotal_bales ?? "0",
    freightAmount: orderRow.freight_amount ?? "0",
    otherChargesTotal: orderRow.other_charges_total ?? "0",
    grandTotal: orderRow.grand_total ?? "0",
    totalQtyBales: orderRow.total_qty_bales ?? 0,
  };
}
function shippingAndVerification(orderRow: RawOrderRow) {
  return {
    containerNumber: orderRow.container_number ?? null,
    shippingCompany: orderRow.shipping_company ?? null,
    containerNotes: orderRow.container_notes ?? null,
    destination: orderRow.destination ?? null,
    verifiedByUserId: orderRow.verified_by_user_id ?? null,
    verifiedAt: orderRow.verified_at ?? null,
    loadingStartedAt: orderRow.loading_started_at ?? null,
    loadingFinalizedAt: orderRow.loading_finalized_at ?? null,
    locationId: orderRow.location_id ?? null,
  };
}
export function expandOrderLines(linesRows: RawOrderLineRow[], orderId: number) {
  const syntheticBalesFromLines = [];
  for (const row of linesRows) {
    const qty = Number(row.qty ?? 0);
    if (qty <= 0) continue;
    const articleCode = orderArticleCode(row);
    // Equal shares whose sum is the line total exactly: the last bale takes the remainder.
    const weightShares = splitEvenly(row.total_weight ?? row.totalWeight, qty);
    const priceShares = splitEvenly(row.total_price ?? row.totalPrice, qty);
    for (let i = 0; i < qty; i++) {
      syntheticBalesFromLines.push({
        id: 0,
        order_id: orderId,
        bale_id: 0,
        weight: weightShares[i],
        article_code: articleCode,
        bale_name: String(row.bale_name ?? row.baleName ?? articleCode),
        price_used: priceShares[i],
        bale_reference: "",
      });
    }
  }

  return syntheticBalesFromLines;
}
function orderArticleCode(row: RawOrderLineRow) {
  return String(row.article_code ?? row.articleCode ?? "UNKNOWN");
}
