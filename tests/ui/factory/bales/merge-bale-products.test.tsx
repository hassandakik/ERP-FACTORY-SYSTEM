/**
 * Merge Bale Products: pick two or more products, choose the one to keep,
 * review the bales that will move, and merge with the exact request; load
 * failures offer a retry and an empty search says so.
 */
import { screen, waitFor, within } from "@testing-library/react";
import MergeBaleProducts from "@/pages/factory/merge-bale-products/MergeBaleProducts";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const STATS = "/api/factory/bale-products/merge-stats";
const MERGE = "/api/factory/bale-products/merge";

const products = [
  {
    id: 1,
    code: "P1",
    articleCode: "HMD-101",
    name: "LADY DRESS",
    nameAr: null,
    active: true,
    totalBales: "12",
    inStockBales: "5",
  },
  {
    id: 2,
    code: "P2",
    articleCode: null,
    name: "LADY DRESS OLD",
    nameAr: null,
    active: false,
    totalBales: "7",
    inStockBales: "",
  },
  {
    id: 3,
    code: "P3",
    articleCode: "HMD-103",
    name: "LADIES DRESS",
    nameAr: null,
    active: true,
    totalBales: "4",
    inStockBales: "2",
  },
  {
    id: 4,
    code: "P4",
    articleCode: "HMD-400",
    name: "MEN SHIRT",
    nameAr: null,
    active: true,
    totalBales: "9",
    inStockBales: "9",
  },
];

function open(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(<MergeBaleProducts />, {
    appMode: "factory",
    route: "/factory/merge-bale-products",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get(STATS, products);
      api?.(fake);
    },
  });
}

const ids: Record<string, number> = { "LADY DRESS": 1, "LADY DRESS OLD": 2, "LADIES DRESS": 3, "MEN SHIRT": 4 };
const pick = (name: string) => within(screen.getByTestId(`checkbox-merge-${ids[name]}`)).getByRole("checkbox");

describe("Merge bale products", () => {
  it("merges the selected products into the chosen primary", async () => {
    const page = open({
      api: (api) => api.post(MERGE, { movedBales: 11, mergedProducts: 2, targetName: "LADY DRESS" }),
    });
    await screen.findByText("MEN SHIRT");
    await page.user.click(pick("LADY DRESS"));
    expect(screen.getByTestId("button-merge-next")).toBeDisabled();
    await page.user.click(pick("LADY DRESS OLD"));
    await page.user.click(pick("LADIES DRESS"));
    expect(screen.getByText("Choose which to keep as primary (3 selected):")).toBeInTheDocument();
    expect(screen.getByText("Pick which product to keep as primary above.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("radio-merge-target-1"));
    await page.user.click(screen.getByTestId("button-merge-next"));

    expect(await screen.findByText("Merging into primary (2 products)")).toBeInTheDocument();
    expect(screen.getByText("P1 · HMD-101 · 5 in stock, 12 total bales")).toBeInTheDocument();
    expect(screen.getByText(/bale\(s\) total will move to/)).toHaveTextContent(
      "11 bale(s) total will move to LADY DRESS."
    );
    await page.user.click(screen.getByTestId("button-merge-confirm"));
    await waitFor(() => expect(page.sent("POST", MERGE)).toEqual([{ targetId: 1, sourceIds: [2, 3] }]));
    expect(await screen.findByText("Merge complete")).toBeInTheDocument();
    expect(screen.getByText("Bales reassigned:").parentElement).toHaveTextContent("Bales reassigned: 11");
    await page.user.click(screen.getByTestId("button-merge-again"));
    expect(await screen.findByTestId("button-merge-next")).toBeDisabled();
  });

  it("drops the primary when it is unticked and goes back from the review", async () => {
    const page = open();
    await screen.findByText("MEN SHIRT");
    await page.user.click(pick("LADY DRESS"));
    await page.user.click(pick("MEN SHIRT"));
    await page.user.click(screen.getByTestId("radio-merge-target-4"));
    expect(screen.getByTestId("button-merge-next")).toBeEnabled();
    await page.user.click(pick("MEN SHIRT"));
    expect(screen.getByTestId("button-merge-next")).toBeDisabled();
    await page.user.click(pick("MEN SHIRT"));
    await page.user.click(screen.getByTestId("radio-merge-target-4"));
    await page.user.click(screen.getByTestId("button-merge-next"));
    await page.user.click(await screen.findByTestId("button-merge-back"));
    expect(await screen.findByTestId("button-merge-next")).toBeEnabled();
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused merge and stays on the review", async () => {
    const page = open({
      api: (api) => api.post(MERGE, respond(409, { message: "Products belong to different grades" })),
    });
    await screen.findByText("MEN SHIRT");
    await page.user.click(pick("LADY DRESS"));
    await page.user.click(pick("MEN SHIRT"));
    await page.user.click(screen.getByTestId("radio-merge-target-1"));
    await page.user.click(screen.getByTestId("button-merge-next"));
    await page.user.click(await screen.findByTestId("button-merge-confirm"));
    expect(await screen.findByText("Merge failed")).toBeInTheDocument();
    expect(screen.getByTestId("button-merge-confirm")).toBeInTheDocument();
  });

  it("filters by search and says when nothing matches", async () => {
    const page = open();
    await screen.findByText("MEN SHIRT");
    await page.user.type(screen.getByTestId("input-merge-search"), "HMD-400");
    await waitFor(() => expect(screen.queryByText("LADY DRESS")).not.toBeInTheDocument());
    expect(screen.getByText("MEN SHIRT")).toBeInTheDocument();
    await page.user.clear(screen.getByTestId("input-merge-search"));
    await page.user.type(screen.getByTestId("input-merge-search"), "zzz");
    expect(await screen.findByText("No products match your search.")).toBeInTheDocument();
  });

  it("offers a retry when the products cannot load, and leaves for settings", async () => {
    let calls = 0;
    const page = open({
      api: (api) =>
        api.get(STATS, () => {
          calls += 1;
          return calls <= 2 ? respond(500, { message: "Stats offline" }) : [];
        }),
    });
    expect(await screen.findByText("Stats offline")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("No bale products found for this company.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back" }));
    expect(page.path()).toBe("/factory/settings");
  });
});
