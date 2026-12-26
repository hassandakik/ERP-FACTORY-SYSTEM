/**
 * Full-page V5 Create Proforma: loads the whole allocation snapshot, totals the
 * quantities typed per product, refuses an incomplete proforma, and posts the exact one.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { chooseOption } from "./factoryProformasPage";
import { ALLOCATION_URL, openCreate, snapshot, tile, typeQty } from "./v5ProformaPage";

const CREATE_URL = "/api/factory/v5/proforma-with-loading";

describe("V5 Create Proforma page", () => {
  it("loads every allocation page for the create snapshot", async () => {
    const page = openCreate();
    expect(screen.getByTestId("page-v5-create-loading")).toBeInTheDocument();
    expect(await screen.findByTestId("row-v5-create-A1")).toBeInTheDocument();
    expect(page.api.callsTo("GET", ALLOCATION_URL)[0].url).toBe(
      `${ALLOCATION_URL}?includeCurrentStock=1&fullAction=1&pagination=1&page=1&limit=250`
    );
    expect(tile("Total Products")).toBe("2");
  });

  it("shows why the snapshot failed and retries it", async () => {
    const page = openCreate({ api: (api) => api.get(ALLOCATION_URL, respond(500, { message: "Allocation offline" })) });
    expect(await screen.findByText("Allocation offline", {}, { timeout: 6000 })).toBeInTheDocument();
    page.api.get(ALLOCATION_URL, snapshot());
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-v5-create-A1")).toBeInTheDocument();
  });

  it("tells Create Only users they cannot create proformas, without loading stock", async () => {
    const page = openCreate({ role: "Create Only" });
    expect(
      screen.getByText("Your role can create bale batches and customer order drafts, but not proformas.")
    ).toHaveAttribute("role", "status");
    expect(page.api.callsTo("GET", ALLOCATION_URL)).toHaveLength(0);
    await page.user.click(screen.getByRole("button", { name: /Back to Stock Allocation/ }));
    expect(page.path()).toBe("/factory/stock-allocation-v5");
  });

  it("totals bales, weight and value, and flags shortages per container", async () => {
    const page = openCreate();
    await screen.findByTestId("row-v5-create-A1");
    // Catalogue selling prices are suggested once products load.
    await waitFor(() => expect(screen.getByTestId("input-v5-price-A1")).toHaveValue("40"));
    await typeQty(page, "A1", "4");
    await typeQty(page, "B2", "2");

    expect(tile("Qty / Container")).toBe("6");
    expect(tile("Total KG")).toBe("321");
    expect(tile("Shortages")).toBe("0");
    const totals = screen.getByText("Totals").closest("tr") as HTMLElement;
    expect(totals).toHaveTextContent("Totals(2 products)Total23+186321 kg$270.00");

    await page.user.click(screen.getByTestId("switch-v5-send-to-loading"));
    await page.user.clear(screen.getByTestId("input-v5-container-count"));
    await page.user.type(screen.getByTestId("input-v5-container-count"), "2");
    expect(tile("Expected to Load")).toBe("12");
    expect(tile("Shortages")).toBe("1");
    expect(within(screen.getByTestId("row-v5-create-B2")).getByText("short 1")).toBeInTheDocument();
    expect(screen.getByText("1 product with shortage")).toBeInTheDocument();
    expect(screen.getByTestId("button-v5-create-proforma-submit")).toHaveTextContent("Create + 2 Containers");
  });

  it("refuses an empty proforma and names every missing field", async () => {
    const page = openCreate();
    await screen.findByTestId("row-v5-create-A1");
    // Quantities cannot go negative: the minus sign is dropped as it is typed.
    await page.user.click(screen.getByRole("button", { name: "Show 0-stock (1)" }));
    await typeQty(page, "Z4", "-1");
    expect(screen.getByTestId("input-v5-qty-Z4")).toHaveValue("1");
    await typeQty(page, "Z4", "");
    await page.user.click(screen.getByTestId("button-v5-create-proforma-submit"));

    expect(screen.getByText("Customer is required")).toBeInTheDocument();
    expect(screen.getByText("Proforma name is required")).toBeInTheDocument();
    expect(screen.getByText("Destination is required")).toBeInTheDocument();
    expect(screen.getByText("Enter at least one quantity")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    await page.user.type(screen.getByLabelText(/Proforma Name/), "P");
    expect(screen.queryByText("Proforma name is required")).toBeNull();
  });

  it("creates the proforma with the destination's agreed prices and a per-kg line", async () => {
    const page = openCreate({
      api: (api) => {
        api.get("/api/factory/customer-price-lists/:id", [{ article_code: "A1", price_per_bale: "42" }]);
        api.post(CREATE_URL, { id: 70 });
      },
    });
    await screen.findByTestId("row-v5-create-A1");
    await chooseOption(page, screen.getByLabelText(/Customer/), "Acme Traders");
    await page.user.type(screen.getByLabelText(/Proforma Name/), "  PF Mali  ");
    await page.user.type(screen.getByLabelText(/Destination/), "MALI");
    await waitFor(() => expect(screen.getByTestId("input-v5-price-A1")).toHaveValue("42"));
    expect(page.api.callsTo("GET", "/api/factory/customer-price-lists/5").map((call) => call.url)).toContain(
      "/api/factory/customer-price-lists/5?destination=MALI"
    );
    await page.user.click(screen.getByTestId("switch-v5-proforma-active"));
    await typeQty(page, "A1", "4");
    await typeQty(page, "B2", "2");
    await page.user.click(screen.getByTestId("button-v5-mode-kg-B2"));
    await page.user.type(screen.getByTestId("input-v5-kgprice-B2"), "1.1");
    await page.user.click(screen.getByTestId("button-v5-create-proforma-submit"));

    await waitFor(() => expect(page.sent("POST", CREATE_URL)).toHaveLength(1));
    expect(page.sent("POST", CREATE_URL)[0]).toEqual({
      customerId: 5,
      name: "PF Mali",
      destination: "MALI",
      isActive: false,
      lines: [
        {
          articleCode: "A1",
          productName: "Alpha Bales",
          quantity: 4,
          pricePerBale: "42",
          productionPricePerBale: "0",
          pricingMode: "per_bale",
        },
        {
          articleCode: "B2",
          productName: "Beta Bales",
          quantity: 2,
          pricePerBale: "0",
          productionPricePerBale: "0",
          pricingMode: "per_kg",
          pricePerKg: "1.1",
        },
      ],
      sendToLoading: false,
      containerNames: [],
    });
    expect(await screen.findByText("Stock allocation has been refreshed.")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/stock-allocation-v5");
  });

  it("sends named loading containers and warns about the shortage first", async () => {
    let release: (value: object) => void = () => undefined;
    const created = new Promise<object>((resolve) => (release = resolve));
    const page = openCreate({ api: (api) => api.post(CREATE_URL, () => created) });
    await screen.findByTestId("row-v5-create-A1");
    await chooseOption(page, screen.getByLabelText(/Customer/), "Beta Imports");
    await page.user.type(screen.getByLabelText(/Proforma Name/), "PF");
    await page.user.type(screen.getByLabelText(/Destination/), "KINSHASA");
    await typeQty(page, "B2", "2");
    await page.user.click(screen.getByTestId("switch-v5-send-to-loading"));
    await page.user.click(screen.getByTestId("button-v5-add-container"));
    await page.user.click(screen.getByTestId("button-v5-add-container"));
    await page.user.click(screen.getByTestId("button-v5-remove-container-2"));
    await page.user.clear(screen.getByTestId("input-v5-container-name-0"));
    await page.user.type(screen.getByTestId("input-v5-container-name-0"), "TCLU-1");
    // Ctrl/⌘+S saves from anywhere on the page.
    await page.user.keyboard("{Control>}s{/Control}");

    await waitFor(() => expect(page.sent("POST", CREATE_URL)).toHaveLength(1));
    expect(page.sent("POST", CREATE_URL)[0]).toMatchObject({
      customerId: 6,
      sendToLoading: true,
      containerNames: ["TCLU-1", "Container 2"],
      lines: [{ articleCode: "B2", quantity: 2, pricePerBale: "55" }],
    });
    expect(await screen.findByText(/Beta Bales short by 1\. You can continue/)).toBeInTheDocument();
    release({ id: 71 });
    expect(await screen.findByText("Proforma + 2 loading container(s) created.")).toBeInTheDocument();
  });

  it("keeps the form when the server refuses the proforma", async () => {
    const page = openCreate({ api: (api) => api.post(CREATE_URL, respond(409, { message: "Stock changed" })) });
    await screen.findByTestId("row-v5-create-A1");
    await chooseOption(page, screen.getByLabelText(/Customer/), "Acme Traders");
    await page.user.type(screen.getByLabelText(/Proforma Name/), "PF");
    await page.user.type(screen.getByLabelText(/Destination/), "MALI");
    await typeQty(page, "A1", "1");
    await page.user.click(screen.getByTestId("button-v5-create-proforma-submit"));
    expect(await screen.findByText("Stock changed")).toBeInTheDocument();
    expect(screen.getByLabelText(/Proforma Name/)).toHaveValue("PF");
    expect(page.path()).toBe("/factory/stock-allocation-v5/proformas/new");

    await page.user.click(screen.getByTestId("button-v5-cancel-proforma"));
    expect(page.path()).toBe("/factory/stock-allocation-v5");
  });
});
