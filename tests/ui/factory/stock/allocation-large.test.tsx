/**
 * Stock Allocation V5 with a long allocation: the desktop table and the phone
 * cards are never both mounted, all rows are mounted, the last article
 * stays reachable and expandable, and a focused-proforma link keeps every row
 * mounted so it can scroll to its target.
 */
import { screen, within } from "@testing-library/react";
import { vi } from "vitest";
import type { V5Row } from "@/pages/factory/factorystockallocationv5/types";
import { openAllocation } from "./allocationFixtures";
import { emulateViewport } from "../../viewport";

const COUNT = 300;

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

const rows: V5Row[] = Array.from({ length: COUNT }, (_, i) => ({
  articleCode: `A${String(i).padStart(4, "0")}`,
  productName: `Article ${String(i).padStart(4, "0")}`,
  categoryName: "Cotton",
  stockAvailable: 20,
  expectedToLoad: 12,
  totalLoaded: 5,
  freeToPromise: 8,
  totalKg: 1000,
  proformaDetails: [
    {
      proformaId: 100 + (i % 3),
      proformaName: `PF ${i % 3}`,
      customerId: 5,
      customerName: "Acme",
      lineQty: 12,
      containerCount: 1,
      totalExpected: 12,
      containers: [
        { orderId: 500 + i, containerName: `CT-${i}`, status: "DRAFT", expectedQty: 6, loadedQty: 0, remainingQty: 6 },
      ],
    },
  ],
}));

const count = (prefix: string) => document.querySelectorAll(`[data-testid^="${prefix}"]`).length;
const last = rows[COUNT - 1].articleCode;

beforeEach(() => vi.stubGlobal("IntersectionObserver", OffscreenIntersectionObserver));
afterEach(() => vi.unstubAllGlobals());

describe("Stock allocation V5 with 300 articles", () => {
  it("mounts every desktop row and still expands the last article", async () => {
    const page = openAllocation({ rows });
    await screen.findByTestId("row-v5-A0000");
    expect(count("row-v5-")).toBe(COUNT);
    expect(screen.queryByTestId("v5-mobile-list")).toBeNull();

    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    const lastRow = screen.getByTestId(`row-v5-${last}`);
    await page.user.click(within(lastRow).getByRole("button", { name: "View details" }));
    expect(lastRow.nextElementSibling).toHaveTextContent("PF 2");
    expect(lastRow.nextElementSibling).toHaveTextContent("CT-299");
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
  });

  it("mounts only the phone cards on a phone", async () => {
    emulateViewport(390);
    openAllocation({ rows });
    await screen.findByTestId("v5-mobile-list");
    expect(count("row-v5-")).toBe(0);
    expect(count("card-v5-mobile-")).toBe(COUNT);
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    expect(screen.getByTestId(`card-v5-mobile-${last}`)).toHaveTextContent("Article 0299");
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
  });

  it("keeps every row mounted for a focused proforma link", async () => {
    openAllocation({ rows, route: "/factory/stock-allocation-v5?proformaId=102" });
    await screen.findByTestId("row-v5-A0000");
    expect(count("row-v5-")).toBe(COUNT);
  });
});
