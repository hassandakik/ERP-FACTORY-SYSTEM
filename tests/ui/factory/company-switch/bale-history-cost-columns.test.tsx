/**
 * The bale product month and all-months lists keep the cost columns (Cost/KG,
 * Cost Price, Sell Price) hidden until Factory access for the selected company
 * has loaded and allows costs, hide them again while a newly selected
 * company's access loads, and re-read the bale list for the new company.
 *
 * Replaces the source-text checks in the old
 * tests/factory-unification-permission-cache-followup.test.ts:
 *   - "conceals bale cost columns until same-company permissions resolve"
 *     (`myAccess?.companyId === selectedCompany?.id`, `hasFactoryAccess === true`,
 *     `hideAllCosts !== true`, the default hidden
 *     `["bale_history_cost_per_kg", "bale_history_total_cost"]`, and the
 *     company-keyed bale-product-history read) for both
 *     FactoryBaleProductAllMonths and FactoryBaleProductMonthDetail.
 */
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FactoryBaleProductAllMonths, FactoryBaleProductMonthDetail } from "@/pages/factory/FactoryBaleProductHistory";
import type { BaleItem } from "@/pages/factory/bale-product-history/types";
import {
  COMPANY_A,
  COMPANY_B,
  fullAccessFor,
  perCompany,
  renderWithCompanySwitch,
  type CompanySwitchOptions,
} from "./companySwitchHarness";

const BASE = "/factory/bale-product-history/7/9/2026";
const API = "/api/factory/bale-product-history/7/9";
const COST_IDS = ["text-cost-per-kg-1", "text-total-cost-1", "text-sell-price-1"];

const bale = (code: string): BaleItem => ({
  id: 1,
  baleCode: code,
  referenceNumber: `REF-${code}`,
  weightKg: "45",
  costPerKg: "1.5",
  totalCost: "67.5",
  status: "IN_STOCK",
  createdAt: "2026-02-03T08:30:00Z",
});

const SCREENS = [
  {
    name: "FactoryBaleProductMonthDetail",
    Screen: FactoryBaleProductMonthDetail,
    route: `${BASE}/2`,
    path: "/factory/bale-product-history/:productId/:locationId/:year/:month",
    endpoint: `${API}/2026/2`,
  },
  {
    name: "FactoryBaleProductAllMonths",
    Screen: FactoryBaleProductAllMonths,
    route: `${BASE}/all`,
    path: "/factory/bale-product-history/:productId/:locationId/:year/all",
    endpoint: `${API}/all-bales`,
  },
] as const;

type Target = (typeof SCREENS)[number];

function open(target: Target, access?: CompanySwitchOptions["access"]) {
  const { Screen, route, path, endpoint } = target;
  return renderWithCompanySwitch(<Screen />, {
    route,
    path,
    access,
    api: (api, server) =>
      api.get(
        endpoint,
        perCompany(server, {
          [COMPANY_A]: { bales: [bale("A-1")], sellingPrice: "90" },
          [COMPANY_B]: { bales: [bale("B-1")], sellingPrice: "95" },
        })
      ),
  });
}

function gatedAccess() {
  const gates = new Map<number, () => void>();
  const waits = new Map<number, Promise<void>>();
  for (const id of [COMPANY_A, COMPANY_B]) waits.set(id, new Promise<void>((resolve) => gates.set(id, resolve)));
  return {
    access: (companyId: number) => async () => {
      await waits.get(companyId);
      return fullAccessFor(companyId);
    },
    open: (companyId: number) => act(async () => gates.get(companyId)?.()),
  };
}

const costsShown = () => COST_IDS.filter((id) => screen.queryByTestId(id) !== null);
const costHeaders = () => screen.queryAllByText(/^(Cost\/KG|Cost Price|Sell Price)$/);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

afterEach(() => cleanup());

describe.each(SCREENS)("$name cost columns", (target) => {
  it("stay hidden until the selected company's access loads, and again after a switch", async () => {
    const gate = gatedAccess();
    const { api, switchCompany } = open(target, gate.access);
    expect(await screen.findAllByText("A-1")).not.toHaveLength(0);
    expect(costsShown()).toEqual([]);
    expect(costHeaders()).toEqual([]);

    await gate.open(COMPANY_A);
    await waitFor(() => expect(costsShown()).toEqual(["text-sell-price-1"]));
    expect(costHeaders().length).toBeGreaterThan(0);
    const reads = api.callsTo("GET", target.endpoint).length;

    switchCompany();
    expect(costsShown()).toEqual([]);
    expect(screen.queryAllByText("A-1")).toEqual([]);
    expect(await screen.findAllByText("B-1")).not.toHaveLength(0);
    expect(api.callsTo("GET", target.endpoint).length).toBeGreaterThan(reads);
    expect(costsShown()).toEqual([]);

    await gate.open(COMPANY_B);
    await waitFor(() => expect(costsShown()).toEqual(["text-sell-price-1"]));
  });

  it.each([
    ["names another company", () => fullAccessFor(999)],
    ["denies Factory access", (companyId: number) => ({ ...fullAccessFor(companyId), hasFactoryAccess: false })],
    ["hides all costs", (companyId: number) => ({ ...fullAccessFor(companyId), hideAllCosts: true })],
  ])("stay hidden when the access answer %s", async (_label, access) => {
    const { api } = open(target, access);
    expect(await screen.findAllByText("A-1")).not.toHaveLength(0);
    await waitFor(() => expect(api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
    await settle();
    expect(costsShown()).toEqual([]);
    expect(costHeaders()).toEqual([]);
  });
});
