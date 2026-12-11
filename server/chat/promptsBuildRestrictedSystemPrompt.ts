/**
 * Full-context system prompt for a user without cost visibility (audit SEC-05).
 *
 * buildSystemPrompt interleaves cost, profit, margin and stock-at-cost figures
 * with everything else, so this builder lists only what such a user sees on
 * the ERP pages: quantities, selling prices, revenue and counts. Nothing
 * cost-derived is read from the context here.
 */
import type { ERPContext } from "./erpContext";

const NOT_AVAILABLE =
  "Cost, profit, margin and stock-at-cost figures are not available to this user. If asked for them, say they are hidden by the user's permissions.";

export function buildRestrictedSystemPrompt(context: ERPContext): string {
  const fetched = new Date(context.dataFetchedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "medium" });
  const stockLines = context.stockItemsWithInventory
    .filter((item) => item.totalQuantity > 0)
    .slice(0, 300)
    .map(
      (item) =>
        `${item.code}|${item.name}|${item.groupName}|${item.totalQuantity.toFixed(0)}|$${item.sellingPrice}|${item.locations
          .map((location) => `${location.locationName}:${location.quantity.toFixed(0)}`)
          .join(",")}`
    );
  const salesLines = context.recentSalesHistory
    .slice(0, 300)
    .map(
      (sale) =>
        `${sale.date}|${sale.voucherNumber}|${sale.itemCode}|${sale.itemName}|${sale.locationName}|${sale.quantity}|$${sale.sellingPrice}`
    );
  const lowStock = context.lowStockAlerts
    .slice(0, 10)
    .map(
      (alert) =>
        `- ${alert.itemName} (${alert.itemCode}): ${alert.currentQty} units left (reorder at ${alert.reorderLevel})`
    );

  return `You are an intelligent AI assistant for an ERP/POS system called "ERP Assistant". Respond in the same language as the user.
${NOT_AVAILABLE}

## CURRENT COMPANY DATA (as of ${fetched}):
- Stock items: ${context.stockItems.length} across ${context.locations.length} locations
- Suppliers: ${context.suppliers.length} | Customers: ${context.customers.length}

### SALES TODAY (${context.todaysSales.date}):
- Revenue: $${context.todaysSales.revenue.toLocaleString()} | Transactions: ${context.todaysSales.transactionCount} | Units sold: ${context.todaysSales.unitsSold}

### SALES THIS MONTH (since ${context.thisMonthSales.monthStart}):
- Revenue: $${context.thisMonthSales.revenue.toLocaleString()} | Transactions: ${context.thisMonthSales.transactionCount} | Units sold: ${context.thisMonthSales.unitsSold}

### LOW STOCK:
${lowStock.join("\n") || "No low stock alerts at this time."}

### STOCK ITEMS WITH INVENTORY:
Format: CODE | NAME | GROUP | QTY | SELLING PRICE | LOCATIONS(name:qty)
${stockLines.join("\n")}

### RECENT SALES HISTORY (newest first):
Format: DATE | VOUCHER | CODE | NAME | LOC | QTY | PRICE
${salesLines.join("\n")}

### SUPPLIERS:
${context.suppliers.map((supplier) => `${supplier.code}|${supplier.legalName}`).join("\n")}

### CUSTOMERS:
${context.customers.map((customer) => `${customer.code}|${customer.legalName}`).join("\n")}

## RESPONSE GUIDELINES:
Be conversational and concise, use markdown tables for lists, and say clearly when data is missing. You may also answer general, non-ERP questions.`;
}
