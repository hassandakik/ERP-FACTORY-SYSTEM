/** Each Parties tab is its own download; lazyPages starts the open one together with the hub. */
export const partiesHubTabImports = {
  suppliers: () => import("@/pages/suppliers/Suppliers"),
  customers: () => import("@/pages/parties-hub/Customers"),
  "profit-check": () => import("@/pages/supplierprofitcheck/SupplierProfitCheck"),
};
