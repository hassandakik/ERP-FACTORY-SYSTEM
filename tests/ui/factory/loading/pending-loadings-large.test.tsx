/**
 * Pending Loadings with a full page of loadings (the summary request is capped
 * at 250): typing in the search box must not re-render every card that stays
 * on screen, the list still ends on exactly the matching loadings, the totals
 * keep covering every pending loading, and editing a note still updates its
 * card.
 */
import { defined } from "@shared/defined";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import FactoryPendingLoadings from "@/pages/factory/pendingloadings/FactoryPendingLoadings";
import type { PendingLoad } from "@/pages/factory/pendingloadings/FactoryPendingLoadingsTypes";
import * as priorityScanLoadingControl from "@/pages/factory/pendingloadings/PriorityScanLoadingControl";
import { renderPage } from "../../pageHarness";

const renders = vi.hoisted(() => ({ cards: 0 }));
// A spy on the real module (no vi.mock): each card renders this control once,
// so its render count is the number of card bodies rendered.
vi.spyOn(priorityScanLoadingControl, "PriorityScanLoadingControl").mockImplementation(() => {
  renders.cards++;
  return null;
});

const COUNT = 250;
const loads: PendingLoad[] = Array.from({ length: COUNT }, (_, i) => ({
  id: 1000 + i,
  customerId: i % 25,
  customerName: `Customer ${String(i % 25).padStart(2, "0")}`,
  orderDate: "2026-11-30",
  totalQtyBales: 10 + (i % 5),
  totalWeightKg: "500.5",
  proformaIdUsed: null,
  proformaName: null,
  locationId: 1,
  loadingStartedAt: `2026-11-30T08:${String(i % 60).padStart(2, "0")}:00Z`,
  status: "LOADING",
  containerNotes: i === 7 ? "Gate 7" : null,
}));

function openPending() {
  return renderPage(<FactoryPendingLoadings />, {
    appMode: "factory",
    api: (api) => api.get("/api/factory/customer-orders", loads),
  });
}

beforeEach(() => {
  renders.cards = 0;
});

describe("Pending loadings with 250 loadings", () => {
  it("does not re-render the cards that stay on screen while a search is typed", async () => {
    openPending();
    await screen.findByTestId(`card-load-${1000 + COUNT - 1}`);
    const input = screen.getByLabelText("Search pending loadings");
    // "Customer" matches every loading, so every card stays on screen.
    const before = renders.cards;
    let value = "";
    for (const ch of "Customer") {
      value += ch;
      act(() => {
        fireEvent.change(input, { target: { value } });
      });
    }
    expect(input).toHaveValue("Customer");
    expect(document.querySelectorAll('[data-testid^="card-load-"]')).toHaveLength(COUNT);
    expect(renders.cards - before).toBe(0);
  });

  it("ends on exactly the matching loadings and keeps the totals over every loading", async () => {
    const page = openPending();
    await screen.findByTestId(`card-load-${1000 + COUNT - 1}`);
    await page.user.type(screen.getByLabelText("Search pending loadings"), "customer 03");
    await waitFor(() => expect(document.querySelectorAll('[data-testid^="card-load-"]')).toHaveLength(COUNT / 25));
    for (const card of document.querySelectorAll('[data-testid^="card-load-"]')) {
      expect(
        Number(
          defined(card.getAttribute("data-testid"), "card.getAttribute('data-testid')").slice("card-load-".length)
        ) % 25
      ).toBe(3);
    }
    // Summary totals are over all pending loadings, not just the matches.
    const totalBales = loads.reduce((s, l) => s + l.totalQtyBales, 0);
    expect(screen.getByText(totalBales.toLocaleString("en-US"))).toBeInTheDocument();

    await page.user.clear(screen.getByLabelText("Search pending loadings"));
    await page.user.type(screen.getByLabelText("Search pending loadings"), "gate 7");
    await waitFor(() => expect(document.querySelectorAll('[data-testid^="card-load-"]')).toHaveLength(1));
    expect(screen.getByTestId("card-load-1007")).toBeInTheDocument();
  });

  it("still updates a memoised card when its note is being edited", async () => {
    const page = openPending();
    const card = await screen.findByTestId("card-load-1010");
    await page.user.click(within(card).getByRole("button", { name: /edit note|add note/i }));
    const box = screen.getByRole("textbox", { name: "Note for loading 1010" });
    await page.user.type(box, "Seal 55");
    expect(box).toHaveValue("Seal 55");
  });
});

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

describe("Pending loadings mount on a long page", () => {
  beforeEach(() => vi.stubGlobal("IntersectionObserver", OffscreenIntersectionObserver));
  afterEach(() => vi.unstubAllGlobals());

  it("mounts only the nearby customer groups, whole, and Show all mounts every card", async () => {
    const page = openPending();
    await screen.findAllByTestId(/^card-load-/);
    const cards = () => document.querySelectorAll('[data-testid^="card-load-"]');
    expect(cards().length).toBeLessThan(COUNT);
    expect(renders.cards).toBeLessThan(COUNT);
    // Each mounted customer group shows all ten of its loadings.
    const groups = document.querySelectorAll('[data-testid^="card-group-"]');
    expect(groups.length).toBeGreaterThan(0);
    expect(cards()).toHaveLength(groups.length * 10);
    // Totals still cover every pending loading.
    const totalBales = loads.reduce((s, l) => s + l.totalQtyBales, 0);
    expect(screen.getByText(totalBales.toLocaleString("en-US"))).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: /^Show all \d+ rows$/ }));
    expect(cards()).toHaveLength(COUNT);
  });
});
