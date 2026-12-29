import { sql } from "drizzle-orm";

// Retain normal PO scope and identity while projecting only committed audited amendments.
export const effectivePurchaseItemsTotal = sql<
  string | null
>`(SELECT p.items_total FROM ic_effective_purchase_orders p WHERE p.id=purchase_orders.id AND p.company_id=purchase_orders.company_id)`;
export const effectivePurchaseDocumentCharges = sql<
  string | null
>`(SELECT p.document_charges FROM ic_effective_purchase_orders p WHERE p.id=purchase_orders.id AND p.company_id=purchase_orders.company_id)`;
export const effectivePoLineQuantity = sql<string>`(SELECT p.quantity FROM ic_effective_po_line_items p WHERE p.id=po_line_items.id AND p.po_id=po_line_items.po_id)`;
export const effectivePoLineTotal = sql<string>`(SELECT p.line_total FROM ic_effective_po_line_items p WHERE p.id=po_line_items.id AND p.po_id=po_line_items.po_id)`;
export const effectivePoLineExists = sql`EXISTS(SELECT 1 FROM ic_effective_po_line_items p WHERE p.id=po_line_items.id AND p.po_id=po_line_items.po_id)`;

export const effectiveContainerItemsTotal = sql<
  string | null
>`(SELECT e.items_total FROM ic_effective_containers e WHERE e.id=containers.id AND e.company_id=containers.company_id)`;
export const effectiveContainerChargesTotal = sql<
  string | null
>`(SELECT e.charges_total FROM ic_effective_containers e WHERE e.id=containers.id AND e.company_id=containers.company_id)`;
export const effectiveContainerGrandTotal = sql<
  string | null
>`(SELECT e.grand_total FROM ic_effective_containers e WHERE e.id=containers.id AND e.company_id=containers.company_id)`;
