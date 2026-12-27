/**
 * Sheets & Sacks → movement log: day-by-day stock in / out with the period and
 * per-day totals, the direction and item filters sent to the server, and the
 * empty / error states.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { SHEETS_URL, openSheets } from "./sheetsFixtures";

const LOG_URL = SHEETS_URL + "/log";

const LOG = [
  {
    id: 1,
    itemId: 1,
    itemName: "Purple Sheet 50kg",
    itemType: "Sheet",
    action: "IN",
    pieces: 500,
    packs: 5,
    unitPrice: "0.25",
    totalValue: "125",
    notes: "Delivery",
    createdAt: "2026-12-03T09:15:00",
  },
  {
    id: 2,
    itemId: 2,
    itemName: "Grey Sack",
    itemType: "Sack",
    action: "OUT",
    pieces: 120,
    packs: null,
    unitPrice: "1.5",
    totalValue: "180",
    notes: null,
    createdAt: "2026-12-03T14:40:00",
  },
  {
    id: 3,
    itemId: 2,
    itemName: "Grey Sack",
    itemType: "Sack",
    action: "OUT",
    pieces: 600,
    packs: null,
    unitPrice: "1.5",
    totalValue: "900",
    notes: "Big order",
    createdAt: "2026-12-01T11:00:00",
  },
  {
    id: 4,
    itemId: 3,
    itemName: "Strapping Tape",
    itemType: "Other",
    action: "ADJUST",
    pieces: 7,
    packs: null,
    unitPrice: "2",
    totalValue: "14",
    notes: null,
    createdAt: "2026-12-01T12:00:00",
  },
];

function cardValue(label: string): string {
  return (
    defined(screen.getByText(label).closest("div.rounded-lg"), "...Text(label).closest('div.rounded-lg')")
      .textContent ?? ""
  );
}

describe("Sheets and sacks movement log", () => {
  it("groups movements by day with period and day totals", async () => {
    openSheets({ tab: "movements", api: (api) => api.get(LOG_URL, LOG) });
    expect(await screen.findByText("Transactions")).toBeInTheDocument();
    expect(cardValue("Total In")).toBe("Total In500 pcs$125.00");
    expect(cardValue("Total Out")).toBe("Total Out720 pcs$1,080.00");
    expect(cardValue("Net Change")).toBe("Net Change-220 pcs");
    expect(cardValue("Transactions")).toBe("Transactions4");

    const days = screen.getAllByRole("table");
    expect(days).toHaveLength(2);
    const latest = within(days[0]);
    expect(latest.getByText("Delivery").closest("tr")).toHaveTextContent(
      "Purple Sheet 50kgSheet↑ IN5500$0.25$125.00Delivery"
    );
    expect(latest.getByText("Day total").closest("tr")).toHaveTextContent("Day total+500−120Net +380 pcs");
    expect(days[0].closest("div.rounded-xl")).toHaveTextContent("Dec 3, 2026+500-120Net: +380 pcs");
    const earlier = within(days[1]);
    expect(earlier.getByText("Strapping Tape").closest("tr")).toHaveTextContent(
      "Strapping TapeOther⟳ ADJ—7$2.00$14.00—"
    );
    expect(earlier.getByText("Day total").closest("tr")).toHaveTextContent("Day total−600Net -600 pcs");
  });

  it("sends the direction and item filters to the server", async () => {
    const page = openSheets({ tab: "movements", api: (api) => api.get(LOG_URL, LOG) });
    await screen.findByText("Transactions");
    const first = page.api.callsTo("GET", LOG_URL)[0].query;
    expect(first.get("from")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(first.get("action")).toBeNull();

    await choose(page, "Direction", "Stock Out ↓");
    await waitFor(() =>
      expect(
        defined(page.api.callsTo("GET", LOG_URL).at(-1), "page.api.callsTo('GET', LOG_URL).at(-1)").query.get("action")
      ).toBe("OUT")
    );
    await choose(page, "Item", "Grey Sack");
    await waitFor(() =>
      expect(
        defined(page.api.callsTo("GET", LOG_URL).at(-1), "page.api.callsTo('GET', LOG_URL).at(-1)").query.get("itemId")
      ).toBe("2")
    );
    expect(page.writes()).toEqual([]);
  });

  it("shows an empty period", async () => {
    const page = openSheets({ tab: "stock" });
    await page.user.click(await screen.findByRole("tab", { name: "Movement Log" }));
    expect(await screen.findByText("No movement records for this period.")).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe("?tab=movements"));
  });

  it("shows a failed log and retries", async () => {
    let fail = true;
    const page = openSheets({
      tab: "movements",
      api: (api) => api.get(LOG_URL, () => (fail ? respond(500, { message: "Log offline" }) : LOG)),
    });
    expect(await screen.findByText("Could not load movement records")).toBeInTheDocument();
    fail = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Transactions")).toBeInTheDocument();
  });

  it("warns when the item list for the filter cannot load", async () => {
    openSheets({ tab: "movements", api: (api) => api.get(SHEETS_URL, respond(500, { message: "Items offline" })) });
    const title = await screen.findByText("Could not load sheets and sacks for the item filter");
    // The warning itself carries the server's message. Under load the app-wide query error toast can
    // also show it, so the check is scoped to the warning rather than the whole page.
    const warning = title.closest<HTMLElement>('[role="alert"]');
    expect(warning).not.toBeNull();
    expect(within(defined(warning, "warning")).getByText("Items offline")).toBeInTheDocument();
  });
});
