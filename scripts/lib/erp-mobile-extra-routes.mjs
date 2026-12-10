/**
 * Route sets for the ERP mobile certification harness beyond the static ERP route list
 * (scripts/verify-erp-mobile-program.mjs): record detail pages resolved from the fixture
 * company, the Properties shell and the POS shell.
 */

/** Properties shell destinations (client/src/app/PropertiesRoutes.tsx), static routes only. */
export const PROPERTIES_ROUTES = [
  "/properties/dashboard",
  "/properties/tracking",
  "/properties/stock",
  "/properties/containers",
  "/properties/container-trading",
  "/properties/linked-trades",
  "/properties/intercompany-lifecycle",
  "/properties/intercompany-payments",
  "/properties/suppliers",
  "/properties/supplier-profit-check",
  "/properties/po-import",
  "/properties/import-stock-items",
  "/properties/accounts",
  "/properties/account-groups",
  "/properties/agents",
  "/properties/daybook",
  "/properties/vouchers",
  "/properties/create",
  "/properties/transfer",
  "/properties/rentals",
  "/properties/master-data",
  "/properties/analytics",
  "/properties/net-position-details",
  "/properties/accounting/dashboard",
  "/properties/accounting/toolbox",
  "/properties/accounting/open-items",
  "/properties/accounting/cash-bank",
  "/properties/accounting/monetary-fx",
  "/properties/accounting/rentals",
  "/properties/accounting/consolidation",
  "/properties/accounting/history",
  "/properties/accounting/statements",
  "/properties/accounting/fiscal-review",
  "/properties/accounting/rollout",
  "/properties/balance-repair",
  "/properties/inventory-repair",
  "/properties/import-cycle-diagnostics",
  "/properties/orphaned-records",
  "/properties/deleted-items",
  "/properties/chatbot-settings",
  "/properties/company-data-reset",
  "/properties/help-training",
  "/properties/settings",
  "/properties/my-settings",
  // Tabs the static sweep never opened (mobile audit round 2, M11).
  "/properties/rentals?tab=shops",
  "/properties/rentals?tab=warehouses",
  "/properties/rentals?tab=payments",
  "/properties/stock?tab=items",
  "/properties/stock?tab=query",
];

/** POS shell destinations (client/src/routes/PosRoutes.tsx). */
export const POS_SHELL_ROUTES = [
  "/pos",
  "/pos-dashboard",
  "/pos-daybook",
  "/pos-containers",
  "/pos-customers",
  "/pos-price-list",
  "/pos-transfer-orders",
  "/pos-import",
  "/pos-settings",
  "/pos-chat",
];

/** Retail destinations inside the ERP shell (client/src/routes), swept with a retail company. */
export const RETAIL_ROUTES = [
  "/retail/dashboard",
  "/retail/selling",
  "/retail/history",
  "/retail/inventory",
  "/retail/stock",
  "/retail/stock-count",
  "/retail/quick-add",
  "/retail/reports",
  "/retail/pos",
];

function firstId(payload) {
  const list = Array.isArray(payload)
    ? payload
    : (payload?.data ?? payload?.items ?? payload?.rows ?? payload?.vouchers ?? payload?.results ?? []);
  const record = Array.isArray(list) ? list.find((item) => item && Number.isFinite(Number(item.id))) : undefined;
  return record ? Number(record.id) : null;
}

/**
 * Detail routes built from records in the selected fixture company. A list that is empty or
 * unavailable is skipped (and reported), never guessed, so a missing record cannot turn into a
 * not-found page counted as a pass.
 */
export async function resolveErpDetailRoutes(page) {
  const lists = await page.evaluate(async () => {
    const endpoints = {
      account: "/api/ledger-accounts",
      stockItem: "/api/stock-items",
      container: "/api/containers",
      supplier: "/api/suppliers",
      stockGroup: "/api/stock-groups",
      voucher: "/api/vouchers?limit=5",
    };
    const out = {};
    for (const [key, url] of Object.entries(endpoints)) {
      try {
        const response = await fetch(url, { credentials: "include", cache: "no-store" });
        out[key] = response.ok ? await response.json() : null;
      } catch {
        out[key] = null;
      }
    }
    return out;
  });

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const ids = Object.fromEntries(Object.entries(lists).map(([key, payload]) => [key, firstId(payload)]));
  const routes = [];
  const skipped = [];
  const add = (key, build) => (ids[key] ? routes.push(...build(ids[key])) : skipped.push(key));

  add("account", (id) => [`/ledger-monthly/${id}`, `/ledger-vouchers/${id}/${year}/${month}`]);
  add("stockItem", (id) => [`/stock-items/${id}/history`, `/stock-items/${id}/history/${year}/${month}`, `/stock-query/${id}`]);
  add("container", (id) => [`/containers/${id}`]);
  add("supplier", (id) => [`/suppliers/${id}/edit`]);
  add("stockGroup", (id) => [`/opening-stock/${id}`, `/closing-stock/${id}`]);
  add("voucher", (id) => [`/voucher-detail/${id}`]);
  return { routes, skipped };
}
