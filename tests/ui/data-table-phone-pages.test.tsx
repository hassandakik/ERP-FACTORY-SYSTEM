/**
 * Pages moved onto the shared DataTable show each row as a card on a phone:
 * the primary field as the title, the other columns as labelled values, and
 * row actions or links still reachable. On a desktop the same rows stay a table.
 */
import { defined } from "@shared/defined";
import React from "react";
import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import FactoryContainerTracking from "@/pages/factory/production-intel-hub/FactoryContainerTracking";
import { renderPage } from "./pageHarness";
import { emulateViewport } from "./viewport";
import { openDashboard } from "./retail/retail-dashboard-page";

const TRACKING = "/api/factory/invoice-container-tracking";
const TRACKING_ROWS = [
  {
    id: 1,
    invoiceNumber: "INV-201",
    containerNumber: "MSKU-201",
    status: "FINALIZED",
    grandTotal: "15250.5",
    orderDate: "2026-11-01",
    customerName: "Kasama Traders",
    eta: "2026-12-15T00:00:00.000Z",
    trackingLink: "track.example.com/MSKU-201",
    containerStatus: null,
  },
];

function fieldPairs(card: HTMLElement) {
  return Array.from(card.querySelectorAll("dt")).map((term) => [
    term.textContent,
    term.nextElementSibling?.textContent,
  ]);
}

/** The card list inside the Card whose heading is `title`. */
function cardListUnder(title: string) {
  let node: HTMLElement = screen.getByText(title);
  while (!node.querySelector('[data-data-table="cards"]')) node = defined(node.parentElement, "node.parentElement");
  return node.querySelector('[data-data-table="cards"]') as HTMLElement;
}

describe("DataTable pages on a phone", () => {
  it("shows the Retail dashboard rankings as cards with labelled figures", async () => {
    emulateViewport(390);
    openDashboard();
    await screen.findAllByText("Linen Shirt", { selector: "[data-card-title] *" });
    const list = cardListUnder("Best-selling products");
    expect(within(defined(list.parentElement, "list.parentElement")).queryByRole("table")).toBeNull();
    const cards = within(list).getAllByRole("listitem");
    expect(cards.map((card) => card.querySelector("[data-card-title]")?.textContent)).toEqual([
      "Linen Shirt",
      "Denim Skirt",
    ]);
    expect(fieldPairs(cards[0])).toEqual([
      ["Qty", "12"],
      ["Revenue", "420.00"],
      ["Profit", "180.50"],
    ]);
    // An empty ranking shows its message instead of an empty list.
    expect(cardListUnder("Sales by location")).toHaveTextContent("No activity in this period.");
  });

  it("keeps the Retail dashboard rankings as a table on a desktop", async () => {
    emulateViewport(1280, 900);
    openDashboard();
    await screen.findByText("Linen Shirt", { selector: "td" });
    expect(document.querySelector('[data-data-table="cards"]')).toBeNull();
  });

  it("shows container tracking rows as cards that keep their test ids and links", async () => {
    emulateViewport(390);
    renderPage(<FactoryContainerTracking />, {
      appMode: "factory",
      api: (api) => api.get(TRACKING, TRACKING_ROWS),
    });
    const card = await screen.findByTestId("row-container-tracking-1");
    expect(card.tagName).toBe("LI");
    expect(card.querySelector("[data-card-title]")).toHaveTextContent("MSKU-201");
    const labels = fieldPairs(card).map(([label]) => label);
    expect(labels).toEqual(["Customer", "Invoice", "Cost (USD)", "ETA", "Invoice Status", "Manual Tracking Link"]);
    expect(screen.getByTestId("text-customer-1")).toHaveTextContent("Kasama Traders");
    expect(within(card).getByRole("link", { name: "track.example.com/MSKU-201" })).toHaveAttribute(
      "href",
      "https://track.example.com/MSKU-201"
    );
  });
});
