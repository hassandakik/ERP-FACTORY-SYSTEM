/**
 * Location Inventory with a large location: only the layout on screen is
 * mounted, rows mount in nearby chunks as the page scrolls, the last row stays
 * reachable, and Print copies every row (react-to-print clones the table into
 * its own document, so off-screen chunks must be mounted before the copy).
 */
import { screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { openLocations } from "./locationFixtures";
import { emulateViewport } from "../../viewport";

const ROWS = 1200;

const printJob = vi.hoisted(() => ({ rowsCopied: -1, cardsCopied: -1 }));
// The real react-to-print copies the print content with cloneNode before it
// writes the copy into its print frame. Record what each copy holds.
const cloneNode = Node.prototype.cloneNode;
vi.spyOn(Node.prototype, "cloneNode").mockImplementation(function (this: Node, deep?: boolean) {
  const copy = cloneNode.call(this, deep);
  if (deep && copy instanceof HTMLElement) {
    const rows = copy.querySelectorAll('[data-testid^="row-product-"]').length;
    if (rows > printJob.rowsCopied) {
      printJob.rowsCopied = rows;
      printJob.cardsCopied = copy.querySelectorAll('[data-testid^="card-product-"]').length;
    }
  }
  return copy;
});

/**
 * A browser where only the first screenful intersects (the chunk already
 * rendered at mount); jsdom has no IntersectionObserver.
 */
class OffscreenIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "0px";
  readonly scrollMargin = "0px";
  readonly thresholds: readonly number[] = [];
  constructor(private callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback(
      [
        {
          isIntersecting: target.hasAttribute("data-rendered"),
          target,
          boundingClientRect: { height: 0 },
        } as IntersectionObserverEntry,
      ],
      this
    );
  }
  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

const inventory = Array.from({ length: ROWS }, (_, i) => ({
  productId: 1000 + i,
  productName: `Product ${String(i).padStart(4, "0")}`,
  articleCode: `AR-${String(i).padStart(4, "0")}`,
  categoryId: 10,
  category: "Tops",
  baleCount: 3,
  loadingCount: 0,
  totalWeight: 150,
  totalCost: 30,
  productionPrice: 10,
  sellingPrice: "12",
}));

async function openLargeLocation() {
  const page = openLocations({
    api: (api) => {
      api.get("/api/factory/location-inventory/11", inventory);
      api.get("/api/factory/location-inventory/11/available", inventory);
    },
  });
  await page.user.click(await screen.findByTestId("row-location-11"));
  return page;
}

const mounted = (prefix: string) => document.querySelectorAll(`[data-testid^="${prefix}"]`).length;

beforeEach(() => {
  printJob.rowsCopied = -1;
  printJob.cardsCopied = -1;
  vi.stubGlobal("IntersectionObserver", OffscreenIntersectionObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Location inventory with 1,200 products", () => {
  it("mounts the first desktop rows only, reaches the last row and prints every row", async () => {
    const page = await openLargeLocation();
    await screen.findByTestId("row-product-1000");
    expect(mounted("row-product-")).toBe(40);
    expect(mounted("card-product-")).toBe(0);
    // Totals still cover every product, not just the mounted rows.
    expect(document.querySelector("tfoot")).toHaveTextContent(`Total (${ROWS} products)3,600$ 43,200$ 36,000180,000`);

    await page.user.click(screen.getByTestId("button-print"));
    await waitFor(() => expect(printJob.rowsCopied).toBe(ROWS));
    // react-to-print finishes asynchronously; the page then returns to its chunk.
    await waitFor(() => expect(mounted("row-product-")).toBe(40));

    await page.user.click(screen.getByRole("button", { name: `Show all ${ROWS} rows` }));
    expect(mounted("row-product-")).toBe(ROWS);
    expect(screen.getByTestId(`row-product-${1000 + ROWS - 1}`)).toHaveTextContent("Product 1199");
    await page.user.click(screen.getByRole("button", { name: "Show nearby rows" }));
    expect(mounted("row-product-")).toBe(40);
  }, 60_000);

  it("mounts only phone cards on a phone and prints the complete table", async () => {
    emulateViewport(390);
    const page = await openLargeLocation();
    await screen.findByTestId("card-product-1000");
    expect(mounted("card-product-")).toBe(40);
    expect(mounted("row-product-")).toBe(0);
    expect(screen.getByTestId("text-product-totals")).toHaveTextContent(`Total (${ROWS} products, 3,600 bales)`);

    await page.user.click(screen.getByTestId("button-print"));
    await waitFor(() => expect(printJob.rowsCopied).toBe(ROWS));
    expect(printJob.cardsCopied).toBe(0);
    // Back to the phone cards after printing.
    await waitFor(() => expect(mounted("row-product-")).toBe(0));
    expect(mounted("card-product-")).toBe(40);

    await page.user.click(screen.getByRole("button", { name: `Show all ${ROWS} rows` }));
    expect(screen.getByTestId(`card-product-${1000 + ROWS - 1}`)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Show nearby rows" }));
  }, 60_000);
});
