/**
 * Accounts Overview: an Admin drags accounts to file them under a display group
 * or move them out again, and the shared layout is saved with the new parent.
 * Outside arranging, rows are not draggable and drops change nothing.
 */
import { defined } from "@shared/defined";
import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import Accounts from "@/pages/accounts/AccountsLegacy";
import { account, accountsApi } from "./accountsFixtures";

const LAYOUT_URL = "/api/accounts/display-layout";
const ACCOUNTS = [
  account("ledger", 3, "Cash in Hand", 400, "Dr"),
  account("ledger", 12, "Airtel Float", 150, "Cr"),
  account("ledger", 20, "Petty Cash", 50, "Dr"),
  account("ledger", 21, "Mobile Wallet", 70, "Dr"),
];
const NODES = [
  { key: "group:kaz", type: "group", name: "KAZEMBE", parentKey: null, order: 0 },
  { key: "ledger:3", type: "ledger", name: null, parentKey: "group:kaz", order: 0 },
  { key: "ledger:12", type: "ledger", name: null, parentKey: "group:kaz", order: 1 },
  { key: "ledger:20", type: "ledger", name: null, parentKey: null, order: 1 },
  { key: "ledger:21", type: "ledger", name: null, parentKey: null, order: 2 },
];
type Node = (typeof NODES)[number];

function open() {
  return renderPage(<Accounts />, {
    route: "/accounts",
    role: "Admin",
    api: (a) => {
      accountsApi(a, ACCOUNTS);
      let saved = { nodes: NODES };
      a.get(LAYOUT_URL, () => saved);
      a.put(LAYOUT_URL, ({ body }: { body: unknown }) => (saved = body as typeof saved));
    },
  });
}
const row = (id: string) => screen.getByTestId(`row-account-${id}`);
function drag(from: HTMLElement, to: HTMLElement) {
  const store: Record<string, string> = {};
  const dataTransfer = { setData: (t: string, v: string) => (store[t] = v), getData: (t: string) => store[t] ?? "" };
  fireEvent.dragStart(from, { dataTransfer });
  fireEvent.dragOver(to, { dataTransfer });
  fireEvent.drop(to, { dataTransfer });
  fireEvent.dragEnd(from, { dataTransfer });
}
const savedNode = (page: ReturnType<typeof open>, key: string) =>
  (page.sent("PUT", LAYOUT_URL).at(-1) as { nodes: Node[] }).nodes.find((n) => n.key === key);

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("Accounts Overview drag to arrange", () => {
  it("files an account under a group when dropped on the group header", async () => {
    const page = open();
    await screen.findByTestId("row-account-ledger-20");
    await page.user.click(screen.getByTestId("button-arrange-accounts"));
    expect(row("ledger-20")).toHaveAttribute("draggable", "true");
    drag(row("ledger-20"), row("display:group:kaz"));
    await waitFor(() => expect(page.sent("PUT", LAYOUT_URL)).toHaveLength(1));
    expect(savedNode(page, "ledger:20")).toMatchObject({ parentKey: "group:kaz" });
  });

  it("moves a grouped account out, above the account it is dropped on", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("row-account-display:group:kaz"));
    await page.user.click(screen.getByTestId("button-arrange-accounts"));
    drag(row("ledger-12"), row("ledger-21"));
    await waitFor(() => expect(page.sent("PUT", LAYOUT_URL)).toHaveLength(1));
    const moved = defined(savedNode(page, "ledger:12"), "savedNode(page, 'ledger:12')");
    expect(moved.parentKey).toBeNull();
    expect(moved.order).toBeLessThan(defined(savedNode(page, "ledger:21"), "savedNode(page, 'ledger:21')").order);
  });

  it("reorders members inside a group by dragging one onto another", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("row-account-display:group:kaz"));
    await page.user.click(screen.getByTestId("button-arrange-accounts"));
    expect(screen.getByRole("button", { name: "Move Airtel Float down" })).toBeDisabled();
    drag(row("ledger-12"), row("ledger-3"));
    await waitFor(() => expect(page.sent("PUT", LAYOUT_URL)).toHaveLength(1));
    expect(defined(savedNode(page, "ledger:12"), "savedNode(page, 'ledger:12')").order).toBeLessThan(
      defined(savedNode(page, "ledger:3"), "savedNode(page, 'ledger:3')").order
    );
    expect(defined(savedNode(page, "ledger:12"), "savedNode(page, 'ledger:12')").parentKey).toBe("group:kaz");
  });

  it("ignores drops when not arranging", async () => {
    const page = open();
    await screen.findByTestId("row-account-ledger-20");
    expect(row("ledger-20")).toHaveAttribute("draggable", "false");
    drag(row("ledger-20"), row("display:group:kaz"));
    expect(page.writes()).toEqual([]);
  });

  it("edits a grouped account from its row", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("row-account-display:group:kaz"));
    await page.user.click(screen.getByTestId("button-edit-account-12"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Airtel Float");
    expect(page.writes()).toEqual([]);
  });
});
