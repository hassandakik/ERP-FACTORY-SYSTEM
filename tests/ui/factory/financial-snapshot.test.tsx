/** The Factory financial snapshot: headline figures, and the accounts people pin to its cards. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import FactoryFinancialSnapshot from "@/pages/factory/factoryfinancialsnapshot/FactoryFinancialSnapshot";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const PINNED = "/api/snapshot-pinned-accounts";
const line = (name: string, value: number, extra: object = {}) => ({
  name,
  value,
  code: "",
  category: "Asset",
  ...extra,
});
const NET = {
  asOf: "2026-02-28",
  rawMaterialValue: 5000,
  balanceOnTableValue: 750,
  supplierLiabilities: 900,
  supplierOverpayments: 40,
  forUs: {
    total: 0,
    accounts: [
      line("Main Cash", 1200, { id: 11, code: "CASH" }),
      line("Factory Worker Advances", 310, { code: "WORKER_ADVANCES" }),
      line("Prepaid Rent", 60, { code: "PREPAID_RENT", category: "Prepaid Rent" }),
      line("Kano Traders", 480, { category: "Customer", code: "CUSTOMER_DR" }),
      line("Lagos Stores", 520, { category: "Customer", code: "CUSTOMER_DR" }),
      line("Over Paid Ltd", 40, { category: "Supplier Overpayments", code: "SUPPLIER_OVERPAID" }),
    ],
  },
  onUs: {
    total: 0,
    accounts: [
      line("Samir", 200, { id: 12, code: "AGT", category: "Agent" }),
      line("Samir", 700, { category: "Supplier", code: "SUPPLIER" }),
      line("Atlas", 200, {
        category: "Supplier",
        code: "SUPPLIER",
        breakdown: [{ label: "Pool", native: "€180", usd: 200 }],
      }),
      line("Red Sea Freight", 90, { id: 13, code: "FRT", category: "Liability" }),
    ],
  },
};
const pin = (accountId: string, accountName: string) => ({ id: 1, accountId, accountType: "ledger", accountName });

function open(options: RenderPageOptions = {}) {
  return renderPage(<FactoryFinancialSnapshot />, {
    appMode: "factory",
    route: "/factory/financial-snapshot",
    ...options,
    api: (api) => {
      api.get("/api/factory/financial-snapshot", { baleWeightTotal: 12500, baleCount: 310, baleValueTotal: 1 });
      api.get("/api/factory/net-position", NET);
      api.get("/api/agent-accounts", []);
      api.get("/api/freight-accounts", []);
      api.get(`${PINNED}/cashbank`, []);
      api.get(`${PINNED}/advance`, []);
      options.api?.(api);
    },
  });
}
const card = (key: string) => within(screen.getByTestId(`kpi-card-${key}`));

describe("factory financial snapshot", () => {
  it("shows the headline figures and who is behind each balance", async () => {
    const page = open();
    expect(await screen.findByTestId("value-supplier")).toHaveTextContent("$900.00");
    expect(screen.getByTestId("value-raw-material-value")).toHaveTextContent("$5,000.00");
    expect(screen.getByTestId("value-mix-batches-on-tables")).toHaveTextContent("$750.00");
    expect(screen.getByTestId("value-bale-stock-weight")).toHaveTextContent("12,500 kg");
    expect(card("supplier").getByText(/\$40\.00 overpaid \(recoverable\)/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-expand-supplier"));
    expect(card("supplier").getByText("€180 ≈ $200.00")).toBeInTheDocument();
    expect(card("supplier").getByText("(overpaid)")).toBeInTheDocument();
    expect(screen.getByTestId("value-customer")).toHaveTextContent("$1,000.00");
    await page.user.click(screen.getByTestId("button-expand-customer"));
    expect(
      card("customer")
        .getAllByText(/Kano|Lagos/)
        .map((name) => name.textContent)
    ).toEqual(["Lagos Stores", "Kano Traders"]);
  });

  it("counts only the pinned account, not a supplier with the same name", async () => {
    const page = open({
      api: (api) => {
        api.get("/api/agent-accounts", [pin("ledger-12", "Samir")]);
        api.get("/api/freight-accounts", [pin("ledger-13", "Red Sea Freight"), pin("ledger-99", "Settled Embassy")]);
      },
    });
    expect(await screen.findByTestId("value-agent")).toHaveTextContent("$200.00");
    expect(card("agent").getByText("1 account · Net payable")).toBeInTheDocument();
    // A settled account stays on its card, so it can still be taken off.
    await page.user.click(screen.getByTestId("button-expand-freight"));
    expect(within(screen.getByTestId("row-freight-ledger-99")).getByText("$0.00")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-expand-agent"));
    await page.user.click(card("agent").getByRole("button", { name: /Samir/ }));
    expect(page.path()).toContain("/factory/accounts");
  });

  it("pins a line that has no account number and leaves the others in the list", async () => {
    const saved: object[] = [];
    const page = open({
      api: (api) => {
        api.get(`${PINNED}/advance`, () => saved);
        api.post(`${PINNED}/advance`, ({ body }) => {
          saved.push({ id: 5, ...(body as object) });
          return {};
        });
        api.delete(/snapshot-pinned-accounts\/advance\//, () => {
          saved.length = 0;
          return {};
        });
      },
    });
    await page.user.click(await screen.findByTestId("button-expand-advance"));
    expect(screen.getByText("Click + to add advance accounts")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-add-advance-account"));
    const picker = within(await screen.findByRole("dialog", { name: "Add Advance Account" }));
    await page.user.type(picker.getByRole("searchbox"), "nothing like this");
    expect(picker.getByText("No accounts match your search")).toBeInTheDocument();
    await page.user.clear(picker.getByRole("searchbox"));
    await page.user.type(picker.getByRole("searchbox"), "worker_adv");
    await page.user.click(picker.getByRole("button", { name: /Factory Worker Advances/ }));
    await waitFor(() => expect(screen.getByTestId("value-advance")).toHaveTextContent("$310.00"));
    expect(card("advance").getByRole("button", { name: /^Factory Worker Advances/ })).toBeDisabled();
    await page.user.click(screen.getByTestId("button-add-advance-account"));
    const again = within(await screen.findByRole("dialog"));
    expect(again.queryByText("Factory Worker Advances")).toBeNull();
    expect(again.getByText("Prepaid Rent")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await page.user.click(card("advance").getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Click + to add advance accounts")).toBeInTheDocument();
  });

  it.each([
    ["agent", "/api/agent-accounts", "Agent"],
    ["freight", "/api/freight-accounts", "Freight / Embassy"],
    ["cashbank", `${PINNED}/cashbank`, "Cash & Bank"],
  ])("adds an account to the %s card, and says when it is refused", async (key, path, label) => {
    let answer: object = respond(400, { message: "Not today" });
    const page = open({ api: (api) => api.post(path, () => answer) });
    await page.user.click(await screen.findByTestId(`button-expand-${key}`));
    for (const refused of [true, false]) {
      await page.user.click(screen.getByTestId(`button-add-${key}-account`));
      const picker = within(await screen.findByRole("dialog", { name: `Add ${label} Account` }));
      await page.user.click(picker.getByRole("button", { name: /Main Cash/ }));
      if (refused) expect(await screen.findByText("Not today")).toBeInTheDocument();
      answer = {};
    }
    await waitFor(() => expect(page.sent("POST", path)).toHaveLength(2));
    expect(page.sent("POST", path)[1]).toMatchObject({ accountId: "ledger-11", accountName: "Main Cash" });
  });

  it("says when an account could not be removed", async () => {
    const page = open({
      api: (api) => {
        api.get(`${PINNED}/cashbank`, [pin("ledger-11", "Main Cash")]);
        api.delete(/snapshot-pinned-accounts/, respond(403, { message: "Read only" }));
      },
    });
    expect(await screen.findByTestId("value-cashbank")).toHaveTextContent("$1,200.00");
    await page.user.click(screen.getByTestId("button-expand-cashbank"));
    await page.user.click(card("cashbank").getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Read only")).toBeInTheDocument();
  });

  it("says so when figures cannot be loaded, and tries again", async () => {
    let up = false;
    const page = open({
      api: (api) => api.get("/api/factory/net-position", () => (up ? NET : respond(500, { message: "down" }))),
    });
    await screen.findByText("Part of the snapshot could not be loaded");
    up = true;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("value-supplier")).toHaveTextContent("$900.00");
    expect(screen.queryByText("Part of the snapshot could not be loaded")).toBeNull();
  });
});
