/**
 * Factory customer agreed prices by destination: edits, new rows, removals and
 * Excel uploads send one exact request scoped to the selected destination;
 * invalid prices send nothing; read-only roles and hidden tabs are respected.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import type { RenderedPage } from "../../pageHarness";
import { choose } from "./factoryTestKit";
import { PRICES, openStatement, writeUrls } from "./statementPage";

const xlsx = vi.hoisted(() => ({ writeFile: vi.fn() }));
// Only the workbook file writer is replaced; reading uploaded sheets stays real.
vi.mock("xlsx-js-style", async (importOriginal) => {
  const library = (await importOriginal<{ default: object }>()).default;
  return { ...library, writeFile: xlsx.writeFile, default: { ...library, writeFile: xlsx.writeFile } };
});

beforeEach(() => xlsx.writeFile.mockReset());

const LSHI = "/api/factory/customer-price-lists/42?destination=L'SHI";

async function openPrices(options: Parameters<typeof openStatement>[0] = {}): Promise<RenderedPage> {
  const page = openStatement(options);
  await page.user.click(await screen.findByRole("tab", { name: /Price List/ }));
  return page;
}

describe("Factory customer price list", () => {
  it("lists the first destination's agreed prices and switches destination", async () => {
    const page = await openPrices();
    expect(await screen.findByTestId("row-price-A1")).toHaveTextContent("Alpha Bale");
    expect(screen.getByTestId("input-price-A1")).toHaveValue("120.00");
    expect(screen.getByTestId("input-price-B2")).toHaveValue("95.50");
    expect(screen.getByRole("tab", { name: /Price List/ })).toHaveTextContent("Price List2");
    expect(
      screen.getByText("Only L'SHI prices will change here. Existing proforma line prices remain unchanged.")
    ).toBeInTheDocument();

    await choose(page, "Price list destination", "MALI");
    expect(await screen.findByTestId("text-no-prices")).toBeInTheDocument();
    await choose(page, "Price list destination", "Legacy / Unassigned (old prices)");
    expect(screen.getByText(/Older customer-wide prices are separate/)).toBeInTheDocument();
    expect(writeUrls(page)).toEqual([]);
  });

  it("saves an edited price on blur for the selected destination only", async () => {
    const page = await openPrices({ api: (api) => api.put(PRICES, { saved: 1 }) });
    const price = await screen.findByTestId("input-price-A1");
    await page.user.type(price, "5", { initialSelectionStart: 0, initialSelectionEnd: 6 });
    await page.user.tab();
    expect(await screen.findByText("1 price(s) updated for L'SHI")).toBeInTheDocument();
    expect(writeUrls(page)).toEqual([{ method: "PUT", url: LSHI, body: [{ articleCode: "A1", pricePerBale: 5 }] }]);
  });

  it("adds a new article price with the add button", async () => {
    const page = await openPrices({ api: (api) => api.put(PRICES, { saved: 1 }) });
    await screen.findByTestId("row-price-A1");
    await page.user.type(screen.getByTestId("input-new-price-code"), " C3 ");
    await page.user.type(screen.getByTestId("input-new-price-value"), "77.25");
    await page.user.click(screen.getByTestId("button-add-price"));
    await waitFor(() =>
      expect(writeUrls(page)).toEqual([
        { method: "PUT", url: LSHI, body: [{ articleCode: "C3", pricePerBale: 77.25 }] },
      ])
    );
    await waitFor(() => expect(screen.getByTestId("input-new-price-code")).toHaveValue(""));
  });

  it("sends nothing for a zero or negative price", async () => {
    const page = await openPrices();
    await screen.findByTestId("row-price-A1");
    await page.user.type(screen.getByTestId("input-new-price-code"), "C3");
    await page.user.type(screen.getByTestId("input-new-price-value"), "0");
    await page.user.click(screen.getByTestId("button-add-price"));
    expect(await screen.findByText("Enter a valid positive new price")).toBeInTheDocument();
    // The price field drops a typed minus sign (min 0), so a negative price arrives as its digits.
    await page.user.type(screen.getByTestId("input-price-B2"), "-1", {
      initialSelectionStart: 0,
      initialSelectionEnd: 5,
    });
    expect(screen.getByTestId("input-price-B2")).toHaveValue("1");
    await page.user.type(screen.getByTestId("input-price-B2"), "0", {
      initialSelectionStart: 0,
      initialSelectionEnd: 5,
    });
    await page.user.click(screen.getByTestId("button-save-pricelist"));
    expect(await screen.findByText("Enter a valid positive price for B2")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("removes a price from the selected destination", async () => {
    const page = await openPrices({ confirmHost: true, api: (api) => api.delete(`${PRICES}/:code`, { ok: true }) });
    await page.user.click(await screen.findByRole("button", { name: "Delete A1" }));
    expect(writeUrls(page)).toEqual([]);
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Price removed from selected destination")).toBeInTheDocument();
    expect(writeUrls(page)).toEqual([
      { method: "DELETE", url: "/api/factory/customer-price-lists/42/A1?destination=L'SHI", body: {} },
    ]);
  });

  it("reports refused saves and removals", async () => {
    const page = await openPrices({
      confirmHost: true,
      api: (api) => api.put(PRICES, respond(500, { message: "x" })).delete(`${PRICES}/:code`, respond(500, {})),
    });
    await page.user.type(await screen.findByTestId("input-new-price-code"), "C3");
    await page.user.type(screen.getByTestId("input-new-price-value"), "9");
    await page.user.click(screen.getByTestId("button-add-price"));
    expect(await screen.findByText("Failed to save destination prices")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Delete B2" }));
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Failed to remove destination price")).toBeInTheDocument();
  });

  it("asks before discarding unsaved edits when changing destination", async () => {
    const page = await openPrices();
    await page.user.type(await screen.findByTestId("input-new-price-code"), "C3");
    await page.user.type(screen.getByTestId("input-new-price-value"), "9");
    await choose(page, "Price list destination", "MALI");
    const confirm = await screen.findByRole("alertdialog", { name: "Discard unsaved price edits?" });
    await page.user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("input-new-price-code")).toHaveValue("C3");
    await choose(page, "Price list destination", "MALI");
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Discard" }));
    expect(await screen.findByTestId("text-no-prices")).toBeInTheDocument();
    expect(screen.getByTestId("input-new-price-code")).toHaveValue("");
    expect(page.writes()).toEqual([]);
  });

  it("adds another destination and rejects the reserved legacy name", async () => {
    const page = await openPrices();
    await screen.findByTestId("row-price-A1");
    const input = screen.getByLabelText("Add another destination");
    await page.user.type(input, "__legacy__{Enter}");
    expect(await screen.findByText("Enter a valid destination (up to 120 characters)")).toBeInTheDocument();
    await page.user.clear(input);
    await page.user.type(input, "  kasumbalesa ");
    await page.user.click(screen.getByTestId("button-add-price-destination"));
    expect(await screen.findByText(/Only KASUMBALESA prices will change here/)).toBeInTheDocument();
    expect(input).toHaveValue("");
  });

  it("uploads agreed prices from a sheet, keeping only valid rows", async () => {
    const page = await openPrices({ api: (api) => api.put(PRICES, { saved: 2 }) });
    await screen.findByTestId("row-price-A1");
    const sheet = new File(["article_code,price\nA1,130\nC3,0\n,5\nD4,88.25\n"], "prices.csv", { type: "text/csv" });
    await page.user.upload(screen.getByLabelText("Upload Excel"), sheet);
    expect(await screen.findByText("2 price(s) updated for L'SHI")).toBeInTheDocument();
    expect(writeUrls(page)).toEqual([
      {
        method: "PUT",
        url: LSHI,
        body: [
          { articleCode: "A1", pricePerBale: 130 },
          { articleCode: "D4", pricePerBale: 88.25 },
        ],
      },
    ]);
  });

  it("rejects a sheet without valid rows and sends nothing", async () => {
    const page = await openPrices();
    await screen.findByTestId("row-price-A1");
    await page.user.upload(screen.getByLabelText("Upload Excel"), new File(["code,qty\nA1,3\n"], "bad.csv"));
    expect(await screen.findByText("No valid rows found")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("says so when the uploaded file cannot be read, and sends nothing", async () => {
    const page = await openPrices();
    await screen.findByTestId("row-price-A1");
    const sheet = new File(["article_code,price\nA1,130\n"], "prices.csv");
    Object.defineProperty(sheet, "arrayBuffer", { value: () => Promise.reject(new Error("file moved")) });
    await page.user.upload(screen.getByLabelText("Upload Excel"), sheet);
    expect(await screen.findByText("Failed to read file")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("downloads the upload template through the workbook writer", async () => {
    const page = await openPrices();
    await page.user.click(await screen.findByTestId("button-download-pricelist-template"));
    expect(xlsx.writeFile).toHaveBeenCalledTimes(1);
    const [workbook, name] = xlsx.writeFile.mock.calls[0] as [{ SheetNames: string[] }, string];
    expect(name).toBe("agreed-prices-upload-template.xlsx");
    expect(workbook.SheetNames).toEqual(["Price List", "Instructions"]);

    xlsx.writeFile.mockRejectedValueOnce(new Error("blocked"));
    await page.user.click(screen.getByTestId("button-download-pricelist-template"));
    expect(await screen.findByText("Failed to download price-list template")).toBeInTheDocument();
  });

  it("shows load errors for destinations and prices", async () => {
    await openPrices({
      api: (api) =>
        api.get("/api/factory/customer-price-lists/:id/destinations", respond(500, {})).get(PRICES, respond(500, {})),
    });
    expect(
      await screen.findByText("Failed to load customer destinations. Please refresh and retry.")
    ).toBeInTheDocument();
  });

  it("explains a failed price load for a destination", async () => {
    await openPrices({ api: (api) => api.get(PRICES, respond(500, {})) });
    expect(await screen.findByText("Failed to load prices for this destination. Please retry.")).toBeInTheDocument();
  });

  it("gives View Only users read-only prices", async () => {
    const page = await openPrices({ role: "View Only" });
    expect(await screen.findByTestId("input-price-A1")).toHaveAttribute("readonly");
    expect(screen.queryByTestId("button-upload-excel-pricelist")).toBeNull();
    expect(screen.queryByTestId("row-add-price")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete A1" })).toBeNull();
    expect(screen.queryByLabelText("Add another destination")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("respects hidden statement and price-list tabs", async () => {
    const access = (hidden: string[]) => ({
      factoryAccess: {
        fullAccess: false,
        hasFactoryAccess: true,
        hiddenCostFields: hidden,
        hideAllCosts: false,
        companyId: 1,
        pageKeys: [],
      },
    });
    const first = openStatement(access(["hide_tab_customer_pricelist"]));
    expect(await screen.findByRole("tab", { name: "Statement" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Price List/ })).toBeNull();
    first.unmount();

    openStatement(access(["hide_tab_customer_statement"]));
    expect(await screen.findByTestId("select-price-destination")).toBeInTheDocument();
    expect(screen.queryByTestId("text-current-balance")).toBeNull();
    expect(screen.queryByTestId("button-export-pdf")).toBeNull();
  });
});
