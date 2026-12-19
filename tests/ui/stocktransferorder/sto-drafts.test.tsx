import { defined } from "@shared/defined";
/**
 * Unsaved work: the order autosaves as a draft, a draft left from an earlier
 * visit can be restored or discarded, and the Smart Generate wrapper hands an
 * approved preview to the editor through that same draft.
 */
import { screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import SmartStockTransferOrderPage from "@/pages/stock-transfer-order/StockTransferOrder";
import { stockTransferDraftKey } from "@/pages/stocktransferorder/utils";
import { renderPage, type RenderedPage } from "../pageHarness";
import { LOCATIONS, SHIRTS, SHOP, STOCK_ITEMS, SUMMARY, WAREHOUSE, YARD, orderItem } from "./stoFixtures";
import {
  DRAFT_KEY,
  SOURCES_KEY,
  addFromMatrix,
  chooseDestination,
  expandGroup,
  openOrder,
  orderRows,
  waitForOrderRows,
} from "./stoPage";

const smart = vi.hoisted(() => ({
  payload: {
    destinationLocationId: 3,
    sourceLocationIds: [1, 2],
    orderItems: [] as unknown[],
  },
}));

// The generator dialog is its own screen with its own data; stand in for its "Import" button.
vi.mock("@/components/stock-transfer/SmartTransferGeneratorDialog", () => ({
  default: ({ open, onImport }: { open: boolean; onImport: (payload: typeof smart.payload) => void }) =>
    open ? (
      <button type="button" onClick={() => onImport(smart.payload)}>
        Import preview
      </button>
    ) : null,
}));

const scopedDraftKey = (page: RenderedPage) =>
  defined(stockTransferDraftKey(page.session.company.id), "company draft key");
const savedDraft = (page: RenderedPage) => JSON.parse(window.localStorage.getItem(scopedDraftKey(page)) ?? "null");

describe("Stock Transfer Order drafts", () => {
  it("autosaves the order while it is being built", async () => {
    const page = openOrder({ sources: [YARD.id] });
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, SHIRTS.id, YARD.id, "4");
    await chooseDestination(page, "Shop");
    expect(await screen.findByText("Draft saved")).toBeInTheDocument();
    expect(savedDraft(page)).toEqual({
      destinationLocationId: SHOP.id,
      orderItems: [orderItem({ quantity: 4, availableQty: 40, rate: 25 })],
      charges: [],
      selectedLocationIds: [YARD.id],
      transferDate: expect.any(String),
      isOptional: false,
      savedAt: expect.any(String),
    });
    expect(page.writes()).toEqual([]);
  });

  it("restores a draft left from an earlier visit", async () => {
    const page = openOrder({
      sources: [YARD.id],
      draft: {
        destinationLocationId: SHOP.id,
        orderItems: [orderItem({ quantity: 6 })],
        transferDate: "2026-11-02T09:00:00.000Z",
        isOptional: true,
      },
    });
    expect(await screen.findByText(/You have an unsaved draft/)).toBeInTheDocument();
    expect(orderRows()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Restore Draft" }));
    await waitForOrderRows(1);
    expect(orderRows()).toEqual(["ShirtsFrom: Yard | 6 bale"]);
    expect(screen.getByText("Sending to:").nextSibling).toHaveTextContent("Shop");
    expect(screen.getByRole("switch", { name: "Optional" })).toBeChecked();
    expect(screen.getByTestId("button-select-date")).toHaveTextContent("Nov 02, 2026");
    expect(screen.queryByTestId("banner-draft-restore")).toBeNull();
    expect(screen.getByText("Draft restored")).toBeInTheDocument();
  });

  it("discards a draft for good", async () => {
    const page = openOrder({ draft: { destinationLocationId: SHOP.id, orderItems: [orderItem()] } });
    await page.user.click(await screen.findByRole("button", { name: "Discard" }));
    expect(screen.queryByTestId("banner-draft-restore")).toBeNull();
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(orderRows()).toEqual([]);
  });

  it("ignores an empty draft", async () => {
    openOrder({ draft: { destinationLocationId: null, orderItems: [] } });
    expect(await screen.findByText("Inventory Matrix")).toBeInTheDocument();
    expect(screen.queryByTestId("banner-draft-restore")).toBeNull();
  });

  it("says when a corrupt draft cannot be restored", async () => {
    const page = openOrder({ draft: { destinationLocationId: SHOP.id, orderItems: [orderItem()] } });
    await screen.findByTestId("banner-draft-restore");
    window.localStorage.setItem(DRAFT_KEY, "{not json");
    await page.user.click(screen.getByRole("button", { name: "Restore Draft" }));
    expect(await screen.findByText("Could not restore draft")).toBeInTheDocument();
    expect(orderRows()).toEqual([]);
  });
});

describe("Smart Generate", () => {
  function openSmart(options: { autoRestore?: boolean; feedback?: "ok" | "fails" } = {}) {
    return renderPage(<SmartStockTransferOrderPage />, {
      route: "/stock-transfer-order",
      api: (api) => {
        window.localStorage.setItem(SOURCES_KEY, JSON.stringify([YARD.id]));
        if (options.autoRestore) {
          window.localStorage.setItem(
            DRAFT_KEY,
            JSON.stringify({ destinationLocationId: SHOP.id, orderItems: [orderItem({ quantity: 9 })] })
          );
          window.sessionStorage.setItem("stockTransferOrder_smart_auto_restore", "1");
        }
        api
          .get("/api/locations", LOCATIONS)
          .get("/api/stock-items/light", STOCK_ITEMS)
          .get("/api/location-summary", SUMMARY);
        api.post("/api/stock-transfers/smart-feedback/import", { sessionId: "fb-1" });
      },
    });
  }

  it("restores the imported preview automatically after the reload", async () => {
    openSmart({ autoRestore: true });
    await waitForOrderRows(1);
    expect(orderRows()).toEqual(["ShirtsFrom: Yard | 9 bale"]);
    expect(window.sessionStorage.getItem("stockTransferOrder_smart_auto_restore")).toBeNull();
  });

  it("stores the approved preview as the draft and records the import", async () => {
    smart.payload.orderItems = [orderItem({ sourceLocationId: WAREHOUSE.id, sourceLocationName: "Warehouse" })];
    const page = openSmart();
    await page.user.click(await screen.findByRole("button", { name: "Smart Generate" }));
    await page.user.click(await screen.findByRole("button", { name: "Import preview" }));

    await waitFor(() => expect(window.sessionStorage.getItem("stockTransferOrder_smart_auto_restore")).toBe("1"));
    expect(page.sent("POST", "/api/stock-transfers/smart-feedback/import")).toEqual([
      { destinationLocationId: SHOP.id, sourceLocationIds: [YARD.id, WAREHOUSE.id], items: smart.payload.orderItems },
    ]);
    expect(JSON.parse(window.localStorage.getItem(SOURCES_KEY) ?? "[]")).toEqual([YARD.id, WAREHOUSE.id]);
    expect(savedDraft(page)).toEqual({
      destinationLocationId: SHOP.id,
      orderItems: smart.payload.orderItems,
      transferDate: expect.any(String),
      isOptional: true,
      savedAt: expect.any(String),
      generatedBy: "smart-multi-source-transfer",
      smartFeedbackSessionId: "fb-1",
    });
  });

  it("asks before replacing an unsaved order and keeps it when declined", async () => {
    const page = openSmart();
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, SHIRTS.id, YARD.id, "2");
    await screen.findByText("Draft saved");
    const before = window.localStorage.getItem(scopedDraftKey(page));
    expect(before).not.toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Smart Generate" }));
    await page.user.click(await screen.findByRole("button", { name: "Import preview" }));
    // No confirmation host is mounted here, which answers "no".
    await waitFor(() => expect(window.localStorage.getItem(scopedDraftKey(page))).toBe(before));
    expect(page.sent("POST", "/api/stock-transfers/smart-feedback/import")).toEqual([]);
  });

  it("is not offered while editing a saved transfer", async () => {
    window.history.replaceState(null, "", "/stock-transfer-order?edit=501");
    openSmart();
    expect(await screen.findByText("Inventory Matrix")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Smart Generate" })).toBeNull();
  });
});
