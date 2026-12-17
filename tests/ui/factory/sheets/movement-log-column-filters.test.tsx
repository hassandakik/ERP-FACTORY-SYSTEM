/**
 * The Sheets & Sacks movement log sends column rules to the server, which
 * applies them before its 500-row limit. The list shows the matching
 * movements, the status line the server's counts, and the period cards keep
 * every movement of the toolbar scope. Money columns are never rule fields.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { defined } from "@shared/defined";
import { MovementLog } from "@/pages/factory/factorysheetsandsacks/components/MovementLog";
import { renderPage, type RenderedPage } from "../../pageHarness";

const LOG = "/api/factory/sheets-sacks/log";
const move = (id: number, action: "IN" | "OUT", itemName: string, pieces: number) => ({
  id,
  itemId: id,
  itemName,
  itemType: itemName.startsWith("Sheet") ? "SHEET" : "SACK",
  action,
  pieces,
  packs: 1,
  unitPrice: "0.35",
  totalValue: String(pieces * 0.35),
  notes: null,
  createdAt: "2026-12-14T08:00:00Z",
});
const ROWS = [move(1, "IN", "Sack 50kg", 100), move(2, "OUT", "Sack 50kg", 25), move(3, "IN", "Sheet 2m", 40)];

async function pickOnly(view: RenderedPage, trigger: string, dialog: string, value: string) {
  await view.user.click(await screen.findByTestId(trigger));
  const picker = await screen.findByRole("dialog", { name: dialog });
  await view.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await view.user.click(await within(picker).findByRole("checkbox", { name: value }));
  await view.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("Sheets & Sacks movement log column filters", () => {
  it("lists the server's matching movements and keeps the period cards", async () => {
    const view = renderPage(<MovementLog items={[]} />, {
      appMode: "factory",
      api: (api) =>
        api.get(LOG, ({ query }) => {
          if (query.get("headerField") === "item") return { values: ["Sack 50kg", "Sheet 2m"], nextOffset: null };
          if (query.get("headerFilters")) return { rows: [ROWS[2]], total: 1, unfilteredTotal: 3 };
          return ROWS;
        }),
    });
    expect(await screen.findByText("Total In")).toBeInTheDocument();
    const totalIn = () =>
      defined(defined(screen.getByText("Total In").closest("div"), "Total In card").parentElement, "Total In tile")
        .textContent;
    expect(totalIn()).toContain("140 pcs");
    for (const field of ["item", "type", "action", "packs", "pieces", "notes"]) {
      expect(screen.getByTestId(`movement-log-filter-${field}`)).toBeInTheDocument();
    }
    expect(screen.queryByTestId("movement-log-filter-unitPrice")).toBeNull();
    expect(screen.queryByTestId("movement-log-filter-totalValue")).toBeNull();

    await pickOnly(view, "movement-log-filter-item", "Item column filter", "Sheet 2m");
    await waitFor(() => {
      const sent = defined(
        view.api
          .callsTo("GET", LOG)
          .map((call) => call.query)
          .find((query) => query.get("headerFilters") && !query.get("headerField")),
        "filtered log read"
      );
      expect(JSON.parse(defined(sent.get("headerFilters"), "headerFilters"))).toMatchObject({
        filters: { item: { mode: "include", values: ["Sheet 2m"] } },
      });
      expect(sent.get("from")).toBeTruthy();
    });
    expect(await screen.findByTestId("movement-log-filtered")).toHaveTextContent("1 of 3 movements match.");
    expect(screen.queryByText("Sack 50kg")).toBeNull();
    expect(screen.getAllByText("Sheet 2m").length).toBeGreaterThan(0);
    expect(totalIn()).toContain("140 pcs");

    await view.user.click(within(screen.getByTestId("movement-log-filtered")).getByRole("button"));
    expect(await screen.findAllByText("Sack 50kg")).not.toHaveLength(0);
    expect(view.writes()).toEqual([]);
  });
});
