/**
 * Links from a Purchase voucher to its PO, container and proforma comparison.
 *
 * The Properties shell only serves its own `/properties/*` routes (anything else
 * redirects to the Properties daybook), so links opened from the Properties
 * daybook must stay under that prefix.
 */
import type { PurchaseOrderDialogData } from "./types";

export function workspaceRoutePrefix(pathname: string): "" | "/properties" {
  return pathname === "/properties" || pathname.startsWith("/properties/") ? "/properties" : "";
}

export function purchaseOrderLinks(po: PurchaseOrderDialogData, pathname: string) {
  const prefix = workspaceRoutePrefix(pathname);
  const compare = new URLSearchParams({ autoCompare: "true" });
  if (po.supplierId) compare.set("supplierId", String(po.supplierId));
  // Each destination has its own proforma: compare against the one for this PO's destination.
  if (po.destinationCompanyId) compare.set("destinationCompanyId", String(po.destinationCompanyId));
  return {
    open: `${prefix}/containers/${po.containerId}`,
    compare: `${prefix}/containers/${po.containerId}/verification?${compare.toString()}`,
    edit: `${prefix}/purchase-orders/${po.id}/edit`,
  };
}
