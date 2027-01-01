/**
 * Accounts Overview with a saved display layout: ledgers filed under display
 * groups show a signed group total, expand to their members, and an Admin can
 * re-order them, which saves the shared layout.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import Accounts from "@/pages/accounts/AccountsLegacy";
import { account, accountsApi } from "./accountsFixtures";

const LAYOUT_URL = "/api/accounts/display-layout";
const ACCOUNTS = [
  account("ledger", 3, "Cash in Hand", 400, "Dr"),
  account("ledger", 12, "Airtel Float", 150, "Cr"),
  account("ledger", 20, "Petty Cash", 50, "Dr"),
  account("ledger", 21, "Mobile Wallet", 70, "Dr"),
  account("customer", 7, "Diallo Trading", 90, "Dr"),
];
const NODES = [
  { key: "group:kaz", type: "group", name: "KAZEMBE", parentKey: null, order: 0 },
  { key: "ledger:3", type: "ledger", name: null, parentKey: "group:kaz", order: 0 },
  { key: "ledger:12", type: "ledger", name: null, parentKey: "group:kaz", order: 1 },
  { key: "ledger:20", type: "ledger", name: null, parentKey: null, order: 1 },
  { key: "ledger:21", type: "ledger", name: null, parentKey: null, order: 2 },
];

function open(api?: RenderPageOptions["api"], role = "Admin") {
  return renderPage(<Accounts />, {
    route: "/accounts",
    role,
    api: (a) => {
      accountsApi(a, ACCOUNTS);
      let saved = { nodes: NODES };
      a.get(LAYOUT_URL, () => saved);
      a.put(LAYOUT_URL, ({ body }: { body: unknown }) => (saved = body as typeof saved));
      api?.(a);
    },
  });
}
const rows = () => screen.getAllByTestId(/^row-account-/).map((r) => r.getAttribute("data-testid"));

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("Accounts Overview display groups", () => {
  it("shows a group's signed total (400 Dr − 150 Cr) and keeps unfiled accounts after the layout", async () => {
    open();
    const group = await screen.findByTestId("row-account-display:group:kaz");
    expect(group).toHaveTextContent("KAZEMBE");
    expect(group).toHaveTextContent("$ 250Dr");
    expect(rows()).toEqual([
      "row-account-display:group:kaz",
      "row-account-ledger-20",
      "row-account-ledger-21",
      "row-account-customer-7",
    ]);
  });

  it("expands a group to its members in layout order", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("row-account-display:group:kaz"));
    expect(screen.getByTestId("row-account-ledger-3")).toHaveTextContent("Cash in Hand#3Debit$ 400Dr");
    expect(screen.getByTestId("row-account-ledger-12")).toHaveTextContent("Airtel Float#12Credit$ 150Cr");
    expect(rows().slice(0, 3)).toEqual([
      "row-account-display:group:kaz",
      "row-account-ledger-3",
      "row-account-ledger-12",
    ]);
  });

  it("swaps two accounts and saves the shared layout", async () => {
    const page = open();
    await screen.findByTestId("row-account-ledger-20");
    await page.user.click(screen.getByTestId("button-arrange-accounts"));
    expect(screen.getByRole("button", { name: "Move Petty Cash up" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Move Petty Cash down" }));
    await waitFor(() => expect(page.sent("PUT", LAYOUT_URL)).toHaveLength(1));
    const nodes = (page.sent("PUT", LAYOUT_URL)[0] as { nodes: typeof NODES }).nodes;
    expect(
      defined(
        nodes.find((n) => n.key === "ledger:20"),
        "nodes.find((n) => n.key === 'ledger:20')"
      ).order
    ).toBe(2);
    expect(
      defined(
        nodes.find((n) => n.key === "ledger:21"),
        "nodes.find((n) => n.key === 'ledger:21')"
      ).order
    ).toBe(1);
    await waitFor(() => expect(rows().slice(1, 3)).toEqual(["row-account-ledger-21", "row-account-ledger-20"]));
  });

  it("moves an account up and saves the shared layout", async () => {
    const page = open();
    await screen.findByTestId("row-account-ledger-21");
    await page.user.click(screen.getByTestId("button-arrange-accounts"));
    expect(screen.getByRole("button", { name: "Move Mobile Wallet down" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Move Mobile Wallet up" }));
    await waitFor(() => expect(page.sent("PUT", LAYOUT_URL)).toHaveLength(1));
    const nodes = (page.sent("PUT", LAYOUT_URL)[0] as { nodes: typeof NODES }).nodes;
    expect(
      defined(
        nodes.find((n) => n.key === "ledger:21"),
        "nodes.find((n) => n.key === 'ledger:21')"
      ).order
    ).toBe(1);
    expect(
      defined(
        nodes.find((n) => n.key === "ledger:20"),
        "nodes.find((n) => n.key === 'ledger:20')"
      ).order
    ).toBe(2);
  });

  it("restores the order when the save fails", async () => {
    const page = open((a) => a.put(LAYOUT_URL, respond(500, { message: "Layout store down" })));
    await screen.findByTestId("row-account-ledger-20");
    await page.user.click(screen.getByTestId("button-arrange-accounts"));
    await page.user.click(screen.getByRole("button", { name: "Move Petty Cash down" }));
    expect(await screen.findByText("Account order was not saved")).toBeInTheDocument();
    expect(rows().slice(1, 3)).toEqual(["row-account-ledger-20", "row-account-ledger-21"]);
  });

  it("does not let a view-only user arrange accounts", async () => {
    open(undefined, "View Only");
    await screen.findByTestId("row-account-display:group:kaz");
    expect(screen.queryByTestId("button-arrange-accounts")).toBeNull();
  });
});
