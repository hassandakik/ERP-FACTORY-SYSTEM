/**
 * Account Groups: the display-only grouping of ledger accounts. Changes are a
 * staged draft until "Save for all users" sends the whole layout.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import DisplayAccountGroups from "@/pages/accounts/DisplayAccountGroups";

const LAYOUT = "/api/accounts/display-layout";
const LEDGERS = [
  { id: 3, name: "Cash in Hand", code: "1001", subType: null },
  { id: 5, name: "Bank Ecobank", code: "1002", subType: null },
  { id: 8, name: "Assets", code: "1000", subType: "Group" },
  { id: 9, name: "Airtel Money", code: "1003", subType: null },
];
const KAZEMBE = { key: "group:kaz", type: "group", name: "KAZEMBE", parentKey: null, order: 0 };
const SAVED = [
  KAZEMBE,
  { key: "ledger:5", type: "ledger", name: null, parentKey: "group:kaz", order: 0 },
  { key: "ledger:3", type: "ledger", name: null, parentKey: null, order: 1 },
  { key: "ledger:404", type: "ledger", name: null, parentKey: null, order: 2 },
];

function open(api?: RenderPageOptions["api"], role = "Admin") {
  return renderPage(<DisplayAccountGroups />, {
    role,
    api: (a) => {
      a.get(LAYOUT, { nodes: SAVED });
      a.get("/api/ledger-accounts", LEDGERS);
      a.put(LAYOUT, ({ body }: { body: unknown }) => body);
      api?.(a);
    },
  });
}
const rows = () => screen.getAllByTestId(/^display-layout-/).map((r) => r.getAttribute("data-testid"));

describe("Account Groups", () => {
  it("shows the saved layout, drops deleted accounts and appends new ones alphabetically", async () => {
    open();
    const group = await screen.findByTestId("display-layout-group:kaz");
    expect(group).toHaveTextContent("KAZEMBE1 accounts");
    // Bank sits under KAZEMBE; the deleted ledger 404 and the "Assets" parent group are left out.
    expect(rows()).toEqual([
      "display-layout-group:kaz",
      "display-layout-ledger:5",
      "display-layout-ledger:3",
      "display-layout-ledger:9",
    ]);
    expect(screen.queryByText(/You have unsaved changes/)).toBeNull();
    expect(screen.getByRole("button", { name: /Save for all users/ })).toBeDisabled();
  });

  it("creates a group, files an account under it and saves the whole layout", async () => {
    const page = open();
    await screen.findByTestId("display-layout-group:kaz");
    await page.user.type(screen.getByLabelText("New display group"), "  MANSA  ");
    await page.user.click(screen.getByTestId("button-create-group"));
    expect(screen.getByLabelText("New display group")).toHaveValue("");
    expect(await screen.findByText("MANSA")).toBeInTheDocument();
    await page.user.click(screen.getByRole("combobox", { name: "Group for Airtel Money" }));
    await page.user.click(await screen.findByRole("option", { name: "MANSA" }));
    expect(screen.getByText(/You have unsaved changes/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Save for all users/ }));
    await waitFor(() => expect(page.sent("PUT", LAYOUT)).toHaveLength(1));
    const nodes = (page.sent("PUT", LAYOUT)[0] as { nodes: Array<Record<string, unknown>> }).nodes;
    const mansa = defined(
      nodes.find((n) => n.name === "MANSA"),
      "nodes.find((n) => n.name === 'MANSA')"
    );
    expect(mansa).toMatchObject({ type: "group", parentKey: null, order: 3 });
    expect(nodes.find((n) => n.key === "ledger:9")).toMatchObject({ parentKey: mansa.key });
    expect(nodes.some((n) => n.key === "ledger:404")).toBe(false);
    expect(await screen.findByText("Account order saved for all users")).toBeInTheDocument();
  });

  it("does not create a group with a blank name", async () => {
    const page = open();
    await screen.findByTestId("display-layout-group:kaz");
    await page.user.type(screen.getByLabelText("New display group"), "   ");
    expect(screen.getByTestId("button-create-group")).toBeDisabled();
    expect(rows()).toHaveLength(4);
    expect(page.writes()).toEqual([]);
  });

  it("moves accounts up and down among their siblings", async () => {
    const page = open();
    await screen.findByTestId("display-layout-group:kaz");
    await page.user.click(screen.getByRole("button", { name: "Move Airtel Money up" }));
    expect(rows().slice(2)).toEqual(["display-layout-ledger:9", "display-layout-ledger:3"]);
    await page.user.click(screen.getByRole("button", { name: "Move Airtel Money down" }));
    expect(rows().slice(2)).toEqual(["display-layout-ledger:3", "display-layout-ledger:9"]);
  });

  it("renames a group", async () => {
    const page = open();
    const group = await screen.findByTestId("display-layout-group:kaz");
    await page.user.click(within(group).getByRole("button", { name: "Rename" }));
    const input = await screen.findByTestId("input-rename-display-group");
    await page.user.clear(input);
    await page.user.type(input, "KAZEMBE TOWN");
    await page.user.click(screen.getByTestId("button-confirm-rename-display-group"));
    expect(screen.getByTestId("display-layout-group:kaz")).toHaveTextContent("KAZEMBE TOWN");
  });

  it("removes a group after confirmation and ungroups its accounts", async () => {
    const page = open();
    await screen.findByTestId("display-layout-group:kaz");
    await page.user.click(screen.getByRole("button", { name: "Remove KAZEMBE group" }));
    await page.user.click(await screen.findByTestId("button-confirm-remove-display-group"));
    expect(screen.queryByTestId("display-layout-group:kaz")).toBeNull();
    expect(rows()).toEqual(["display-layout-ledger:5", "display-layout-ledger:3", "display-layout-ledger:9"]);
    expect(page.writes()).toEqual([]);
  });

  it("filters the rows by account name", async () => {
    const page = open();
    await screen.findByTestId("display-layout-group:kaz");
    await page.user.type(screen.getByPlaceholderText("Find an account in this layout…"), "airtel");
    expect(screen.getByTestId("display-layout-ledger:9")).toBeInTheDocument();
    expect(screen.queryByTestId("display-layout-ledger:3")).toBeNull();
  });

  it("reports a save failure", async () => {
    const page = open((a) => a.put(LAYOUT, respond(409, { message: "Layout changed by another user" })));
    await screen.findByTestId("display-layout-group:kaz");
    await page.user.click(screen.getByRole("button", { name: "Move Airtel Money up" }));
    await page.user.click(screen.getByRole("button", { name: /Save for all users/ }));
    expect(await screen.findByText("Unable to save order")).toBeInTheDocument();
    expect(screen.getByText("Layout changed by another user")).toBeInTheDocument();
  });

  it("refuses a malformed layout instead of treating it as empty", async () => {
    open((a) => a.get(LAYOUT, { layout: null }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Account groups layout could not be read");
    expect(screen.queryByRole("button", { name: /Save for all users/ })).toBeNull();
  });

  it("shows the server's load error", async () => {
    open((a) => a.get(LAYOUT, respond(403, { message: "No access to account layout" })));
    expect(await screen.findByRole("alert")).toHaveTextContent("No access to account layout");
  });

  it("is read-only for a view-only user", async () => {
    open(undefined, "View Only");
    await screen.findByTestId("display-layout-group:kaz");
    expect(screen.queryByLabelText("New display group")).toBeNull();
    expect(screen.queryByRole("button", { name: "Rename" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Save for all users/ })).toBeNull();
  });
});
