/**
 * What leaves for an external AI vendor (audit SEC-05): secrets never, contact
 * details masked, and for a user without cost visibility a full-context prompt
 * with no cost, profit or stock-at-cost figures.
 */
import { describe, expect, it } from "vitest";

import { buildVendorPayload, redactCostFields } from "../server/chat/chatRedaction";
import type { ERPContext } from "../server/chat/erpContext";
import { buildRestrictedSystemPrompt } from "../server/chat/promptsBuildRestrictedSystemPrompt";

describe("vendor payload", () => {
  const payload = buildVendorPayload({
    systemPrompt: [
      "SUPPLIERS:",
      "S1|Acme Ltd|+260 97 123 4567|sales@acme.example",
      "C1|Banda Stores|0971234567",
      'config {"password":"hunter2","api_key":"live-123456","note":"ok"}',
      "github token=ghp_abcdefghijklmnopqrstuvwxyz0123456789",
      "Authorization: Bearer abc.def.ghijklmnop",
      "Invoice INV-2026-0001 for MSKU1234567 total $1234567.89 on 2026-12-09",
    ].join("\n"),
    conversationHistory: [{ role: "assistant", content: "Call Mr Phiri on +243 81 000 0000 or phiri@mail.example" }],
    userMessage: "my password: Secret123! and the order for +260971234567",
  });

  it("strips secret-like values from every part", () => {
    const sent = JSON.stringify(payload);
    for (const secret of [
      "hunter2",
      "live-123456",
      "ghp_abcdefghijklmnopqrstuvwxyz0123456789",
      "abc.def.ghijklmnop",
      "Secret123!",
    ]) {
      expect(sent).not.toContain(secret);
    }
    expect(payload.systemPrompt).toContain('"note":"ok"');
  });

  it("masks e-mail addresses and phone numbers in ERP data and history, not amounts or references", () => {
    expect(payload.systemPrompt).toContain("S1|Acme Ltd|[phone]|[email]");
    expect(payload.systemPrompt).toContain("C1|Banda Stores|[phone]");
    expect(payload.conversationHistory[0].content).toBe("Call Mr Phiri on [phone] or [email]");
    expect(payload.systemPrompt).toContain("Invoice INV-2026-0001 for MSKU1234567 total $1234567.89 on 2026-12-09");
    expect(payload.userMessage).toContain("+260971234567");
  });
});

describe("cost redaction", () => {
  it("drops cost keys, cost columns and cost stats but keeps everything else", () => {
    const redacted = redactCostFields({
      items: [{ name: "A", sellingPrice: 5, avgCost: 3, totalCost: 9, profitMargin: "40%", costCenterId: 7 }],
      stats: [
        { label: "Revenue", value: "100" },
        { label: "Gross Profit", value: "40" },
      ],
      table: { headers: ["Item", "Qty", "Cost", "Sale", "Margin"], rows: [["A", 1, 3, 5, "40%"]] },
    });
    expect(redacted).toEqual({
      items: [{ name: "A", sellingPrice: 5, costCenterId: 7 }],
      stats: [{ label: "Revenue", value: "100" }],
      table: { headers: ["Item", "Qty", "Sale"], rows: [["A", 1, 5]] },
    });
  });

  it("builds the full-context prompt without cost-derived figures", () => {
    // Only the fields the restricted prompt reads, in a loose fixture shape.
    const fixture: Record<string, unknown> = {
      dataFetchedAt: "2026-12-09T08:00:00Z",
      stockItems: [{}],
      locations: [{}],
      suppliers: [{ code: "S1", legalName: "Acme Ltd" }],
      customers: [{ code: "C1", legalName: "Banda Stores" }],
      todaysSales: { date: "2026-12-09", revenue: 100, cost: 61.23, profit: 38.77, transactionCount: 2, unitsSold: 3 },
      thisMonthSales: {
        monthStart: "2026-12-01",
        revenue: 900,
        cost: 512.34,
        profit: 387.66,
        transactionCount: 9,
        unitsSold: 30,
      },
      lowStockAlerts: [],
      stockItemsWithInventory: [
        {
          code: "CD1",
          name: "Cream dress",
          groupName: "Dresses",
          sellingPrice: 25,
          totalQuantity: 4,
          totalValue: 3950.6,
          locations: [{ locationName: "Main", quantity: 4, averageRate: 987.65, totalValue: 3950.6 }],
        },
      ],
      recentSalesHistory: [
        {
          date: "2026-12-08",
          voucherNumber: "S-1",
          itemCode: "CD1",
          itemName: "Cream dress",
          locationName: "Main",
          quantity: 1,
          sellingPrice: 25,
          profit: 555.55,
        },
      ],
    };
    const prompt = buildRestrictedSystemPrompt(fixture as ERPContext);
    expect(prompt).toContain("CD1|Cream dress|Dresses|4|$25|Main:4");
    expect(prompt).toContain("2026-12-08|S-1|CD1|Cream dress|Main|1|$25");
    for (const figure of ["61.23", "38.77", "512.34", "387.66", "3950", "987.65", "555.55"]) {
      expect(prompt).not.toContain(figure);
    }
  });
});
