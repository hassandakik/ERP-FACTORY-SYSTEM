/**
 * Bale stock entry away from the keyboard: products read by the phone camera
 * follow the same two-item limit as typed ones, and the day's production
 * figures say when they could not be loaded instead of showing zero bales.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond } from "../../pageHarness";
import { DailyStockSummary } from "@/pages/factory/bale-stock-entry/DailyStockSummary";
import { fakeCamera } from "../camera";
import { cartRows, openStockEntry, STOCK_ENTRY, today } from "./stockEntryFixtures";

const SUMMARY = "/api/factory/bales/daily-summary";
const LATER = { timeout: 4000 };

describe("Phone camera", () => {
  it("adds what it reads, counts repeats, and stops at two different products", async () => {
    const codes = fakeCamera();
    const page = openStockEntry();
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/bale-products").length).toBeGreaterThan(0));
    await page.user.click(await screen.findByTestId("button-mobile-camera-scan"));
    codes.push("NOPE");
    expect(await screen.findByText('Unknown product: "NOPE"', {}, LATER)).toBeInTheDocument();
    codes.push("hmd-101");
    await waitFor(() => expect(cartRows()).toEqual(["row-cart-1"]), LATER);
    expect(screen.queryByText('Unknown product: "NOPE"')).toBeNull();
    // The product code works as well as the article code; no weight on file means 25 KG.
    codes.push("P2");
    await waitFor(() => expect(cartRows()).toEqual(["row-cart-1", "row-cart-2"]), LATER);
    expect(screen.getByTestId("input-weight-1")).toHaveValue("45");
    expect(screen.getByTestId("input-weight-2")).toHaveValue("25");
    codes.push("HMD-303");
    expect(await screen.findByText("2-item limit reached", {}, LATER)).toBeInTheDocument();
    codes.push("HMD-101");
    await waitFor(() => expect(screen.getByTestId("input-qty-1")).toHaveValue("2"), LATER);
    expect(cartRows()).toEqual(["row-cart-1", "row-cart-2"]);
    expect(page.sent("POST", STOCK_ENTRY)).toEqual([]);
  });
});

describe("Day's production", () => {
  it("splits garbage and wipers from produced bales", async () => {
    renderPage(<DailyStockSummary date="2026-11-10" />, {
      appMode: "factory",
      api: (api) =>
        api.get(SUMMARY, [
          { category: "", count: 3, totalKg: "135.500" },
          { category: "garbage", count: 1, totalKg: "20.000" },
          { category: "wipers", count: 2, totalKg: "50.250" },
        ]),
    });
    const region = within(await screen.findByRole("region", { name: "Factory production summary" }));
    await waitFor(() => expect(region.getByTestId("text-entry-today-qty")).toHaveTextContent("3"));
    const shown = ["today", "today-garbage", "today-wipers"].map(
      (id) => region.getByTestId(`text-entry-${id}-kg`).textContent
    );
    expect(shown).toEqual(["135.5 KG", "20 KG", "50.25 KG"]);
  });

  it.each([
    ["the server's reason", () => respond(400, { message: "No company selected" }), "No company selected"],
    ["a plain message for an empty reason", () => respond(500, { message: "" }), "Failed to load daily production"],
    [
      "a plain message for a broken reply",
      () => new Response("<html>", { status: 502 }),
      "Failed to load daily production",
    ],
  ])("shows %s instead of zero bales, and recovers on request", async (_case, reply, message) => {
    let fail = true;
    const page = renderPage(<DailyStockSummary date={today()} />, {
      appMode: "factory",
      api: (api) => api.get(SUMMARY, () => (fail ? reply() : [])),
    });
    expect(await screen.findByRole("alert", {}, { timeout: 8000 })).toHaveTextContent(message);
    expect(screen.queryByTestId("text-entry-today-qty")).toBeNull();
    fail = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    const region = await screen.findByRole("region", { name: "Today's factory production" });
    expect(within(region).getByTestId("text-entry-today-qty")).toHaveTextContent("0");
  });
});
