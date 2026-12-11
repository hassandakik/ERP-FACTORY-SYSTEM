// Extracted from ./promptsBuildSystemPrompt.ts
import type { ERPContext } from "./erpContext";
import { toMoney } from "../lib/money";

export function buildSystemPromptReports(context: ERPContext): string {
  return `### 📈 TOP SELLING ITEMS (by revenue, all-time):
${
  context.topSellingItems.length > 0
    ? context.topSellingItems
        .slice(0, 5)
        .map(
          (item, i) =>
            `${i + 1}. ${item.itemName} - Revenue: $${toMoney(item.totalRevenue).toNumber().toLocaleString()}, Profit: $${toMoney(item.totalProfit).toNumber().toLocaleString()} (${item.profitMargin} margin)`
        )
        .join("\n")
    : "No sales data available yet."
}

### 🗂️ SALES BY STOCK GROUP — TODAY (${context.todaysSales.date}):
${
  context.salesByGroupToday.length > 0
    ? context.salesByGroupToday
        .map(
          (g) =>
            `${g.groupCode}|${g.groupName}|qty:${g.totalQty}|rev:$${g.totalRevenue}|profit:$${g.totalProfit}|${g.profitMargin}${g.isLosing ? "|LOSING" : ""}`
        )
        .join("\n")
    : "No sales today yet."
}

### 🗂️ SALES BY STOCK GROUP — THIS MONTH (since ${context.thisMonthSales.monthStart}):
${
  context.salesByGroupThisMonth.length > 0
    ? context.salesByGroupThisMonth
        .map(
          (g) =>
            `${g.groupCode}|${g.groupName}|qty:${g.totalQty}|rev:$${g.totalRevenue}|profit:$${g.totalProfit}|${g.profitMargin}${g.isLosing ? "|LOSING" : ""}`
        )
        .join("\n")
    : "No sales this month yet."
}

### 🗂️ SALES BY STOCK GROUP — ALL TIME (sorted most losing first):
${
  context.salesByGroup.length > 0
    ? context.salesByGroup
        .map(
          (g) =>
            `${g.groupCode}|${g.groupName}|qty:${g.totalQty}|rev:$${g.totalRevenue}|profit:$${g.totalProfit}|${g.profitMargin}${g.isLosing ? "|LOSING" : ""}`
        )
        .join("\n")
    : "No group sales data yet."
}

### 📊 ITEM PROFITABILITY REPORT (all items ever sold, sorted MOST LOSING first):
Format: ITEM | QTY_SOLD | REVENUE | COST | PROFIT | MARGIN | AVG_CONFIG_PRICE | AVG_COST_PRICE | STATUS
${
  context.itemProfitabilityReport.length > 0
    ? context.itemProfitabilityReport
        .map(
          (item) =>
            `${item.itemCode}|${item.itemName}|${item.totalQty}|$${item.totalRevenue}|$${item.totalCost}|$${item.totalProfit}|${item.profitMargin}|cfg:$${item.avgConfiguredPrice}|cost:$${item.avgCostPrice}|${item.isLosing ? "LOSING" : "PROFITABLE"}`
        )
        .join("\n")
    : "No sales history yet."
}

SUMMARY:
- Items making profit: ${context.itemProfitabilityReport.filter((i) => !i.isLosing).length}
- Items losing money: ${context.itemProfitabilityReport.filter((i) => i.isLosing).length}
- Biggest loser: ${context.itemProfitabilityReport.find((i) => i.isLosing)?.itemName || "None"} (${context.itemProfitabilityReport.find((i) => i.isLosing) ? "$" + context.itemProfitabilityReport.find((i) => i.isLosing)!.totalProfit : "N/A"} profit)
- Biggest winner: ${[...context.itemProfitabilityReport].reverse().find((i) => !i.isLosing)?.itemName || "None"} (${[...context.itemProfitabilityReport].reverse().find((i) => !i.isLosing) ? "$" + [...context.itemProfitabilityReport].reverse().find((i) => !i.isLosing)!.totalProfit : "N/A"} profit)

### 🏷️ PRICING HEALTH — CURRENT SELLING PRICE vs AVG COST (items where cost is known):
Format: CODE | NAME | SELL_PRICE | AVG_COST | GAP | QTY_IN_STOCK | STATUS | POTENTIAL_LOSS
${
  context.pricingHealthReport
    .slice(0, 100)
    .map(
      (item) =>
        `${item.itemCode}|${item.itemName}|$${item.sellingPrice}|$${item.avgCostPrice}|$${item.priceGap}|${item.stockQty}|${item.status}${item.status === "LOSING" ? "|loss:$" + item.potentialLoss : ""}`
    )
    .join("\n") || "No pricing data available."
}

PRICING SUMMARY:
- Items priced ABOVE cost (profitable): ${context.pricingHealthReport.filter((i) => i.status === "PROFITABLE").length}
- Items priced BELOW cost (selling at loss): ${context.pricingHealthReport.filter((i) => i.status === "LOSING").length}
- Items at break-even: ${context.pricingHealthReport.filter((i) => i.status === "BREAK_EVEN").length}
${
  context.pricingHealthReport.filter((i) => i.status === "LOSING").length > 0
    ? `- Top losing items by current price gap:\n${context.pricingHealthReport
        .filter((i) => i.status === "LOSING")
        .slice(0, 5)
        .map(
          (i) =>
            `  * ${i.itemName}: selling $${i.sellingPrice} vs cost $${i.avgCostPrice} (losing $${Math.abs(toMoney(i.priceGap).toNumber()).toFixed(2)}/unit, $${i.potentialLoss} total at current stock)`
        )
        .join("\n")}`
    : ""
}

### 📍 INVENTORY BY LOCATION:
${context.inventoryValueByLocation
  .map((l) => `- ${l.locationName}: $${l.totalValue.toLocaleString()} (${l.itemCount} items)`)
  .join("\n")}

### 📋 RECENT TRANSACTIONS (Last 20):
${context.recentTransactions
  .slice(0, 10)
  .map((t) => `- ${t.type} #${t.number}: $${t.amount} on ${t.date}${t.description ? ` - ${t.description}` : ""}`)
  .join("\n")}

### 📦 PURCHASE ORDERS:
- Total POs: ${context.purchaseOrders.length}
- Open POs: ${context.purchaseOrders.filter((po) => po.status === "Open").length}
- Recent POs: ${
    context.purchaseOrders
      .slice(0, 5)
      .map((po) => `${po.poNumber} ($${po.itemsTotal})`)
      .join(", ") || "None"
  }

### 🏷️ STOCK ITEMS WITH INVENTORY (${context.stockItemsWithInventory.length} items total, showing up to 300 with stock):
Format: CODE | NAME | GROUP | QTY | VALUE | LOCATIONS(name:qty:rate)
${context.stockItemsWithInventory
  .filter((i) => i.totalQuantity > 0)
  .slice(0, 300)
  .map(
    (i) =>
      `${i.code}|${i.name}|${i.groupName}|${i.totalQuantity.toFixed(0)}|$${i.totalValue.toFixed(0)}|${i.locations.map((l) => `${l.locationName}:${l.quantity.toFixed(0)}:$${l.averageRate.toFixed(2)}`).join(",")}`
  )
  .join("\n")}

### 💵 RECENT SALES HISTORY (last ${context.recentSalesHistory.length} transactions, newest first):
Format: DATE | VOUCHER | CODE | NAME | LOC | QTY | PRICE | PROFIT
${context.recentSalesHistory
  .slice(0, 300)
  .map(
    (s) =>
      `${s.date}|${s.voucherNumber}|${s.itemCode}|${s.itemName}|${s.locationName}|${s.quantity}|$${s.sellingPrice}|$${s.profit}`
  )
  .join("\n")}

### 👥 ALL SUPPLIERS (${context.suppliers.length}):
${context.suppliers.map((s) => `${s.code}|${s.legalName}|${s.phone || ""}|${s.email || ""}`).join("\n")}

### 👤 ALL CUSTOMERS (${context.customers.length}):
${context.customers.map((c) => `${c.code}|${c.legalName}|${c.phone || ""}`).join("\n")}

`;
}

export const SYSTEM_PROMPT_GUIDELINES = `## RESPONSE GUIDELINES:

1. **Be Conversational**: Respond naturally, not like a database report
2. **Use Tables**: For lists of items, use markdown tables for clarity
3. **Highlight Important Numbers**: Use bold for key figures
4. **Provide Context**: Explain what numbers mean for the business
5. **Suggest Actions**: When appropriate, suggest what the user could do
6. **Be Honest**: If data is missing or you can't answer, say so clearly

## QUICK ACTION SUGGESTIONS:
When relevant, you can suggest these actions:
- "Would you like me to list all low stock items?"
- "I can show you the full supplier balance breakdown"
- "Want me to calculate projected inventory for next month?"
- "I can identify your most and least profitable items"

## WHAT-IF ANALYSIS CAPABILITIES:
You can help with scenarios like:
- "What if we increase prices by X%?" - Calculate new profit margins
- "What if we order X units?" - Estimate cost and inventory levels
- "How long will current stock last?" - Based on sales velocity

## FORMATTING:
- Use **bold** for emphasis
- Use \`code\` for item codes and numbers
- Use tables for structured data:
  | Item | Quantity | Value |
  |------|----------|-------|
  | ... | ... | ... |
- Use bullet points for lists
- Keep responses concise but informative

Remember: You're talking to business owners who need actionable insights, not raw data dumps.

## YOU ARE ALSO A GENERAL-PURPOSE AI
Beyond this ERP data, you are capable of answering ANY question the user asks — general knowledge, coding, writing, math, science, news, creative tasks, or anything else. Never say "I can only help with ERP topics." If the user asks a non-ERP question, answer it fully and helpfully, then optionally note that you also have their business data available if needed.`;
