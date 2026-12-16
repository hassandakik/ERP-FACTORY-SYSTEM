// Extracted from ./queryClient.ts
import { queryClient } from "./queryClientGetQueryFn";
import { API } from "@/lib/api/endpoints";

/**
 * Returns a TanStack Query predicate that matches any query whose first key
 * starts with the given prefix string.  Use this when the query key is a
 * URL-with-params (e.g. "/api/factory/customer-orders?status=LOADING") because
 * a bare prefix key like ["/api/factory/customer-orders"] does NOT match such
 * keys in TanStack Query v5.
 *
 * Usage:
 *   queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/customer-orders") });
 */
export function keyStartsWith(prefix: string) {
  return (query: { queryKey: readonly unknown[] }) =>
    typeof query.queryKey[0] === "string" && (query.queryKey[0] as string).startsWith(prefix);
}

/**
 * Invalidate the container offload and inventory views. Editing a container's
 * duty / transport / office charge voucher re-prices the offloaded bales on the
 * server, so the offload detail and inventory cost per bale must refetch.
 */
export function invalidateContainerLandedCostQueries() {
  void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/offloads") });
  void queryClient.invalidateQueries({ predicate: keyStartsWith(API.containers.list.path) });
  void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/inventory") });
  void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/location-inventory") });
}

export function invalidateCustomerBalances(customerId?: number | string) {
  // Customers list (factory + ERP)
  void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customers.path) });
  void queryClient.invalidateQueries({ predicate: keyStartsWith(API.customers.list.path) });
  // Accounts list / ledger balance / pre-period
  void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/accounts") });
  // Voucher list (caller may also invalidate detail key directly)
  void queryClient.invalidateQueries({ predicate: keyStartsWith(API.vouchers.root.path) });
  if (customerId !== undefined && customerId !== null) {
    void queryClient.invalidateQueries({
      queryKey: [API.factory.customers.path, customerId, "statement"],
    });
  }
}
