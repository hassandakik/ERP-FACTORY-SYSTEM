/**
 * Waste Dispatch (/factory/waste-dispatch): pick Garbage/Wiper bales by group,
 * one by one or by scanning a reference, see the selected weight and write-off,
 * dispose of them with the exact request, and review, reprint or delete past
 * dispatches. Only the print window is replaced.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import WasteDispatchOptimized from "@/pages/factory/WasteDispatchOptimized";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { HISTORY, SUMMARY, rags, shirtsBale, wasteApi, wiperBale, wipers } from "./wasteDispatchFixtures";

// jsdom has no IntersectionObserver; report every observed node as on screen.
class OnScreenObserver {
  constructor(private readonly callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
  observe() {
    this.callback([{ isIntersecting: true }]);
  }
  disconnect = vi.fn();
  unobserve = vi.fn();
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", OnScreenObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function openWaste(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(<WasteDispatchOptimized />, {
    appMode: "factory",
    route: "/factory/waste-dispatch",
    ...rest,
    api: (fake) => {
      wasteApi(fake);
      api?.(fake);
    },
  });
}

async function expandGroup(page: ReturnType<typeof openWaste>, name: string) {
  await page.user.click(await screen.findByText(name));
}

describe("Waste Dispatch", () => {
  it("lists the waste groups with their totals", async () => {
    openWaste();
    expect(await screen.findByText("Wipers")).toBeInTheDocument();
    expect(screen.getByText("3 bales · 2 products")).toBeInTheDocument();
    const total = defined(
      screen.getByText("TOTAL — 2 products").closest("tr"),
      "...t('TOTAL — 2 products').closest('tr')"
    );
    expect(
      within(total)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["", "TOTAL — 2 products", "", "3", "150.5", "$25", "$75"]);
  });

  it("totals the bales picked one by one and from a whole group", async () => {
    const page = openWaste();
    await expandGroup(page, "Wipers");
    await page.user.click(await screen.findByTestId(`row-bale-${wiperBale.id}`));
    expect(screen.getByTestId("text-selected-count")).toHaveTextContent("1 bale selected");
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent("40.0 kg");
    expect(screen.getByTestId("text-total-cost")).toHaveTextContent("$20.50 write-off");

    await page.user.click(screen.getByTestId(`checkbox-group-${rags.productId}`));
    await waitFor(() => expect(screen.getByTestId("text-selected-count")).toHaveTextContent("3 bales selected"));
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent("150.5 kg");
    expect(screen.getByTestId("text-total-cost")).toHaveTextContent("$75 write-off");

    await page.user.click(screen.getByRole("button", { name: /Clear/ }));
    expect(screen.queryByTestId("text-selected-count")).toBeNull();
  });

  it("adds a scanned reference and says when a reference is unknown", async () => {
    const page = openWaste({
      api: (api) =>
        api.get("/api/factory/waste-dispatch/scan", ({ query }) =>
          query.get("ref") === "WP-0001" ? { bale: wiperBale } : respond(404, "Bale WP-9 is not waste stock")
        ),
    });
    const input = await screen.findByTestId("input-scan-ref");
    await page.user.type(input, " WP-0001 {Enter}");
    expect(await screen.findByText("WP-0001 — Wipers")).toBeInTheDocument();
    expect(screen.getByTestId("text-selected-count")).toHaveTextContent("1 bale selected");
    expect(input).toHaveValue("");
    await page.user.type(input, "WP-9{Enter}");
    expect(await screen.findByText(/Bale WP-9 is not waste stock/)).toBeInTheDocument();
    expect(screen.getByTestId("text-selected-count")).toHaveTextContent("1 bale selected");
  });

  it("disposes of the selected bales with the exact request and offers the printout", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openWaste({
      api: (api) =>
        api.post("/api/factory/waste-dispatch/submit", {
          totalBales: 2,
          dispatch: { dispatchNumber: "WD-0009", dispatchDate: "2026-12-01", notes: "Burned" },
        }),
    });
    await screen.findByText("Wipers");
    await page.user.click(screen.getByTestId("button-select-all-waste"));
    expect(await screen.findByText("3 matching bale(s) selected.")).toBeInTheDocument();
    await expandGroup(page, "Wipers");
    await page.user.click(await screen.findByTestId(`row-bale-${wiperBale.id}`));
    const date = screen.getByTestId("input-dispatch-date");
    await page.user.clear(date);
    await page.user.type(date, "2026-12-01");
    await page.user.type(screen.getByTestId("input-notes"), "  Burned  ");
    await page.user.click(screen.getByTestId("button-dispatch-waste"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Total Weight").nextSibling).toHaveTextContent("110.5 kg");
    expect(within(dialog).getByText("Cost Written Off").nextSibling).toHaveTextContent("$54.50");
    await page.user.click(within(dialog).getByTestId("button-confirm-dispatch"));

    await waitFor(() => expect(page.sent("POST", "/api/factory/waste-dispatch/submit")).toHaveLength(1));
    expect(page.sent("POST", "/api/factory/waste-dispatch/submit")[0]).toEqual({
      baleIds: [shirtsBale.id, shirtsBale.id + 1],
      dispatchDate: "2026-12-01",
      notes: "Burned",
    });
    const created = await screen.findByRole("dialog", { name: "Waste Dispatch Created" });
    expect(created).toHaveTextContent("WD-0009");
    expect(created).toHaveTextContent("Weight: 110.5 kg");
    await page.user.click(within(created).getByRole("button", { name: /Print/ }));
    expect(open).toHaveBeenCalledWith("", "_blank", undefined);
  });

  it("keeps the selection when the server refuses the dispatch", async () => {
    const page = openWaste({
      api: (api) => api.post("/api/factory/waste-dispatch/submit", respond(409, { message: "Bale already sold" })),
    });
    await expandGroup(page, "Wipers");
    await page.user.click(await screen.findByTestId(`row-bale-${wiperBale.id}`));
    await page.user.click(screen.getByTestId("button-dispatch-waste"));
    await page.user.click(await screen.findByTestId("button-confirm-dispatch"));
    expect(await screen.findByText("Bale already sold")).toBeInTheDocument();
    expect(screen.getByTestId("text-selected-count")).toHaveTextContent("1 bale selected");
  });

  it("shows past dispatches with grand totals, their bales, and deletes one", async () => {
    const page = openWaste({
      api: (api) => api.delete("/api/factory/waste-dispatch/5", { restoredBales: 2 }),
    });
    await waitFor(() => expect(screen.getByTestId("text-history-total-bales")).toHaveTextContent("12"));
    expect(screen.getByTestId("text-history-total-kg")).toHaveTextContent("600.0");
    expect(screen.getByTestId("text-history-total-amount")).toHaveTextContent("$300");
    await page.user.click(screen.getByTestId("row-dispatch-5"));
    expect(await screen.findByText("GB-0100")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-delete-dispatch-5"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-dispatch"));
    await waitFor(() =>
      expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/factory/waste-dispatch/5", body: undefined }])
    );
    expect(await screen.findByText("2 bale(s) restored to stock.")).toBeInTheDocument();
  });

  it("reprints a past dispatch", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openWaste();
    await page.user.click(await screen.findByTestId("button-reprint-5"));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(page.api.callsTo("GET", "/api/factory/waste-dispatch/history/5/bales")).toHaveLength(1);
  });

  it("says when no waste is in stock and when history cannot load", async () => {
    const page = openWaste({
      api: (api) => {
        api.get(SUMMARY, {
          groups: [],
          pagination: { page: 1, limit: 25, total: 0, totalPages: 1 },
          totals: { bales: 0, weight: 0, cost: 0 },
        });
        api.get(HISTORY, respond(500, "History store offline"));
      },
    });
    expect(await screen.findByText("No matching Garbage or Wiper bales in stock.")).toBeInTheDocument();
    expect(screen.getByTestId("button-select-all-waste")).toBeDisabled();
    expect(await screen.findByText(/History store offline/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("filters the groups by the typed search", async () => {
    const page = openWaste();
    await screen.findByText("Wipers");
    await page.user.type(screen.getByTestId("input-search-bales"), "wip");
    await waitFor(() =>
      expect(page.api.callsTo("GET", SUMMARY).some((call) => call.query.get("search") === "wip")).toBe(true)
    );
    expect(wipers.productName).toBe("Wipers");
  });
});
