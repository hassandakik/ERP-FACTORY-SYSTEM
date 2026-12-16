/**
 * The audit detail dialog renders structured item arrays (items, lines,
 * lineItems, affectedItems) as an item table, never as raw scalar rows, and
 * shows before/after tables when both item snapshots exist and differ.
 */
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AuditLogDialog } from "@/pages/settings/AuditLogDialog";

afterEach(() => cleanup());

const base = {
  id: 1,
  username: "Operator",
  createdAt: "2026-06-01T10:00:00Z",
  companyName: "Acme",
  recordId: 9,
  recordIdentifier: "Revision #9",
};

const tableAfter = (label: string) => within(screen.getByText(label).parentElement as HTMLElement);

describe("audit log dialog item tables", () => {
  it.each(["items", "lines", "lineItems", "affectedItems"])("renders %s as an item table", (key) => {
    render(
      <AuditLogDialog
        log={{
          ...base,
          action: "approve",
          tableName: "stock_transfer_revisions",
          changes: {
            status: { old: "pending", new: "approved" },
            [key]: {
              new: [
                { stockItemName: "Widget", sourceLocationName: "Yard", originalQuantity: 5, newQuantity: 3, delta: -2 },
              ],
            },
          },
        }}
        onClose={() => undefined}
      />
    );
    const table = tableAfter("Items");
    expect(table.getByText("Widget")).toBeTruthy();
    expect(table.getByText("Yard")).toBeTruthy();
    expect(table.getByText("Before")).toBeTruthy();
    expect(table.getByText("After")).toBeTruthy();
    expect(screen.getByText("Stock Transfer Revisions")).toBeTruthy();
    expect(screen.queryByText("No additional details were captured for this activity.")).toBeNull();
  });

  it("shows separate before and after tables when the item snapshots differ", () => {
    render(
      <AuditLogDialog
        log={{
          ...base,
          action: "update",
          tableName: "pos_sales",
          changes: {
            items: {
              old: [{ stockItemName: "Old Bolt", quantity: 1, totalAmount: 10 }],
              new: [{ stockItemName: "New Bolt", quantity: 2, totalAmount: 20 }],
            },
          },
        }}
        onClose={() => undefined}
      />
    );
    expect(tableAfter("Before items").getByText("Old Bolt")).toBeTruthy();
    expect(tableAfter("After items").getByText("New Bolt")).toBeTruthy();
    expect(tableAfter("After items").getByText("Total")).toBeTruthy();
    expect(screen.getByText("What changed")).toBeTruthy();
  });
});
