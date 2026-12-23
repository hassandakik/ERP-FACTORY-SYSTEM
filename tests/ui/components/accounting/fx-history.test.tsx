/** The FX gain and loss report: accounts, recorded transactions and saved rates. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FxHistoryDialog, type FxHistoryDialogProps } from "@/components/netposition/FxHistoryDialog";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const ERP = "/api/accounts/multi-currency/fx-activity";
const FACTORY = "/api/factory/net-position/fx-activity";
const entry = (id: string, over: object = {}) => ({
  id,
  kind: "voucher",
  date: "2026-06-01",
  reference: "PV-1",
  description: "Paid supplier",
  currency: "EUR",
  nativeAmount: "100",
  usdAmount: "108",
  rate: "1.08",
  voucherId: 55,
  sourceKey: "ledger:7",
  ...over,
});
const gain = {
  value: 30,
  breakdown: [
    { label: "Euro cash", sourceKey: "ledger:7", native: "EUR 500.00", usd: 30, bookUsd: 510, currentUsd: 540 },
  ],
};
const loss = { value: 10, breakdown: [{ label: "Pound cash", native: "GBP 20.00", usd: -10 }] };
const accounts = [
  { sourceKey: "ledger:7", label: "Euro cash", currencies: ["EUR"] },
  { sourceKey: "ledger:8", label: "Settled account", currencies: ["ZMW"] },
];

function renderFx(props: Partial<FxHistoryDialogProps> = {}, options: RenderPageOptions = {}) {
  const url = props.scope === "factory" ? FACTORY : ERP;
  return renderPage(
    <FxHistoryDialog
      open
      onOpenChange={() => undefined}
      gain={gain}
      loss={loss}
      scope="erp"
      companyId={1}
      {...props}
    />,
    {
      ...options,
      api: (api) => {
        api.get(url, ({ query }) => ({
          companyId: 1,
          mode: props.scope ?? "erp",
          truncated: query.get("view") === "transactions",
          accounts,
          entries:
            query.get("view") === "rates"
              ? [entry("r1", { kind: "rate", reference: "USD/EUR", description: "Saved by Ada", voucherId: null })]
              : [
                  entry("t1"),
                  entry("t2", {
                    voucherId: null,
                    sourceKey: null,
                    reference: "CONT-1",
                    kind: "container",
                    usdAmount: null,
                  }),
                ],
          latestRates:
            query.get("view") === "rates" ? [entry("l1", { kind: "rate", reference: "Latest EUR", rate: "1.1" })] : [],
        }));
        options.api?.(api);
      },
    }
  );
}
const lastQuery = (page: ReturnType<typeof renderPage>, url = ERP) =>
  Object.fromEntries(page.api.callsTo("GET", url).at(-1)?.query ?? []);

describe("FX gain and loss", () => {
  it("reconciles the totals and opens one account's book and revalued amounts", async () => {
    const page = renderFx({ asOf: "2026-06-15" });
    const dialog = within(await screen.findByRole("dialog", { name: /FX Gain & Loss/ }));
    expect(dialog.getByText("$20.00")).toBeInTheDocument();
    expect(dialog.queryByText("Settled account")).not.toBeInTheDocument();
    const row = await dialog.findByRole("button", { name: /Euro cash/ });
    await page.user.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(dialog.getByText("$510.00")).toBeInTheDocument();
    expect(dialog.getByText("$540.00")).toBeInTheDocument();
    await page.user.type(dialog.getByRole("textbox", { name: "Search accounts" }), "gbp");
    expect(dialog.queryByRole("button", { name: /Euro cash/ })).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: /Pound cash/ })).toBeInTheDocument();
    await page.user.type(dialog.getByRole("textbox", { name: "Search accounts" }), "zz");
    expect(dialog.getByText("No matching accounts with an FX gain or loss.")).toBeInTheDocument();
  });

  it("lists recorded transactions, filters them by account and date, and links to the voucher", async () => {
    const page = renderFx({ asOf: "2026-06-15" });
    await page.user.click(await screen.findByRole("button", { name: "Transaction history" }));
    const row = await screen.findByTestId("row-fx-event-t1");
    expect(row).toHaveTextContent("100 EUR");
    expect(row).toHaveTextContent("$108.00 recorded USD");
    expect(within(row).getByRole("link", { name: "PV-1" })).toHaveAttribute("href", "/voucher-detail/55");
    const plain = screen.getByTestId("row-fx-event-t2");
    expect(within(plain).queryByRole("link")).not.toBeInTheDocument();
    expect(plain).not.toHaveTextContent("recorded USD");
    expect(screen.getByText(/More records exist/)).toBeInTheDocument();

    await page.user.selectOptions(screen.getByLabelText("Account"), "ledger:7");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-06-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-06-10" } });
    await waitFor(() =>
      expect(lastQuery(page)).toEqual({
        view: "transactions",
        from: "2026-06-01",
        to: "2026-06-10",
        sourceKey: "ledger:7",
      })
    );
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByLabelText("From")).toHaveValue("");
    expect(screen.getByLabelText("Account")).toHaveValue("");
  });

  it("shows the factory's latest rates above their history", async () => {
    const page = renderFx({ scope: "factory" });
    await page.user.click(await screen.findByRole("button", { name: "Exchange rates" }));
    expect(await screen.findByText("Latest EUR")).toBeInTheDocument();
    expect(screen.getByText(/Rates saved in Factory Settings/)).toBeInTheDocument();
    expect(screen.getByTestId("row-fx-event-r1")).toHaveTextContent("Saved by Ada");
    expect(screen.queryByLabelText("Account")).not.toBeInTheDocument();
  });

  it("reports a failed load and refreshes on request", async () => {
    let broken = true;
    const page = renderFx(
      { historical: true, gain: undefined, loss: undefined },
      {
        api: (api) =>
          api.get(ERP, () =>
            broken
              ? respond(500, { message: "Ledger is busy" })
              : { companyId: 1, mode: "erp", truncated: false, entries: [], accounts: [] }
          ),
      }
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load complete FX evidence");
    expect(screen.getAllByText("—")).toHaveLength(3);
    broken = false;
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    await page.user.click(screen.getByRole("button", { name: "Transaction history" }));
    expect(await screen.findByText("No recorded entries in this date range.")).toBeInTheDocument();
  });

  it("refuses evidence that belongs to another company", async () => {
    renderFx({}, { api: (api) => api.get(ERP, { companyId: 2, mode: "erp", truncated: false, entries: [] }) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Company context changed. Reopen the FX report.");
  });
});
