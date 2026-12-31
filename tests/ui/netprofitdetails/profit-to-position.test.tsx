/**
 * "How profit connects to Net Position": whichever adjustments a company has,
 * the lines between the operating profit and the Net Position must add up to it.
 */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LIVE_COMPANY_RULES } from "../../helpers/companyRulesFixture";
import { respond, type RenderPageOptions } from "../pageHarness";
import { openNetPosition, reconciliation, report, REPORT } from "./netPositionPage";

const kinshasaBasis = { stock: 500, accounts: 40, landed: 650, controls: 12, imbalance: 3 };
const lubumbashiBasis = {
  stock: 500,
  accounts: 40,
  landed: 650,
  controls: 12,
  imbalance: 3,
  income: 1010,
  capital: 5,
  transfers: 1,
  excludedGc: 0,
  missingLedger: 2,
  unassigned: 4,
  worker: 6,
  rent: 7,
};
const amount = (text: string) => Number(text.replace(/[^\d.-]/g, ""));

async function openComparison(id: number, options: RenderPageOptions = {}) {
  const page = openNetPosition({
    company: { id, name: "Branch", specialRules: LIVE_COMPANY_RULES[id] ?? {} },
    ...options,
  });
  await screen.findByText("Main stock");
  // The stock differences among the accounts fold away too; the comparison is the other one.
  const details = screen
    .getAllByRole("group")
    .find((group) => group.matches("details") && group.dataset.testid !== "erp-inventory-shortage-ledger");
  if (!details) throw new Error("No comparison is offered");
  await page.user.click(within(details).getAllByText(/./)[0]);
  return page;
}
const section = () => screen.findByRole("region", { name: "How profit connects to Net Position" });
function lines(region: HTMLElement): Array<[string, number]> {
  const list = region.querySelector("dl");
  return Array.from(list?.children ?? []).map((row) => [
    row.querySelector("dt")?.textContent ?? "",
    amount(row.querySelector("dd")?.textContent ?? ""),
  ]);
}

describe("the lines add up to the Net Position", () => {
  it.each([
    { id: 8, company: "Kinshasa", data: report({ erpReconciliation: reconciliation({ kinshasaBasis }) }) },
    { id: 8, company: "Kinshasa without records", data: report({ erpReconciliation: reconciliation() }) },
    { id: 9, company: "Mali", data: report({ maliLedgerBasis: 120 }) },
    { id: 9, company: "Mali without a ledger basis", data: report() },
    { id: 17, company: "Jnah", data: report() },
    { id: 19, company: "Zambia", data: report() },
    {
      id: 7,
      company: "Beira",
      data: report({
        beiraReconciliationBasis: { opening: 90, purchaseAndDutyCost: 640, supplierReclassification: 30 },
      }),
    },
    { id: 1, company: "Lubumbashi", data: report({ erpReconciliation: reconciliation({ lubumbashiBasis }) }) },
    { id: 1, company: "Lubumbashi without records", data: report() },
  ])("for $company", async ({ id, data }) => {
    await openComparison(id, { api: (api) => api.get(REPORT, data) });
    const rows = lines(await section());
    const total = rows.at(-1);
    expect(total).toEqual(["Net Position balance", 850]);
    expect(rows[0][0]).toBe("Profit after indirect expenses");
    const sum = rows.slice(0, -1).reduce((all, [, value]) => all + value, 0);
    expect(sum).toBeCloseTo(850, 2);
  });
});

describe("what the comparison says", () => {
  it("shows one signed difference for a company with no known adjustments", async () => {
    await openComparison(30);
    const region = await section();
    expect(lines(region)).toEqual([
      ["Profit after indirect expenses", 330],
      ["Difference between the reports", 520],
      ["Net Position balance", 850],
    ]);
    expect(region).toHaveTextContent("Stock mixing already reflected in inventory");
    expect(region).toHaveTextContent("Other amounts still to break down");
    expect(region).toHaveTextContent(/What we have · Inventory.*700/);
    expect(region).toHaveTextContent(/What we owe · Suppliers.*250/);
  });

  it("names Mali's posted exchange result instead of adding it again", async () => {
    await openComparison(9);
    expect((await screen.findByText("FX loss already included in indirect expenses")).parentElement).toHaveTextContent(
      "$ 2"
    );
  });

  it("says when the expenses or the sales profit cannot be read", async () => {
    await openComparison(30, {
      api: (api) => api.get("/api/reports/net-profit-statement/indirect-expenses", respond(400, { message: "no" })),
    });
    expect(await screen.findByText("Indirect expenses are unavailable for this period.")).toBeInTheDocument();
  });

  it("says when the sales profit cannot be read", async () => {
    await openComparison(30, { api: (api) => api.get("/api/sales-report/summary", respond(400, { message: "no" })) });
    expect(await screen.findByText("Sales cost profit is unavailable for this period.")).toBeInTheDocument();
  });
});
