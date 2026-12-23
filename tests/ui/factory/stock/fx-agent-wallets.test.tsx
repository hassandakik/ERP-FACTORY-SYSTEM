/** The FX agent wallet card: activating a wallet, converting, paying, reversing and reconciling. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { FactoryFxAgentWalletCard } from "@/pages/factory/factorynetposition/components/FactoryFxAgentWalletCard";
import { ConfirmHost } from "@/components/ConfirmHost";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const URL = "/api/factory/fx-agent-wallets";
const wallet = (id: number, extra: object = {}) => ({
  wallet: { id, ledgerAccountId: id * 10, accountName: `Agent ${id}`, accountCode: `A${id}` },
  state: { usd: "1000", eur: "500", eurBookUsd: "550", totalBookUsd: "1550" },
  ledgerBookUsd: "1550",
  bookDifferenceUsd: "0",
  hasOperations: true,
  synchronized: true,
  currentUsd: "560",
  currentRateUsdPerEur: "1.12",
  ...extra,
});
const conversion = (id: number, extra: object = {}) => ({
  id,
  date: "2026-02-01T00:00:00Z",
  usdAmount: "110",
  eurAmount: "100",
  rate: "1.1",
  actor: "Rana",
  reversed: false,
  hasLaterSettlement: false,
  ...extra,
});
const answerWith = (wallets: object[], extra: object = {}) => ({
  setupRequired: false,
  wallets,
  candidates: [
    { id: 10, name: "Agent 1", code: "A1" },
    { id: 77, name: "Karim FX", code: "K7" },
  ],
  factorySuppliers: [{ id: 3, name: "Atlas" }],
  ...extra,
});
function open(
  answer: object = answerWith([wallet(1), wallet(2, { currentUsd: null, currentRateUsdPerEur: null })]),
  options: RenderPageOptions = {},
  props: { readOnly?: boolean; scopeAccountId?: number } = {}
) {
  return renderPage(
    <>
      <FactoryFxAgentWalletCard asOf="2026-02-28" readOnly={false} {...props} />
      <ConfirmHost />
    </>,
    {
      appMode: "factory",
      ...options,
      api: (api) => {
        api.get(URL, answer);
        for (const id of [1, 2]) api.get(`${URL}/${id}/conversions`, { migrationRequired: false, conversions: [] });
        options.api?.(api);
      },
    }
  );
}
type Page = ReturnType<typeof open>;
const manage = async (page: Page) => page.user.click(await screen.findByRole("button", { name: "Manage" }));
const confirm = async (page: Page, name: string) =>
  page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("FX agent wallets", () => {
  it("repeats a conversion whose answer was lost under the same key, and a new one under another", async () => {
    let answer: object = respond(503, { message: "Connection lost" });
    const page = open(undefined, { api: (api) => api.post(`${URL}/1/convert`, () => answer) });
    await screen.findByText("Agent 1");
    expect(screen.getByText("≈ USD Rate required")).toBeInTheDocument();
    await manage(page);
    const convert = await screen.findByRole("button", { name: "Convert USD → EUR" });
    expect(convert).toBeDisabled();
    type("USD to convert", "111");
    type("Agreed rate: USD per 1 EUR", "1.11");
    expect(screen.getByText("EUR 100.00")).toBeInTheDocument();
    await page.user.type(screen.getByPlaceholderText("Optional transaction narration"), "February");
    await page.user.click(convert);
    expect(await screen.findByText("Connection lost")).toBeInTheDocument();
    answer = {};
    await page.user.click(convert);
    expect(await screen.findByText("FX agent transaction saved")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("USD to convert")).toHaveValue(""));
    expect(screen.getByPlaceholderText("Optional transaction narration")).toHaveValue("");
    type("USD to convert", "111");
    await page.user.type(screen.getByPlaceholderText("Optional transaction narration"), "February");
    await page.user.click(convert);
    await waitFor(() => expect(page.sent("POST", `${URL}/1/convert`)).toHaveLength(3));
    const keys = page.sent("POST", `${URL}/1/convert`).map((body) => (body as { requestKey: string }).requestKey);
    expect(keys[0]).toMatch(/.{8}/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(page.sent("POST", `${URL}/1/convert`)[0]).toMatchObject({
      usdAmount: "111",
      rateUsdPerEur: "1.11",
      narration: "February",
    });
  });

  it("pays a supplier or an account from the agent's euros after confirming", async () => {
    const page = open(undefined, { api: (api) => api.post(`${URL}/2/settle`, {}) });
    await manage(page);
    await page.user.click(await screen.findByRole("combobox", { name: "Choose agent" }));
    await page.user.click(await screen.findByRole("option", { name: /Agent 2/ }));
    const pay = screen.getByRole("button", { name: "Post USD payment" });
    type("EUR to use", "600");
    type("Agreed payment rate: USD per 1 EUR", "1.14");
    await page.user.click(screen.getByRole("combobox", { name: "USD recipient type" }));
    await page.user.click(await screen.findByRole("option", { name: "Ledger account" }));
    await page.user.click(screen.getByRole("combobox", { name: "USD recipient" }));
    await page.user.click(await screen.findByRole("option", { name: /Karim FX/ }));
    expect(pay).toBeDisabled();
    type("EUR to use", "100");
    expect(screen.getByText("Supplier receives USD 114.00")).toBeInTheDocument();
    await page.user.click(pay);
    await confirm(page, "Pay and post");
    expect(await screen.findByText("FX agent transaction saved")).toBeInTheDocument();
    expect(page.sent("POST", `${URL}/2/settle`)[0]).toMatchObject({
      eurAmount: "100",
      rateUsdPerEur: "1.14",
      targetKind: "ledger",
      targetId: 77,
      requestKey: expect.any(String),
    });
  });

  it("reverses only a conversion whose euros were not used", async () => {
    const page = open(answerWith([wallet(1)]), {
      api: (api) =>
        api
          .get(`${URL}/1/conversions`, {
            migrationRequired: false,
            conversions: [
              conversion(1),
              conversion(2, { reversed: true, actor: null }),
              conversion(3, { hasLaterSettlement: true }),
            ],
          })
          .post(`${URL}/1/reverse-conversion`, {}),
    });
    await manage(page);
    expect(await screen.findByText("Reversed")).toBeInTheDocument();
    expect(screen.getByText(/EUR used in a later payment/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Reverse to USD" }));
    await confirm(page, "Reverse");
    await waitFor(() =>
      expect(page.sent("POST", `${URL}/1/reverse-conversion`)[0]).toMatchObject({
        conversionId: 1,
        requestKey: expect.any(String),
      })
    );
  });

  it("activates a wallet on a ledger account found by search", async () => {
    const page = open(answerWith([]), { api: (api) => api.post(URL, {}) });
    await manage(page);
    await page.user.type(await screen.findByPlaceholderText("Search account name or code"), "k7");
    await page.user.click(screen.getByRole("combobox", { name: "Ledger account" }));
    expect(screen.queryByRole("option", { name: /Agent 1/ })).toBeNull();
    await page.user.click(await screen.findByRole("option", { name: "Karim FX (K7)" }));
    await page.user.click(screen.getByRole("button", { name: "Activate FX wallet" }));
    await confirm(page, "Activate");
    await waitFor(() => expect(page.sent("POST", URL)[0]).toEqual({ ledgerAccountId: 77, confirmUsdSource: true }));
    await page.user.click(screen.getByRole("button", { name: "Hide" }));
    expect(screen.queryByRole("button", { name: "Activate FX wallet" })).toBeNull();
  });

  it("restarts an unused wallet that no longer matches the ledger, but never one with movements", async () => {
    const unused = wallet(1, { synchronized: false, hasOperations: false, bookDifferenceUsd: "50" });
    const page = open(
      answerWith([unused]),
      { api: (api) => api.post(`${URL}/1/rebaseline`, {}) },
      { scopeAccountId: 10 }
    );
    expect(await screen.findByText("Ledger mismatch — blocked")).toBeInTheDocument();
    const reset = screen.getByRole("button", { name: "Reconcile unused USD wallet" });
    expect(reset).toBeDisabled();
    await page.user.type(screen.getByLabelText("Reason for FX wallet baseline reset"), " Opening changed ");
    await page.user.click(reset);
    await confirm(page, "Reset wallet");
    await waitFor(() =>
      expect(page.sent("POST", `${URL}/1/rebaseline`)[0]).toEqual({
        expectedOpeningUsd: "1000",
        expectedLedgerBookUsd: "1550",
        confirmUsdSource: true,
        reason: "Opening changed",
      })
    );
    page.unmount();
    open(answerWith([wallet(1, { synchronized: false })]), {}, { scopeAccountId: 10 });
    expect(await screen.findByText(/existing wallet with movements cannot be reset/)).toBeInTheDocument();
  });

  it("only reads for a viewer, and says what is missing or failed", async () => {
    const page = open(undefined, {
      role: "View Only",
      api: (api) => api.get(`${URL}/1/conversions`, respond(500, {})),
    });
    await manage(page);
    expect(await screen.findByText(/Read-only: historical mode/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Convert USD → EUR" })).toBeNull();
    expect(await screen.findByText("Conversions could not be loaded.", {}, { timeout: 5000 })).toBeInTheDocument();
    page.unmount();
    const setup = open(answerWith([], { setupRequired: true }));
    expect(await screen.findByText(/SQL migration must be applied/)).toBeInTheDocument();
    setup.unmount();
    open(respond(500, {}));
    expect(
      await screen.findByText("FX agent account data could not be loaded.", {}, { timeout: 5000 })
    ).toBeInTheDocument();
  });
});
