/** Setting exchange rates: company settings, the once-a-day prompt, and the rate box on vouchers. */
import { useState } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DailyRateModal } from "@/components/DailyRateModal";
import { ExchangeRateInput } from "@/components/ExchangeRateInput";
import { ExchangeRateSettings } from "@/components/ExchangeRateSettings";
import { OPEN_DAILY_RATE_EDITOR_EVENT } from "@/lib/exchangeRateEditors";
import { queryClient } from "@/lib/queryClient";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const RATES = "/api/exchange-rates";
const CFA = { base: "USD", display: "CFA", rate: 600 };
const saved = { id: 5, fromCurrency: "USD", toCurrency: "CFA", rate: "600.000000", effectiveDate: "2026-06-10" };

function renderSettings(today: object, history: object[], options: RenderPageOptions = {}) {
  return renderPage(<ExchangeRateSettings />, {
    currency: CFA,
    ...options,
    api: (api) => {
      api.get(`${RATES}/check-today`, today);
      api.get(RATES, history);
      api.get(`${RATES}/latest`, history[0] ?? null);
      options.api?.(api);
    },
  });
}

describe("Exchange rate settings", () => {
  it("says so when the company has a single currency", async () => {
    renderPage(<ExchangeRateSettings />);
    expect(await screen.findByText("Multi-currency is not enabled for this company.")).toBeInTheDocument();
  });

  it("validates and saves a rate for the business date and reports the revaluation", async () => {
    const page = renderSettings({ today: "2026-06-15", hasRate: false }, [saved], {
      api: (api) =>
        api.post(RATES, {
          id: 6,
          fxRevaluation: { status: "posted", voucherNumber: "JV-9", netGainUsd: "-12.5", lines: [{}, {}] },
        }),
    });
    expect(await screen.findByTestId("exchange-rate-not-today")).toHaveTextContent(
      "No rate recorded for 2026-06-15. The most recent earlier rate remains available"
    );
    expect(await screen.findByTestId("row-exchange-rate-5")).toHaveTextContent("1 USD = 600 CFA");
    await page.user.click(screen.getByTestId("button-add-exchange-rate"));
    expect(screen.getByLabelText("Effective Date")).toHaveValue("2026-06-15");
    await page.user.click(screen.getByRole("button", { name: "Save Rate" }));
    expect(await screen.findByText(/Enter a positive rate/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.type(screen.getByLabelText("1 USD = X CFA"), "612.5");
    fireEvent.change(screen.getByLabelText("Effective Date"), { target: { value: "2026-06-14" } });
    await page.user.click(screen.getByRole("button", { name: "Save Rate" }));
    expect(await screen.findByText("Exchange rate saved")).toBeInTheDocument();
    expect(screen.getByText(/FX revaluation JV-9 posted for 2 account\(s\): FX loss \$12\.50/)).toBeInTheDocument();
    expect(page.sent("POST", RATES)).toEqual([
      { fromCurrency: "USD", toCurrency: "CFA", rate: "612.5", effectiveDate: "2026-06-14" },
    ]);
    await waitFor(() => expect(screen.queryByTestId("input-exchange-rate")).not.toBeInTheDocument());
  });

  it("keeps the form open when the server refuses, and Cancel closes it", async () => {
    const page = renderSettings({ today: "2026-06-15", hasRate: true }, [], {
      api: (api) => api.post(RATES, respond(409, { message: "Period is locked" })),
    });
    act(() => void queryClient.invalidateQueries({ queryKey: [`${RATES}/latest`] }));
    expect(await screen.findByText(/Set a rate before accepting foreign-currency transactions/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("button-add-exchange-rate")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-add-exchange-rate"));
    await page.user.type(screen.getByTestId("input-exchange-rate"), "600");
    await page.user.click(screen.getByTestId("button-save-exchange-rate"));
    expect(await screen.findByText(/Period is locked/)).toBeInTheDocument();
    expect(screen.getByTestId("input-exchange-rate")).toHaveValue("600");
    await page.user.click(screen.getByTestId("button-cancel-exchange-rate"));
    expect(screen.queryByTestId("input-exchange-rate")).not.toBeInTheDocument();
  });

  it("does not offer rate entry to a role that cannot set rates", async () => {
    renderSettings({ today: "2026-06-15", hasRate: false }, [], { role: "View Only" });
    await waitFor(() => expect(screen.getByTestId("exchange-rate-not-today")).toBeInTheDocument());
    act(() => void queryClient.invalidateQueries({ queryKey: [`${RATES}/latest`] }));
    expect(await screen.findByText(/Ask an Admin or Owner to set a rate/)).toBeInTheDocument();
    expect(screen.getByTestId("exchange-rate-not-today")).toHaveTextContent("No usable rate is available");
    expect(screen.queryByTestId("button-add-exchange-rate")).not.toBeInTheDocument();
  });
});

function renderDaily(check: object, options: RenderPageOptions = {}) {
  return renderPage(<DailyRateModal companyId={1} />, {
    currency: CFA,
    ...options,
    api: (api) => {
      api.get(`${RATES}/check-today`, check);
      api.post(RATES, { id: 9, fxRevaluation: { status: "nothing_to_post" } });
      options.api?.(api);
    },
  });
}
const noRate = { today: "2026-06-15", hasRate: false, latestRate: { rate: "600", effectiveDate: "2026-06-10" } };

/** An opening dialog ignores clicks until its layer is active, which can come after it is first shown. */
async function openPrompt(name: string) {
  const dialog = await screen.findByRole("dialog", { name });
  await waitFor(() => expect(dialog).toHaveStyle({ pointerEvents: "auto" }));
  return within(dialog);
}

describe("Daily rate prompt", () => {
  it("offers the last rate and saves it as today's", async () => {
    const page = renderDaily(noRate);
    const dialog = await openPrompt("Set Today's Exchange Rate");
    expect(dialog.getByText("1 USD = 600 CFA")).toBeInTheDocument();
    expect(dialog.getByTestId("input-daily-rate")).toHaveValue("600");
    await page.user.click(dialog.getByRole("button", { name: "Use Previous Rate" }));
    expect(await screen.findByText("Today's exchange rate has been set")).toBeInTheDocument();
    expect(page.sent("POST", RATES)).toEqual([
      { fromCurrency: "USD", toCurrency: "CFA", rate: "600", effectiveDate: "2026-06-15", daily: true },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(localStorage.getItem("daily-rate-done-1-2026-06-15")).toBe("1");
  });

  it("validates a typed rate and stays open when saving fails", async () => {
    const page = renderDaily(noRate, { api: (api) => api.post(RATES, respond(409, { message: "Day is closed" })) });
    const input = (await openPrompt("Set Today's Exchange Rate")).getByTestId("input-daily-rate");
    await page.user.clear(input);
    await page.user.click(screen.getByRole("button", { name: "Set Today's Rate" }));
    expect(await screen.findByText(/Enter a positive rate/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.type(input, "605");
    await page.user.click(screen.getByRole("button", { name: "Set Today's Rate" }));
    expect(await screen.findByText(/Day is closed/)).toBeInTheDocument();
    expect(page.sent("POST", RATES)).toHaveLength(1);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("can be skipped when there is no earlier rate", async () => {
    const page = renderDaily({ today: "2026-06-15", hasRate: false });
    const dialog = await openPrompt("Set Today's Exchange Rate");
    await page.user.click(dialog.getByRole("button", { name: "Skip for Now" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });

  it("stays quiet once today's rate exists, but can be opened to change it", async () => {
    const page = renderDaily({ ...noRate, hasRate: true });
    await waitFor(() => expect(localStorage.getItem("daily-rate-done-1-2026-06-15")).toBe("1"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event(OPEN_DAILY_RATE_EDITOR_EVENT)));
    const dialog = await openPrompt("Change Today's Exchange Rate");
    expect(dialog.getByText(/Current rate/)).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });

  it("never asks a view-only user", async () => {
    const page = renderDaily(noRate, { role: "View Only" });
    await waitFor(() => expect(page.api.callsTo("GET", "/api/auth/me").length).toBeGreaterThanOrEqual(0));
    act(() => void window.dispatchEvent(new Event(OPEN_DAILY_RATE_EDITOR_EVENT)));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(page.api.callsTo("GET", `${RATES}/check-today`)).toEqual([]);
  });
});

describe("Voucher rate box", () => {
  function RateHost({ start, currency = "CFA" }: { start: number | null; currency?: "USD" | "CFA" }) {
    const [rate, setRate] = useState(start);
    return (
      <>
        <label>
          <ExchangeRateInput value={rate} onChange={setRate} selectedCurrency={currency} />
        </label>
        <output data-testid="rate">{rate === null ? "none" : rate}</output>
        <button onClick={() => setRate(700)}>Load draft</button>
      </>
    );
  }

  it("starts from the company rate and reports only usable rates", async () => {
    const page = renderPage(<RateHost start={null} />, { currency: { ...CFA, selected: "CFA" } });
    const input = await screen.findByTestId("input-exchange-rate");
    await waitFor(() => expect(input).toHaveValue("600"));
    expect(screen.getByTestId("rate")).toHaveTextContent("600");
    await page.user.clear(input);
    expect(screen.getByTestId("rate")).toHaveTextContent("none");
    await page.user.type(input, "0");
    expect(screen.getByTestId("rate")).toHaveTextContent("none");
    await page.user.type(input, ".5");
    expect(screen.getByTestId("rate")).toHaveTextContent("0.5");
    await page.user.click(screen.getByRole("button", { name: "Load draft" }));
    expect(input).toHaveValue("0.5");
  });

  it("follows the voucher's own rate until the user types one", async () => {
    const page = renderPage(<RateHost start={650} currency="USD" />, { currency: CFA });
    const input = await screen.findByTestId("input-exchange-rate");
    expect(input).toHaveValue("650");
    await page.user.click(screen.getByRole("button", { name: "Load draft" }));
    expect(input).toHaveValue("700");
  });
});
