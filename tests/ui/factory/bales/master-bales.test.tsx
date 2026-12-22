/**
 * Master Bales tab (Bales hub → "Master Bales & REF SACs"): the list with its
 * kilogram columns and status, filters that reach the request, creating and
 * editing a master bale with the exact body, weight validation that sends
 * nothing, error/empty states and the read-only view.
 */
import { queryClient } from "@/lib/queryClient";
import { defined } from "@shared/defined";
import { act, screen, waitFor, within } from "@testing-library/react";
import FactoryMasterBales from "@/pages/factory/bales-hub/FactoryMasterBales";
import type { MasterBaleOptions, MasterBaleRow } from "@shared/factoryMasterBaleContracts";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { choose, FACTORY_AXE } from "../invoices/factoryTestKit";

const LIST = "/api/factory/master-bales";
const OPTIONS = "/api/factory/master-bales/options";

const options: MasterBaleOptions = {
  products: [
    { id: 7, name: "Shirts", code: "SH" },
    { id: 8, name: "Jeans", code: "JN" },
  ],
  locations: [{ id: 3, name: "Main Yard" }],
  canManage: true,
};

const row = (over: Partial<MasterBaleRow> = {}): MasterBaleRow => ({
  id: 1,
  referenceNumber: "MB-0001",
  productId: 7,
  productName: "Shirts",
  productCode: "SH",
  locationId: 3,
  locationName: "Main Yard",
  originalWeightKg: "500",
  allocatedWeightKg: "125.5",
  remainingWeightKg: "374.5",
  sackCount: 4,
  businessDate: "2026-11-02",
  notes: "first",
  ...over,
});

const rows = [
  row(),
  row({ id: 2, referenceNumber: "MB-0002", allocatedWeightKg: "0", remainingWeightKg: "200", notes: null }),
  row({ id: 3, referenceNumber: "MB-0003", allocatedWeightKg: "80", remainingWeightKg: "0" }),
];

function open(opts: RenderPageOptions & { canManage?: boolean } = {}) {
  const { api, canManage = true, ...rest } = opts;
  return renderPage(<FactoryMasterBales companyId={1} />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get(OPTIONS, { ...options, canManage });
      fake.get(LIST, { rows, page: 1, hasMore: false });
      api?.(fake);
    },
  });
}

const listQueries = (page: ReturnType<typeof open>) =>
  page.api.callsTo("GET", LIST).map((call) => Object.fromEntries(call.query.entries()));

describe("Master bales", () => {
  it("lists master bales with kilograms, sacks and allocation status", async () => {
    open();
    const first = defined(
      (await screen.findByText("MB-0001")).closest("tr"),
      "....findByText('MB-0001')).closest('tr')",
    );
    expect(within(first).getByText("500.000")).toBeInTheDocument();
    expect(within(first).getByText("125.500")).toBeInTheDocument();
    expect(within(first).getByText("374.500")).toBeInTheDocument();
    expect(within(first).getByText("4")).toBeInTheDocument();
    expect(within(first).getByText("In progress")).toBeInTheDocument();
    const second = defined(screen.getByText("MB-0002").closest("tr"), "getByText('MB-0002').closest('tr')");
    expect(within(second).getByText("Available")).toBeInTheDocument();
    expect(within(second).getByText("—")).toBeInTheDocument();
    expect(
      within(defined(screen.getByText("MB-0003").closest("tr"), "getByText('MB-0003').closest('tr')")).getByText(
        "Fully allocated",
      ),
    ).toBeInTheDocument();
  });

  it("sends the search and filters with the request and clears them", async () => {
    const page = open();
    await screen.findByText("MB-0001");
    await page.user.type(screen.getByRole("searchbox", { name: "Search" }), "MB-2");
    await choose(page, "Product", "JN — Jeans");
    await choose(page, "Location", "Main Yard");
    await waitFor(() =>
      expect(listQueries(page).at(-1)).toEqual({
        expectedCompanyId: "1",
        page: "1",
        search: "MB-2",
        productId: "8",
        locationId: "3",
      }),
    );
    await page.user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Product" })).toHaveTextContent("All products");
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeDisabled();
  });

  it("creates a master bale with the exact body and reports the new reference", async () => {
    const page = open({ api: (api) => api.post(LIST, { referenceNumber: "MB-0009" }) });
    await screen.findByText("MB-0001");
    await page.user.click(screen.getByRole("button", { name: "Add Master Bale" }));
    const form = defined(
      screen.getByRole("heading", { name: "Add Master Bale" }).closest("form"),
      "... 'Add Master Bale' }).closest('form')",
    );
    await choose(page, within(form).getByRole("combobox", { name: "Product" }), "SH — Shirts");
    await choose(page, within(form).getByRole("combobox", { name: "Location" }), "Main Yard");
    await page.user.type(within(form).getByLabelText("Weight (kg)"), "250.125");
    const date = within(form).getByLabelText("Date");
    await page.user.clear(date);
    await page.user.type(date, "2026-11-20");
    await page.user.type(within(form).getByLabelText("Notes (optional)"), "  yard A ");
    await page.user.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(page.sent("POST", LIST)).toEqual([
        {
          expectedCompanyId: 1,
          businessDate: "2026-11-20",
          notes: "yard A",
          productId: 7,
          locationId: 3,
          originalWeightKg: "250.125",
        },
      ]),
    );
    expect(await screen.findByText("Created MB-0009")).toHaveAttribute("role", "status");
    expect(screen.queryByRole("heading", { name: "Add Master Bale" })).not.toBeInTheDocument();
  });

  it("refuses a zero weight without sending anything", async () => {
    const page = open();
    await screen.findByText("MB-0001");
    await page.user.click(screen.getByRole("button", { name: "Add Master Bale" }));
    const form = defined(
      screen.getByRole("heading", { name: "Add Master Bale" }).closest("form"),
      "... 'Add Master Bale' }).closest('form')",
    );
    await choose(page, within(form).getByRole("combobox", { name: "Product" }), "SH — Shirts");
    await choose(page, within(form).getByRole("combobox", { name: "Location" }), "Main Yard");
    await page.user.type(within(form).getByLabelText("Weight (kg)"), "0");
    await page.user.click(within(form).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Weight must be greater than zero");
    expect(page.writes()).toEqual([]);
  });

  it("edits only the date and notes of an existing master bale", async () => {
    const page = open({ api: (api) => api.patch(`${LIST}/:id`, { referenceNumber: "MB-0001" }) });
    await page.user.type(screen.getByRole("searchbox", { name: "Search" }), "MB-0001");
    await waitFor(() => expect(listQueries(page).at(-1)?.search).toBe("MB-0001"));
    const beforeSave = listQueries(page).length;
    const first = defined(
      (await screen.findByText("MB-0001")).closest("tr"),
      "....findByText('MB-0001')).closest('tr')",
    );
    await page.user.click(within(first).getByRole("button", { name: "Edit details" }));
    const form = defined(
      screen.getByRole("heading", { name: "Edit MB-0001" }).closest("form"),
      "...me: 'Edit MB-0001' }).closest('form')",
    );
    expect(within(form).getByLabelText("Product")).toHaveValue("Shirts");
    expect(within(form).getByLabelText("Weight (kg)")).toHaveAttribute("readonly");
    const notes = within(form).getByLabelText("Notes (optional)");
    await page.user.clear(notes);
    await page.user.type(notes, "re-weighed");
    await page.user.click(within(form).getByRole("button", { name: "Update" }));
    await waitFor(() =>
      expect(page.sent("PATCH", `${LIST}/1`)).toEqual([
        { expectedCompanyId: 1, businessDate: "2026-11-02", notes: "re-weighed" },
      ]),
    );
    expect(await screen.findByText("Updated MB-0001")).toBeInTheDocument();
    await waitFor(() => expect(listQueries(page).length).toBeGreaterThan(beforeSave));
    expect(listQueries(page).at(-1)).toMatchObject({ search: "MB-0001", page: "1" });
  });

  it("shows the server's refusal when a save fails", async () => {
    const page = open({ api: (api) => api.patch(`${LIST}/:id`, respond(409, { message: "Period closed" })) });
    const first = defined(
      (await screen.findByText("MB-0001")).closest("tr"),
      "....findByText('MB-0001')).closest('tr')",
    );
    await page.user.click(within(first).getByRole("button", { name: "Edit details" }));
    await page.user.click(screen.getByRole("button", { name: "Update" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Period closed");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("heading", { name: "Edit MB-0001" })).not.toBeInTheDocument();
  });

  it("hides create and edit for users who cannot manage", async () => {
    const page = open({ canManage: false });
    await screen.findByText("MB-0001");
    expect(screen.queryByRole("button", { name: "Add Master Bale" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit details" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "REF SACs" })).toHaveLength(3);
    expect(page.writes()).toEqual([]);
  });

  it("shows an empty list and offers retry when loading fails", async () => {
    let calls = 0;
    const page = open({
      api: (api) =>
        api.get(LIST, () => {
          calls += 1;
          return calls === 1 ? respond(500, { message: "Database offline" }) : { rows: [], page: 1, hasMore: false };
        }),
    });
    expect(await screen.findByText("Could not load master bales")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No master bales found.")).toBeInTheDocument();
  });

  it("reports when the product and location options cannot load", async () => {
    const page = open({ api: (api) => api.get(OPTIONS, respond(500, { message: "Options down" })) });
    expect(await screen.findByText("Could not load factory products and locations")).toBeInTheDocument();
    expect(screen.getByText(/Options down/)).toBeInTheDocument();
    page.api.get(OPTIONS, options);
    await page.user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Add Master Bale" })).toBeInTheDocument();
    expect(screen.queryByText("Could not load factory products and locations")).not.toBeInTheDocument();
  });

  it("preserves last loaded master bales and options after a refresh error", async () => {
    const page = open();
    await screen.findByText("MB-0001");
    expect(screen.getByRole("button", { name: "Add Master Bale" })).toBeInTheDocument();
    page.api.get(OPTIONS, respond(503, { message: "Options unavailable" }));
    page.api.get(LIST, respond(503, { message: "List unavailable" }));
    await act(async () => {
      await queryClient.refetchQueries({ predicate: (query) => String(query.queryKey[0]).startsWith(LIST) });
    });
    expect(await screen.findByText("Showing the last loaded filter options.")).toBeInTheDocument();
    expect(screen.getByText("Showing the last loaded master bales.")).toBeInTheDocument();
    expect(screen.getByText("MB-0001")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Master Bale" })).toBeInTheDocument();
  });

  it("pages through results and opens the REF SAC panel for a master bale", async () => {
    const page = open({
      api: (api) =>
        api
          .get(`${LIST}/:id/ref-sacs`, {
            master: { id: 5, referenceNumber: "MB-0050", originalWeightKg: "500" },
            allocatedWeightKg: "0",
            remainingWeightKg: "500",
            availableCount: 0,
            soldCount: 0,
            availableValue: [],
            rows: [],
            page: 1,
            hasMore: false,
            canManage: true,
          })
          .get(LIST, ({ query }) => ({
            rows: query.get("page") === "2" ? [row({ id: 5, referenceNumber: "MB-0050" })] : rows,
            page: 1,
            hasMore: true,
          })),
    });
    await screen.findByText("MB-0001");
    await page.user.click(screen.getByRole("button", { name: "Next page" }));
    const later = defined(
      (await screen.findByText("MB-0050")).closest("tr"),
      "....findByText('MB-0050')).closest('tr')",
    );
    await page.user.click(within(later).getByRole("button", { name: "REF SACs" }));
    await waitFor(() => expect(page.api.callsTo("GET", `${LIST}/5/ref-sacs`).length).toBeGreaterThan(0));
    expect(screen.queryByTestId("factory-master-bales")).not.toBeInTheDocument();
    const previousListReads = listQueries(page).length;
    await page.user.click(screen.getByRole("button", { name: "Back to master bales" }));
    expect(await screen.findByTestId("factory-master-bales")).toBeInTheDocument();
    await waitFor(() => expect(listQueries(page).length).toBeGreaterThan(previousListReads));
    expect(await screen.findByText("MB-0050")).toBeInTheDocument();
  });

  it("retries the product and location options and then offers them as filters", async () => {
    let calls = 0;
    const page = open({
      api: (api) =>
        api.get(OPTIONS, () => {
          calls += 1;
          return calls === 1 ? respond(500, { message: "Options down" }) : options;
        }),
    });
    expect(await screen.findByText("Could not load factory products and locations")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(screen.queryByText("Could not load factory products and locations")).not.toBeInTheDocument()
    );
    expect(await screen.findByRole("button", { name: "Add Master Bale" })).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it("returns from the REF SAC panel to a refreshed list, keeping the last rows when the refresh fails", async () => {
    let listCalls = 0;
    const page = open({
      api: (api) =>
        api
          .get(`${LIST}/:id/ref-sacs`, {
            master: { id: 1, referenceNumber: "MB-0001", originalWeightKg: "500" },
            allocatedWeightKg: "125.5",
            remainingWeightKg: "374.5",
            availableCount: 0,
            soldCount: 0,
            availableValue: [],
            rows: [],
            page: 1,
            hasMore: false,
            canManage: true,
          })
          .get(LIST, () => {
            listCalls += 1;
            return listCalls === 1 ? { rows, page: 1, hasMore: false } : respond(500, { message: "List down" });
          }),
    });
    const first = defined((await screen.findByText("MB-0001")).closest("tr"), "MB-0001 row");
    await page.user.click(within(first).getByRole("button", { name: "REF SACs" }));
    await page.user.click(await screen.findByRole("button", { name: "Back to master bales" }));
    expect(await screen.findByText("Could not load master bales")).toBeInTheDocument();
    expect(screen.getByText("Showing the last loaded master bales.")).toBeInTheDocument();
    expect(screen.getByText("MB-0003")).toBeInTheDocument();
    expect(listCalls).toBeGreaterThanOrEqual(2);
  });
});
