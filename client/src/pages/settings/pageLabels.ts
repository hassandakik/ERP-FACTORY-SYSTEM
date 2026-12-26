import { settingsUsersText } from "@/i18n/catalog/settings-users";
/** A human-readable name for an application route, for Remote Support presence and activity. */
export function getPageLabel(route: string): string {
  if (!route || route === "/") return "Dashboard";
  const routeLabels: Record<string, string> = {
    "/": settingsUsersText("settings-users.dashboard"),
    "/dashboard": settingsUsersText("settings-users.dashboard"),
    "/locations": settingsUsersText("settings-users.locations2"),
    "/locations/inventory": settingsUsersText("settings-users.locationInventory"),
    "/stock-items": settingsUsersText("settings-users.stockItems"),
    "/stock-groups": settingsUsersText("settings-users.stockGroups"),
    "/ledger-accounts": settingsUsersText("settings-users.ledgerAccounts"),
    "/vouchers": settingsUsersText("settings-users.vouchers"),
    "/vouchers/payment": settingsUsersText("settings-users.paymentVouchers"),
    "/vouchers/receipt": settingsUsersText("settings-users.receiptVouchers"),
    "/vouchers/journal": settingsUsersText("settings-users.journalVouchers"),
    "/vouchers/sales": settingsUsersText("settings-users.salesVouchers"),
    "/purchase-orders": settingsUsersText("settings-users.purchaseOrders"),
    "/containers": settingsUsersText("settings-users.containers"),
    "/containers/otw": settingsUsersText("settings-users.containersOtw2"),
    "/employees": settingsUsersText("settings-users.employees"),
    "/customers": settingsUsersText("settings-users.customers"),
    "/suppliers": settingsUsersText("settings-users.suppliers"),
    "/bank-accounts": settingsUsersText("settings-users.bankAccounts"),
    "/reports": settingsUsersText("settings-users.reports"),
    "/reports/profit-loss": settingsUsersText("settings-users.profitLoss"),
    "/reports/balance-sheet": settingsUsersText("settings-users.balanceSheet"),
    "/settings": settingsUsersText("settings-users.settings"),
    "/pos": settingsUsersText("settings-users.pointOfSale"),
    "/pos/sales": settingsUsersText("settings-users.posSales"),
    "/pos-transfer-orders": settingsUsersText("settings-users.posTransferOrders"),
    "/chatbot": settingsUsersText("settings-users.aiChatbot"),
    "/deleted-items": settingsUsersText("settings-users.deletedItems"),
  };
  if (routeLabels[route]) return routeLabels[route];
  return route
    .replace(/^\//, "")
    .replace(/-/g, " ")
    .replace(/\//g, " > ")
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
