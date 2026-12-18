/**
 * V5 Create Proforma rows: the stock toolbar when nothing needs filtering,
 * a fully promised article, switching a line back to per-bale pricing and
 * keyboard movement at the ends of the quantity column, and how a row shows
 * a quantity error or an article with no physical count.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import { CreateProformaV5DrawerSectionContent } from "@/pages/factory/stock-allocation-v5-proforma/CreateProformaV5DrawerSectionContent";
import type { BaleProduct } from "@/pages/factory/createproformav5drawer/types";
import { ROWS, openCreate } from "./v5ProformaPage";

const [ALPHA, BETA] = ROWS;

describe("V5 Create Proforma rows", () => {
  it("still offers catalogue prices when no row needs a stock filter", async () => {
    openCreate({ rows: [ALPHA, BETA] });
    await screen.findByTestId("row-v5-create-A1");

    expect(await screen.findByTestId("button-v5-apply-sell-price")).toBeEnabled();
    expect(screen.queryByTestId("button-v5-toggle-zero")).toBeNull();
    expect(screen.queryByTestId("button-v5-hide-non-positive")).toBeNull();
    expect(screen.queryByTestId("button-v5-show-negative-only")).toBeNull();
  });

  it("shows a fully promised article's balance as zero, without a plus sign or warning", async () => {
    openCreate({ rows: [ALPHA, { ...BETA, articleCode: "C5", productName: "Cee Bales", freeToPromise: 0 }] });
    const row = await screen.findByTestId("row-v5-create-C5");

    const balance = within(row).getAllByRole("cell")[3];
    expect(balance).toHaveTextContent(/^0$/);
    expect(balance).toHaveClass("text-muted-foreground");
    expect(within(screen.getByTestId("row-v5-create-A1")).getAllByRole("cell")[3]).toHaveTextContent("+15");
  });

  it("switches a per-kg line back to a per-bale price", async () => {
    const page = openCreate({ rows: [ALPHA, BETA] });
    await screen.findByTestId("row-v5-create-B2");
    await page.user.click(screen.getByTestId("button-v5-mode-kg-B2"));
    expect(screen.getByTestId("input-v5-kgprice-B2")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-v5-mode-bale-B2"));
    expect(screen.queryByTestId("input-v5-kgprice-B2")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("input-v5-price-B2")).toHaveValue("55"));
  });

  it("keeps focus on the first and last quantity when arrowing past either end", async () => {
    const page = openCreate({ rows: [ALPHA, BETA] });
    await screen.findByTestId("row-v5-create-B2");
    const first = screen.getByTestId("input-v5-qty-A1");
    const last = screen.getByTestId("input-v5-qty-B2");

    await page.user.click(first);
    await page.user.keyboard("{ArrowUp}");
    expect(first).toHaveFocus();
    await page.user.keyboard("{ArrowDown}");
    expect(last).toHaveFocus();
    await page.user.keyboard("{ArrowDown}");
    expect(last).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(first).toHaveFocus();
    await page.user.keyboard("{Escape}");
    expect(first).not.toHaveFocus();
  });
});

describe("V5 Create Proforma row body", () => {
  type RowProps = Parameters<typeof CreateProformaV5DrawerSectionContent>[0];

  function renderRows(overrides: Partial<RowProps>) {
    const props: RowProps = {
      errors: {},
      handleQtyChange: vi.fn(),
      handleQtyKeyDown: vi.fn(),
      kgPrices: {},
      map: new Map<string, BaleProduct>(),
      n: 0,
      pricingModes: {},
      qtyRefs: { current: [] },
      quantities: {},
      sellingPrices: {},
      sendToLoading: false,
      setKgPrices: vi.fn(),
      setPricingModes: vi.fn(),
      setSellingPrices: vi.fn(),
      visibleRows: [{ ...ALPHA, currentStock: 1 }],
      ...overrides,
    };
    return render(
      <table>
        <CreateProformaV5DrawerSectionContent {...props} />
      </table>
    );
  }

  it("shows a row's quantity error in place of its shortage hint", () => {
    renderRows({ quantities: { A1: "5" }, errors: { qty_A1: "Must be a number" } });
    const row = screen.getByTestId("row-v5-create-A1");

    expect(within(row).getByText("Must be a number")).toBeInTheDocument();
    expect(within(row).queryByText(/short/)).toBeNull();
    expect(screen.getByTestId("input-v5-qty-A1")).toHaveClass("border-destructive");
    expect(screen.getByTestId("input-v5-qty-A1")).not.toHaveClass("border-warning");
  });

  it("treats an article without a physical count as having no stock", () => {
    renderRows({ visibleRows: [{ ...ALPHA, currentStock: undefined }], quantities: { A1: "2" } });
    const row = screen.getByTestId("row-v5-create-A1");

    expect(within(row).getAllByRole("cell")[2]).toHaveTextContent(/^0$/);
    expect(within(row).getByText("short 2")).toBeInTheDocument();
  });
});
