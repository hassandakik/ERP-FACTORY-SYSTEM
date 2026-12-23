/** Legacy ledger hierarchy: creating, renaming, filling, emptying and dissolving a parent account. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import AccountGroups from "@/pages/account-groups/AccountGroups";
import { answer, choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const LIST = "/api/ledger-accounts";
const ledger = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  id,
  companyId: 1,
  code: `C-${id}`,
  name,
  accountType: "Asset",
  subType: null,
  parentId: null,
  ...over,
});
const accounts = [
  ledger(1, "Fixed assets", { subType: "Group" }),
  ledger(2, "Trucks", { parentId: 1 }),
  ledger(3, "Office chairs"),
  ledger(4, "Loans", { subType: "Group" }),
  ledger(5, "Spare parts", { parentId: 4 }),
];

async function openGroups(api?: RenderPageOptions["api"]) {
  const page = renderPage(<AccountGroups />, {
    api: (fake) => {
      fake.get(LIST, accounts);
      api?.(fake);
    },
  });
  await page.user.click(screen.getByTestId("button-mode-ledger-groups"));
  await screen.findByTestId("button-create-group");
  return page;
}

describe("ledger groups", () => {
  it("lists the parents with their member count and finds one by code", async () => {
    const page = await openGroups();
    expect(await screen.findByTestId("button-group-1")).toHaveTextContent(/Fixed assets.*1/);
    expect(screen.queryByTestId("button-group-3")).toBeNull();
    fill("input-group-search", "c-4");
    expect(screen.queryByTestId("button-group-1")).toBeNull();
    fill("input-group-search", "zzz");
    expect(screen.getByText("No groups match your search")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-mode-display-groups"));
    expect(screen.queryByTestId("button-create-group")).toBeNull();
  });

  it("creates a group with its account type and opens it", async () => {
    const created = ledger(9, "Tools", { subType: "Group" });
    const page = await openGroups((api) =>
      api.post(LIST, () => {
        api.get(LIST, [...accounts, created]);
        return created;
      })
    );
    await page.user.click(screen.getByTestId("button-create-group"));
    fill("input-group-name", "  Tools ");
    expect(screen.getByTestId("button-confirm-create-group")).toBeDisabled();
    await choose(page, "select-group-type", "Asset");
    await page.user.click(screen.getByTestId("button-confirm-create-group"));
    expect(await screen.findByText("Group created")).toBeInTheDocument();
    expect(page.sent("POST", LIST)[0]).toMatchObject({
      name: "Tools",
      accountType: "Asset",
      subType: "Group",
      companyId: 1,
    });
    expect(await screen.findByRole("heading", { name: "Tools" })).toBeInTheDocument();
  });

  it("keeps the dialog when the server refuses the new group", async () => {
    const page = await openGroups((api) => api.post(LIST, respond(409, { message: "Name is taken" })));
    await page.user.click(screen.getByTestId("button-create-group"));
    await choose(page, "select-group-type", "Asset");
    await page.user.type(screen.getByTestId("input-group-name"), "Loans{Enter}");
    expect(await screen.findByText("Name is taken")).toBeInTheDocument();
    expect(screen.getByTestId("input-group-name")).toHaveValue("Loans");
  });

  it("renames a group, but never to an empty name", async () => {
    const page = await openGroups((api) => api.put(`${LIST}/1`, {}));
    await page.user.click(await screen.findByTestId("button-group-1"));
    await page.user.click(screen.getByTestId("button-rename-group"));
    const name = await screen.findByTestId("input-rename-group");
    await page.user.clear(name);
    await page.user.type(name, " {Enter}");
    expect(page.writes()).toEqual([]);
    await page.user.type(name, "Equipment{Enter}");
    expect(await screen.findByText("Group renamed")).toBeInTheDocument();
    expect(page.sent("PUT", `${LIST}/1`)).toEqual([
      expect.objectContaining({ name: "Equipment", accountType: "Asset", subType: "Group" }),
    ]);
    page.api.put(`${LIST}/1`, respond(409, { message: "Locked group" }));
    await page.user.click(screen.getByTestId("button-rename-group"));
    await page.user.click(await screen.findByTestId("button-confirm-rename"));
    expect(await screen.findByText("Locked group")).toBeInTheDocument();
  });

  it("adds accounts that are free, and removes a member", async () => {
    const page = await openGroups((api) => api.patch(`${LIST}/bulk-assign-parent`, { updated: 1 }));
    await page.user.click(await screen.findByTestId("button-group-1"));
    await page.user.click(screen.getByTestId("button-add-accounts"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getAllByRole("checkbox")).toHaveLength(2);
    expect(dialog.getByTestId("label-add-account-5")).toHaveTextContent("In another group");
    fill("input-add-account-search", "zzz");
    expect(dialog.getByText("No accounts match your search")).toBeInTheDocument();
    fill("input-add-account-search", "");
    await page.user.click(dialog.getByTestId("checkbox-add-account-3"));
    await page.user.click(dialog.getByTestId("checkbox-add-account-5"));
    await page.user.click(dialog.getByTestId("checkbox-add-account-5"));
    await page.user.click(dialog.getByTestId("button-confirm-add-accounts"));
    expect(await screen.findByText("Accounts added to group")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-remove-child-2"));
    expect(await screen.findByText("Account removed from group")).toBeInTheDocument();
    expect(page.sent("PATCH", `${LIST}/bulk-assign-parent`)).toEqual([
      { accountIds: [3], parentId: 1 },
      { accountIds: [2], parentId: null },
    ]);
  });

  it("shows why members could not be changed", async () => {
    const page = await openGroups((api) =>
      api.patch(`${LIST}/bulk-assign-parent`, respond(403, { message: "Not your account" }))
    );
    await page.user.click(await screen.findByTestId("button-group-1"));
    await page.user.click(screen.getByTestId("button-remove-child-2"));
    expect(await screen.findByText("Failed to remove account")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-add-accounts"));
    await page.user.click(await screen.findByTestId("checkbox-add-account-3"));
    await page.user.click(screen.getByTestId("button-confirm-add-accounts"));
    expect(await screen.findByText("Failed to assign accounts")).toBeInTheDocument();
  });

  it("dissolves a group by freeing its members first", async () => {
    const page = await openGroups((api) => {
      api.patch(`${LIST}/bulk-assign-parent`, { updated: 1 });
      api.put(`${LIST}/1`, {});
    });
    await page.user.click(await screen.findByTestId("button-group-1"));
    await page.user.click(screen.getByTestId("button-dissolve-group"));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("This will unlink 1 account(s)");
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-dissolve-group"));
    await answer(page, "Dissolve Group");
    expect(await screen.findByText("Group dissolved")).toBeInTheDocument();
    expect(page.sent("PATCH", `${LIST}/bulk-assign-parent`)).toEqual([{ accountIds: [2], parentId: null }]);
    expect(page.sent("PUT", `${LIST}/1`)[0]).toMatchObject({
      name: "Fixed assets",
      accountType: "Asset",
      subType: null,
    });
    await waitFor(() => expect(screen.getByText("Select a group")).toBeInTheDocument());
  });
});
