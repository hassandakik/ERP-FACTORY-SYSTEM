import { canViewBookingInfo } from "../bookingInfo";

import type { Request } from "express";
type OrderRow = Record<string, unknown>;
export function orderDetailFields(r: OrderRow, session: Request["session"]) {
  return {
    id: r.id,
    companyId: r.company_id,
    customerId: r.customer_id,
    invoiceNumber: r.invoice_number ?? null,
    orderDate: r.order_date,
    proformaIdUsed: r.proforma_id_used ?? null,
    status: String(r.status ?? "DRAFT"),

    ...orderTotals(r),
    ...shippingFields(r, session),
    ...loadingFields(r),
    createdAt: r.created_at as Date | string,
    updatedAt: r.updated_at ?? r.created_at,
    customerName: r.customer_name ?? null,
    customerCode: r.customer_code ?? null,
    dispatchBatchId: r.dispatch_batch_id ?? null,
  };
}
function orderTotals(r: OrderRow) {
  return {
    subtotalBales: r.subtotal_bales ?? "0",
    freightAmount: r.freight_amount ?? "0",
    otherChargesTotal: r.other_charges_total ?? "0",
    grandTotal: r.grand_total ?? "0",
    totalQtyBales: r.total_qty_bales ?? 0,
  };
}
function shippingFields(r: OrderRow, session: Request["session"]) {
  return {
    containerNumber: r.container_number ?? null,
    shippingCompany: r.shipping_company ?? null,
    containerNotes: r.container_notes ?? null,
    bookingInfo: canViewBookingInfo(session) ? (r.booking_info ?? null) : null,
    agentName: canViewBookingInfo(session) ? (r.agent_name ?? null) : null,
    destination: r.destination ?? null,
  };
}
function loadingFields(r: OrderRow) {
  return {
    verifiedByUserId: r.verified_by_user_id ?? null,
    verifiedAt: r.verified_at ?? null,
    loadingStartedAt: r.loading_started_at ?? null,
    loadingFinalizedAt: r.loading_finalized_at ?? null,
    locationId: r.location_id ?? null,
  };
}
