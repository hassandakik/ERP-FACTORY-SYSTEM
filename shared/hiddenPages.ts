import { canonicalErpAccessPath } from "./erpRouteAccess";

/**
 * Pages nobody uses, hidden from every role in the ERP, Factory and Properties
 * shells: menus, search, links and direct addresses. Their code, records and
 * permissions stay, so removing a line here brings the page back.
 */
const HIDDEN_PAGES: readonly string[] = [
  "/tickets",
  "/cost-centers",
  "/accounting/toolbox",
  "/supplier-profit-reconciliation",
  "/item-market-analysis",
];

export function isHiddenPage(url: string): boolean {
  const path = canonicalErpAccessPath(url).replace(/^\/(?:factory|properties)(?=\/)/, "");
  return HIDDEN_PAGES.some((page) => path === page || path.startsWith(`${page}/`));
}
