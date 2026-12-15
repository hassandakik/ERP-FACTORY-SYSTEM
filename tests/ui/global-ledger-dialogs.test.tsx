import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "./helpers";
import { AddGlobalLedgerDialog } from "@/pages/agents/AddGlobalLedgerDialog";
import { GlobalLedgerGroupDialog } from "@/pages/agents/GlobalLedgerGroupDialog";
import type { GlobalAccount } from "@/pages/agents/useGlobalLedger";

const account: GlobalAccount = {
  id: "ledger:12",
  accountId: 12,
  name: "Transport Agent",
  code: "TA-1",
  type: "agent",
  balance: -250,
  balanceSide: "Cr",
  active: true,
  sourceCompanyId: 1,
  sourceCompanyName: "Alpha",
  canManage: true,
  groupId: null,
  groupName: null,
};

function renderPicker(overrides: Partial<React.ComponentProps<typeof AddGlobalLedgerDialog>> = {}) {
  const props: React.ComponentProps<typeof AddGlobalLedgerDialog> = {
    companies: [
      { id: 1, name: "Alpha", canManage: true },
      { id: 2, name: "Beta", canManage: true },
    ],
    companyId: 1,
    onCompanyChange: vi.fn(),
    open: true,
    onOpenChange: vi.fn(),
    search: "",
    onSearchChange: vi.fn(),
    availableAccounts: [account],
    loading: false,
    busy: false,
    formatAmount: (value) => value.toFixed(2),
    onAdd: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  renderWithProviders(<AddGlobalLedgerDialog {...props} />);
  return props;
}

describe("Global Ledger dialogs", () => {
  it("adds an account from the shared table and switches company from the menu", async () => {
    const user = userEvent.setup();
    const props = renderPicker();
    expect(screen.getAllByText("Transport Agent").length).toBeGreaterThan(0);
    await user.click(screen.getAllByTestId("button-add-account-ledger:12")[0]);
    expect(props.onAdd).toHaveBeenCalledWith(account);

    await user.click(screen.getByTestId("button-global-ledger-company"));
    await user.click(await screen.findByRole("menuitemradio", { name: "Beta" }));
    expect(props.onCompanyChange).toHaveBeenCalledWith(2);
  });

  it("shows the empty state when no accounts match", () => {
    renderPicker({ availableAccounts: [] });
    expect(screen.getAllByText("No accounts found").length).toBeGreaterThan(0);
  });

  it("creates and renames groups through the validated name form", async () => {
    const user = userEvent.setup();
    const onChangeGroup = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(
      <GlobalLedgerGroupDialog
        open
        onOpenChange={vi.fn()}
        busy={false}
        onChangeGroup={onChangeGroup}
        groups={[{ id: "g1", name: "Agents" }]}
      />
    );

    await user.click(screen.getByTestId("button-add-global-ledger-group"));
    await user.click(await screen.findByTestId("button-save-global-ledger-group"));
    expect(onChangeGroup).not.toHaveBeenCalled();
    await user.type(screen.getByTestId("input-global-ledger-group-name"), "  Transport  ");
    await user.click(screen.getByTestId("button-save-global-ledger-group"));
    await waitFor(() => expect(onChangeGroup).toHaveBeenCalledWith({ action: "create", name: "Transport" }));

    await waitFor(() => expect(screen.queryByTestId("input-global-ledger-group-name")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Rename Agents" }));
    const input = await screen.findByTestId("input-global-ledger-group-name");
    expect(input).toHaveValue("Agents");
    await user.clear(input);
    await user.type(input, "Agents 2");
    await user.click(screen.getByTestId("button-save-global-ledger-group"));
    await waitFor(() =>
      expect(onChangeGroup).toHaveBeenCalledWith({ action: "rename", groupId: "g1", name: "Agents 2" })
    );
  });
});
