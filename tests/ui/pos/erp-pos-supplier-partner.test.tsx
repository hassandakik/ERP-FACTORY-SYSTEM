/**
 * ERP POS in a Supplier Partner company: stock is priced at its landed cost, and
 * the sale goes to the partner's own sales book, or through Golden Coast when the
 * company is set up for it.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { CASH_LEDGER, openErpPos, pickItem, RICE, setCell, SHOP } from "./erpPosPage";

const READINESS = "/api/sp/golden-coast/phase6/pos-sale/readiness";
const lot = (overrides: Record<string, unknown>) => ({
  id: 1,
  articleCode: "C1",
  description: "Rice 25kg",
  stockItemId: 1,
  locationId: SHOP.id,
  qtyRemaining: "40",
  finalUnitCostUsd: "12",
  ...overrides,
});

function openPartnerPos(readiness: unknown, options: RenderPageOptions = {}) {
  return openErpPos({
    company: { companyType: "supplier_partner", specialRules: { golden_coast: true } },
    ...options,
    api: (api) => {
      api.get(READINESS, readiness as object);
      api.get("/api/sp/stock", [lot({}), lot({ id: 2, stockItemId: 9, articleCode: "OIL", description: "Oil 5l" })]);
      options.api?.(api);
    },
  });
}

async function sellTwoRice(page: RenderedPage) {
  await pickItem(page, 0, "Rice");
  await setCell(page, "Qty, line 1", "2");
  await setCell(page, "Rate, line 1", "30");
  await page.user.click(screen.getByTestId("select-payment-account"));
  await page.user.click(await screen.findByRole("option", { name: "Shop Cash" }));
  await waitFor(() => expect(screen.getByTestId("button-save-sale")).toBeEnabled());
  await page.user.click(screen.getByTestId("button-save-sale"));
}

const NOT_GOLDEN_COAST = respond(409, { code: "GC_PHASE6_NOT_CONFIGURED", message: "Not configured" });

describe("Supplier Partner POS", () => {
  it("lists partner lots that are not in the shop's stock list yet", async () => {
    openPartnerPos(NOT_GOLDEN_COAST);
    const list = await screen.findByRole("listbox", { name: "Matching inventory items" });
    expect(await within(list).findByRole("option", { name: /Oil 5l/ })).toHaveTextContent("40");
  });

  it("saves to the partner's sales book and shows the stock that is left", async () => {
    let quantity = "40";
    const page = openPartnerPos(NOT_GOLDEN_COAST, {
      api: (api) => {
        api.get("/api/locations/:id/inventory", () => [{ ...RICE, quantity }]);
        api.post("/api/sp/sales", () => {
          quantity = "38";
          return {
            id: 5,
            voucherId: 905,
            totalSalePriceUsd: "60.00",
            saleDate: "2026-06-15",
            customerName: "Walk-in Customer",
            lines: [{ stockItemId: 1, description: "Rice 25kg", qtySold: "2", salePricePerUnit: "30.00" }],
          };
        });
      },
    });
    await sellTwoRice(page);
    await waitFor(() => expect(page.sent("POST", "/api/sp/sales")).toHaveLength(1));
    expect(page.sent("POST", "/api/sp/sales")[0]).toEqual({
      saleDate: "2026-06-15",
      customerName: "Walk-in Customer",
      paymentAccountType: "cash",
      paymentAccountId: CASH_LEDGER.id,
      saleLines: [{ stockItemId: 1, qtySold: "2", salePricePerUnit: "30.000000" }],
    });
    const dialog = await screen.findByRole("alertdialog", { name: "Print Invoice" });
    await page.user.click(within(dialog).getByTestId("button-new-sale-print"));
    const list = screen.getByRole("listbox", { name: "Matching inventory items" });
    await waitFor(() => expect(within(list).getByRole("option", { name: /Rice 25kg/ })).toHaveTextContent("38"));
  });

  it("does not fall back to the partner book when Golden Coast cannot be checked", async () => {
    const page = openPartnerPos(respond(503, { message: "Accounting setup is unavailable" }));
    // The failed readiness read is announced shortly after loading; the refused save then replaces that notice.
    expect(await screen.findByText("Some data could not be loaded")).toBeInTheDocument();
    await sellTwoRice(page);
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText("Accounting setup is unavailable")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("posts a Golden Coast sale through the ordinary sale route for the parent company", async () => {
    const page = openPartnerPos({ isGoldenCoast: true, canPost: true, blockers: [], parentCompanyId: 3 });
    page.api.post("/api/pos/sales", { voucher: { id: 906, voucherNumber: "SALE-906" } });
    await sellTwoRice(page);
    await waitFor(() => expect(page.sent("POST", "/api/pos/sales")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/sales")[0]).toMatchObject({ targetCompanyId: 3, locationId: SHOP.id });
    expect(page.sent("POST", "/api/sp/sales")).toEqual([]);
  });

  it("renews the request when Golden Coast refuses a reused one", async () => {
    const page = openPartnerPos({ isGoldenCoast: true, canPost: true, blockers: [], parentCompanyId: 3 });
    page.api.post(
      "/api/pos/sales",
      respond(409, { code: "POSTING_IDEMPOTENCY_CONFLICT", message: "Different request" })
    );
    await sellTwoRice(page);
    expect(await screen.findByText("Sale request refreshed")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-save-sale"));
    await waitFor(() => expect(page.sent("POST", "/api/pos/sales")).toHaveLength(2));
    const [first, second] = page.sent("POST", "/api/pos/sales") as Array<{ clientSaleId: string }>;
    expect(second.clientSaleId).not.toBe(first.clientSaleId);
  });

  it("names what blocks Golden Coast and keeps Save off", async () => {
    const page = openPartnerPos({
      isGoldenCoast: true,
      canPost: false,
      blockers: ["GC Sales Cash account is missing"],
      parentCompanyId: 3,
    });
    expect(await screen.findByText(/GC Sales Cash account is missing/)).toBeInTheDocument();
    await pickItem(page, 0, "Rice");
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
  });

  it("offers a retry when the partner stock cannot load", async () => {
    let fail = true;
    const page = openPartnerPos(NOT_GOLDEN_COAST, {
      api: (api) => api.get("/api/sp/stock", () => (fail ? respond(500, { message: "SP stock offline" }) : [lot({})])),
    });
    const retry = await screen.findByRole("button", { name: /try again|retry/i });
    fail = false;
    await page.user.click(retry);
    expect(await screen.findByRole("combobox", { name: "Item, line 1" })).toBeInTheDocument();
  });
});
