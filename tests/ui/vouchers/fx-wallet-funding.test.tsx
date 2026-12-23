/** USD to EUR wallet transfer on the factory payment voucher: a posted payment, or a link to one. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { FxWalletFundingPanel } from "@/pages/vouchers/FxWalletFundingPanel";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import { answer } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const WALLETS = "/api/factory/fx-agent-wallets";
const FUND = `${WALLETS}/4/fund-eur`;
const accounts: CombinedAccount[] = [
  { type: "ledger", id: 31, name: "Main Cash", code: "1000" },
  { type: "ledger", id: 90, name: "FX agent ledger", code: "1900" },
  { type: "supplier", id: 7, name: "Atlas Traders", code: "S-7" },
];
const wallets = [{ wallet: { id: 4, ledgerAccountId: 90, accountName: "Fx Agent One" }, bookDifferenceUsd: "550.00" }];

function openPanel(editId: number | null, api?: RenderPageOptions["api"]) {
  return renderPage(<FxWalletFundingPanel accounts={accounts} editId={editId} requestPickers={() => undefined} />, {
    appMode: "factory",
    confirmHost: true,
    api: (fake) => {
      fake.get(WALLETS, { wallets });
      api?.(fake);
    },
  });
}

async function fillAmounts(page: ReturnType<typeof openPanel>) {
  await screen.findByRole("option", { name: "Fx Agent One" });
  await page.user.selectOptions(screen.getByLabelText("Destination EUR wallet"), "Fx Agent One");
  await page.user.type(screen.getByLabelText("USD paid"), "1,100");
  await page.user.type(screen.getByLabelText("EUR received"), "1000");
}

describe("funding a EUR wallet", () => {
  it("posts one USD payment and the euros received", async () => {
    const page = openPanel(null, (api) => api.post(FUND, respond(201, { voucherId: 812 })));
    await page.user.click(screen.getByRole("button", { name: /EUR Wallet Transfer/ }));
    await fillAmounts(page);
    expect(screen.getByText("Agreed USD/EUR rate: 1.100000")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post transfer" })).toBeDisabled();
    await page.user.click(screen.getByPlaceholderText("USD source ledger"));
    expect(screen.queryByText(/FX agent ledger/)).toBeNull();
    expect(screen.queryByText(/Atlas Traders/)).toBeNull();
    await page.user.click(await screen.findByText(/Main Cash/));
    await page.user.click(screen.getByRole("button", { name: "Post transfer" }));
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Post transfer" }));
    expect(await screen.findByText(/USD 1100 → EUR 1000, Fx Agent One/)).toBeInTheDocument();
    await answer(page, "Confirm");
    expect(await screen.findByText("Payment voucher ID 812")).toBeInTheDocument();
    expect(page.sent("POST", FUND)).toEqual([
      expect.objectContaining({ usd: "1100", eur: "1000", sourceId: 31, requestKey: expect.any(String) }),
    ]);
    expect(screen.queryByLabelText("USD paid")).toBeNull();
  });

  it("links a payment that is already posted, retrying a refused link under the same key", async () => {
    let calls = 0;
    const page = openPanel(55, (api) =>
      api.post(FUND, () => (calls++ === 0 ? respond(400, { message: "Rate is out of range" }) : { voucherId: 55 }))
    );
    await page.user.click(screen.getByRole("button", { name: "Link existing payment to EUR wallet" }));
    await fillAmounts(page);
    expect(screen.getByText("Unmatched USD ledger amount: 550.00")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Link payment" }));
    await answer(page, "Confirm");
    expect(await screen.findByText("Rate is out of range")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Link payment" }));
    await answer(page, "Confirm");
    await waitFor(() => expect(page.sent("POST", FUND)).toHaveLength(2));
    const [first, second] = page.sent("POST", FUND);
    expect(first).toMatchObject({ usd: "1100", eur: "1000", voucherId: 55 });
    expect(second).toEqual(first);
  });
});
