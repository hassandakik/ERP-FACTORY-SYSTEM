/** Edit Account: type, opening balance and group changes, refusals, and what happens after a deletion. */
import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import Accounts from "@/pages/accounts/AccountsLegacy";
import { answer, choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { accountsApi } from "./accountsFixtures";

const LEDGER = "/api/ledger-accounts/3";

async function editCash(api: NonNullable<RenderPageOptions["api"]>) {
  const page = renderPage(<Accounts />, {
    route: "/accounts",
    role: "Admin",
    api: (fake) => {
      accountsApi(fake);
      fake.get("/api/ledger-accounts/parent-groups", [
        { id: 40, name: "Cash boxes", subType: "Group" },
        { id: 3, name: "Cash in Hand" },
      ]);
      api(fake);
    },
  });
  await page.user.click(await screen.findByTestId("button-edit-account-3"));
  await screen.findByTestId("input-alter-name");
  return page;
}

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("changing an account", () => {
  it("sends the opening balance together with its side", async () => {
    const page = await editCash((api) => api.put(LEDGER, {}));
    expect(screen.getByTestId("input-alter-balance")).toHaveValue("25");
    await choose(page, "select-alter-balance-side", /Cr/);
    await page.user.click(screen.getByTestId("button-alter-save"));
    expect(await screen.findByText("Account updated successfully")).toBeInTheDocument();
    expect(page.sent("PUT", LEDGER)).toEqual([{ openingBalance: "25", openingBalanceSide: "Cr" }]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("clears the sub type when the type changes, and offers the sub types of the new one", async () => {
    const page = await editCash((api) => api.put(LEDGER, {}));
    await choose(page, "select-alter-account-type", "Expense");
    await choose(page, "select-alter-sub-type", "Direct Expense");
    await page.user.click(screen.getByTestId("switch-alter-active"));
    await page.user.click(screen.getByTestId("button-alter-save"));
    await waitFor(() =>
      expect(page.sent("PUT", LEDGER)).toEqual([{ accountType: "Expense", subType: "Direct Expense", active: false }])
    );
  });

  it("moves the account into a group, never into itself, and out again", async () => {
    const page = await editCash((api) => api.put(LEDGER, {}));
    await page.user.click(screen.getByTestId("select-alter-parent-group"));
    expect(await screen.findByRole("option", { name: "Cash boxes" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Cash in Hand" })).toBeNull();
    await page.user.click(screen.getByRole("option", { name: "Cash boxes" }));
    expect(screen.getByTestId("select-alter-parent-group")).toHaveTextContent("Cash boxes");
    await choose(page, "select-alter-parent-group", /No group/);
    expect(screen.getByTestId("select-alter-parent-group")).toHaveTextContent("No group");
    await choose(page, "select-alter-parent-group", "Cash boxes");
    await page.user.click(screen.getByTestId("button-alter-save"));
    await waitFor(() => expect(page.sent("PUT", LEDGER)).toEqual([{ parentId: 40 }]));
  });

  it("closes without sending anything when nothing changed", async () => {
    const page = await editCash((api) => api.put(LEDGER, {}));
    await page.user.click(screen.getByTestId("button-alter-save"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("keeps the dialog and the typed name when the server refuses", async () => {
    const page = await editCash((api) => api.put(LEDGER, respond(409, { message: "Period is closed" })));
    fill("input-alter-name", "Main Cash");
    await page.user.click(screen.getByTestId("button-alter-save"));
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    expect(screen.getByTestId("input-alter-name")).toHaveValue("Main Cash");
    await page.user.click(screen.getByTestId("button-alter-cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("deleting an account", () => {
  it("closes the dialog once the account is gone", async () => {
    const page = await editCash((api) => api.delete(LEDGER, { success: true }));
    await page.user.click(screen.getByTestId("button-alter-delete"));
    await answer(page, "Delete");
    expect(await screen.findByText("Account deleted")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the account open when it still has transactions", async () => {
    const page = await editCash((api) => api.delete(LEDGER, respond(409, { message: "Account has transactions" })));
    await page.user.click(screen.getByTestId("button-alter-delete"));
    await answer(page, "Delete");
    expect(await screen.findByText("Account has transactions")).toBeInTheDocument();
    expect(await screen.findByTestId("input-alter-name")).toHaveValue("Cash in Hand");
  });
});
