import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, type RenderedPage } from "./pageHarness";
import GlobalLedger from "@/pages/agents/GlobalLedger";

const catalog = [
  { type: "ledger", accountId: 11, name: "Pinned Agent", code: "PA", balance: "120", balanceSide: "Dr" },
  { type: "ledger", accountId: 12, name: "Spare Agent", code: "SA", balance: "0", balanceSide: null },
];

function openWorkspace(pinResult: { success: boolean } = { success: true }) {
  return renderPage(<GlobalLedger />, {
    route: "/global-ledger",
    api: (api) => {
      api.get("/api/global-ledger/companies", {
        userId: "u1",
        canManage: true,
        companies: [{ id: 1, name: "Test Co", canManage: true }],
      });
      api.get("/api/global-ledger/pins", {
        pins: [{ accountKey: "1:ledger:11", groupId: null }],
        groups: [{ id: "g1", name: "Transport" }],
      });
      api.get("/api/global-ledger/1/accounts", catalog);
      api.put("/api/global-ledger/pins", pinResult);
    },
  });
}

async function showAll(page: RenderedPage) {
  const button = await screen.findByTestId("global-ledger-show-all");
  await waitFor(() => expect(button).toBeEnabled());
  await page.user.click(button);
}

describe("Global Ledger workspace", () => {
  it("lists shared accounts and adds a picked account", async () => {
    const page = openWorkspace();
    await showAll(page);
    expect(await screen.findByTestId("agent-row-1:ledger:11")).toHaveTextContent("Pinned Agent");
    expect(screen.queryByTestId("agent-row-1:ledger:12")).not.toBeInTheDocument();
    expect(screen.getByText("No account selected")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-add-agent"));
    const picker = await screen.findByTestId("global-ledger-account-picker");
    await page.user.click(await within(picker).findByTestId("button-add-account-1:ledger:12"));
    await waitFor(() =>
      expect(page.sent("PUT", "/api/global-ledger/pins")).toEqual([
        { accountKey: "1:ledger:12", pinned: true, groupId: null },
      ])
    );
    expect(await screen.findByText("Account added to Global Ledger")).toBeInTheDocument();
  });

  it("removes an account after confirmation and reports a refused save", async () => {
    const page = openWorkspace({ success: false });
    await showAll(page);
    await page.user.click(await screen.findByTestId("global-ledger-account-actions-1:ledger:11"));
    await page.user.click(await screen.findByTestId("button-remove-agent-1:ledger:11"));
    await page.user.click(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Could not save selection")).toBeInTheDocument();
    // Reported in the toast and kept in the still-open confirmation.
    expect(screen.getAllByText("The shared selection was not confirmed by the server.").length).toBeGreaterThan(0);
    expect(page.sent("PUT", "/api/global-ledger/pins")).toEqual([
      { accountKey: "1:ledger:11", pinned: false, groupId: null },
    ]);
  });
});
