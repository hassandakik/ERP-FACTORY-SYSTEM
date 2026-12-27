/** Settings that drive automatic accounting: exchange rates, POS auto-transfer and recurring journals. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FxRatesCard } from "@/pages/settings/FxRatesCard";
import { IntercompanyPosTab } from "@/pages/settings/IntercompanyPosTab";
import { RecurringJournalsTab } from "@/pages/settings/RecurringJournalsTab";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

describe("Exchange rates", () => {
  const RATES = "/api/factory/fx-rates";
  const euro = { id: 5, currencyCode: "EUR", rateToUsd: "1.18", effectiveDate: "2026-12-01" };
  const open = (options: RenderPageOptions = {}, rates: object = [euro]) =>
    renderPage(<FxRatesCard />, {
      confirmHost: true,
      ...options,
      api: (api) => {
        api.get(RATES, rates);
        options.api?.(api);
      },
    });

  it("saves a typed rate in upper case and clears the form", async () => {
    const page = open({ api: (api) => api.post(RATES, { id: 6 }) });
    expect(await screen.findByText("1.1800")).toBeInTheDocument();
    const currency = screen.getByTestId("input-fxrate-currency");
    await page.user.type(currency, "gbp");
    await page.user.type(screen.getByTestId("input-fxrate-rate"), "1.31");
    await page.user.click(screen.getByTestId("button-add-fxrate"));
    expect(await screen.findByText("Rate saved")).toBeInTheDocument();
    expect(page.sent("POST", RATES)).toEqual([{ currencyCode: "GBP", rateToUsd: "1.31" }]);
    expect(currency).toHaveValue("");
  });

  it("sends nothing for a missing currency or a rate that is not positive", async () => {
    const page = open();
    const add = await screen.findByTestId("button-add-fxrate");
    await page.user.click(add);
    expect(await screen.findByText(/^Enter a valid currency code/)).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-fxrate-currency"), "GBP");
    await page.user.type(screen.getByTestId("input-fxrate-rate"), "0");
    await page.user.click(add);
    expect(await screen.findByText("Enter a positive rate")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("says whether today's market rate was saved or already there", async () => {
    let created = true;
    const page = open({ api: (api) => api.post(`${RATES}/fetched`, () => ({ created })) });
    const save = await screen.findByTestId("button-save-fetched-fxrate");
    await page.user.click(save);
    expect(page.writes()).toEqual([]);
    await page.user.type(screen.getByTestId("input-fxrate-currency"), "EUR");
    await page.user.click(save);
    expect(await screen.findByText("Market rate saved")).toBeInTheDocument();
    created = false;
    await page.user.click(save);
    expect(await screen.findByText("A market rate is already saved for today")).toBeInTheDocument();
    expect(page.sent("POST", `${RATES}/fetched`)).toEqual([{ currencyCode: "EUR" }, { currencyCode: "EUR" }]);
  });

  it("removes a rate only after confirmation and explains that used rates are archived", async () => {
    const page = open({ api: (api) => api.delete(`${RATES}/row/5`, { id: 5, archived: true }) });
    await page.user.click(await screen.findByTestId("button-delete-fxrate-5"));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("2026-12-01");
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-fxrate-5"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remove" }));
    expect(await screen.findByText(/historical record was archived/)).toBeInTheDocument();
  });

  it.each([
    ["button-add-fxrate", RATES, "Failed to save rate"],
    ["button-save-fetched-fxrate", `${RATES}/fetched`, "Failed to save market rate"],
  ])("shows the server's reason when %s fails", async (button, url, title) => {
    const page = open({ api: (api) => api.post(url, respond(400, { message: "Period is closed" })) });
    await page.user.type(await screen.findByTestId("input-fxrate-currency"), "EUR");
    await page.user.type(screen.getByTestId("input-fxrate-rate"), "1.2");
    await page.user.click(screen.getByTestId(button));
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText(/Period is closed/)).toBeInTheDocument();
  });

  it("lets an accountant read the rates but not change them", async () => {
    open({ role: "Accountant" });
    expect(await screen.findByText("1.1800")).toBeInTheDocument();
    expect(screen.queryByTestId("button-add-fxrate")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-delete-fxrate-5")).not.toBeInTheDocument();
  });

  it("offers a retry when the rates cannot be loaded", async () => {
    let failing = true;
    const page = open({
      api: (api) => api.get(RATES, () => (failing ? respond(500, { message: "down" }) : [])),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    failing = false;
    await page.user.click(retry);
    expect(await screen.findByText("No rates configured yet. Add one below.")).toBeInTheDocument();
  });
});

describe("POS auto-transfer", () => {
  const CONFIG = "/api/intercompany-pos-config";
  const saved = {
    destCompanyId: 2,
    sourceIntercoAccountId: 10,
    destIntercoAccountId: 20,
    enabled: true,
    skipSourceVoucher: false,
  };
  const open = (config: object | null, extra?: RenderPageOptions["api"]) =>
    renderPage(<IntercompanyPosTab />, {
      api: (api) => {
        api.get(CONFIG, config);
        api.get("/api/companies", [
          { id: 1, name: "Test Co" },
          { id: 2, name: "Branch Co" },
          { id: 3, name: "Third Co" },
        ]);
        api.get("/api/ledger-accounts", [{ id: 10, name: "Due from branch" }]);
        api.get(`${CONFIG}/dest-accounts`, ({ query }) => [
          { id: Number(query.get("companyId")) * 10, name: `Due to HQ ${query.get("companyId")}` },
        ]);
        extra?.(api);
      },
    });

  it("opens a saved setup complete, so one switch can be changed and saved", async () => {
    const page = open(saved, (api) => api.put(CONFIG, saved));
    await waitFor(() => expect(screen.getByTestId("select-dest-account-trigger")).toHaveTextContent("Due to HQ 2"));
    expect(screen.getByTestId("select-src-account-trigger")).toHaveTextContent("Due from branch");
    await page.user.click(screen.getByTestId("switch-interco-skip-source"));
    await page.user.click(screen.getByTestId("button-save-interco-config"));
    expect(await screen.findByText("Intercompany POS transfer config saved.")).toBeInTheDocument();
    expect(page.sent("PUT", CONFIG)).toEqual([{ ...saved, skipSourceVoucher: true }]);
  });

  it("clears the destination account when another company is chosen", async () => {
    const page = open(saved);
    await waitFor(() => expect(screen.getByTestId("select-dest-account-trigger")).toHaveTextContent("Due to HQ 2"));
    await page.user.click(screen.getByTestId("select-dest-company-trigger"));
    expect(screen.queryByTestId("option-dest-company-1")).not.toBeInTheDocument();
    await page.user.click(await screen.findByTestId("option-dest-company-3"));
    expect(screen.getByTestId("select-dest-account-trigger")).toHaveTextContent("Select account…");
    expect(screen.getByTestId("button-save-interco-config")).toBeDisabled();
  });

  it("sets up a company that has no configuration and shows why a save was refused", async () => {
    const page = open(null, (api) => api.put(CONFIG, respond(400, { message: "Account is closed" })));
    expect(await screen.findByText("Select a destination company first.")).toBeInTheDocument();
    expect(screen.queryByText("Current Configuration")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("select-dest-company-trigger"));
    await page.user.click(await screen.findByTestId("option-dest-company-2"));
    await page.user.click(screen.getByTestId("select-src-account-trigger"));
    await page.user.click(await screen.findByTestId("option-src-account-10"));
    await waitFor(() => expect(screen.getByTestId("select-dest-account-trigger")).toBeEnabled());
    await page.user.click(screen.getByTestId("select-dest-account-trigger"));
    await page.user.click(await screen.findByTestId("option-dest-account-20"));
    await page.user.click(screen.getByTestId("button-save-interco-config"));
    expect(await screen.findByText("Account is closed")).toBeInTheDocument();
    expect(page.sent("PUT", CONFIG)).toEqual([saved]);
  });

  it.each([
    [{ datesChecked: 3, datesRebuilt: 2, failedDates: [] }, "2 of 3 dates rebuilt."],
    [{ datesChecked: 3, datesRebuilt: 2, failedDates: ["2026-12-02"] }, "Failed dates: 2026-12-02"],
    [respond(409, { message: "Period is closed" }), /Period is closed/],
  ])("rebuilds a date range and reports the result", async (reply, message) => {
    const page = open(saved, (api) => api.post(`${CONFIG}/rebuild`, reply));
    const button = await screen.findByTestId("button-interco-rebuild");
    expect(button).toBeDisabled();
    await page.user.type(screen.getByTestId("input-interco-rebuild-from"), "2026-12-01");
    await page.user.type(screen.getByTestId("input-interco-rebuild-to"), "2026-12-03");
    await page.user.click(button);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(page.sent("POST", `${CONFIG}/rebuild`)).toEqual([{ fromDate: "2026-12-01", toDate: "2026-12-03" }]);
  });

  it("hides the rebuild tool while the transfer is off", async () => {
    open({ ...saved, enabled: false, skipSourceVoucher: true });
    expect(await screen.findByText("Disabled")).toBeInTheDocument();
    expect(screen.getByText("Yes (dest-only mode)")).toBeInTheDocument();
    expect(screen.queryByTestId("button-interco-rebuild")).not.toBeInTheDocument();
  });
});

describe("Recurring journals", () => {
  const URL = "/api/recurring-journals";
  const rent = {
    id: 4,
    sourceVoucherId: 90,
    sourceVoucherNumber: "JOURNAL-90",
    sourceVoucherDescription: "Warehouse rent",
    name: "Rent",
    descriptionTemplate: null,
    frequency: "monthly",
    scheduleRule: "month-end",
    timezone: "Asia/Beirut",
    currency: "USD",
    active: true,
    startDate: "2026-01-31",
    endDate: null,
    nextRunDate: "2026-12-31",
    lastRunDate: null,
    lastAttemptAt: null,
    lastError: "Period is closed",
  };
  const open = (extra?: RenderPageOptions["api"], journals: object[] = [rent]) =>
    renderPage(<RecurringJournalsTab />, {
      api: (api) => {
        api.get(URL, { recurringJournals: journals });
        extra?.(api);
      },
    });

  it("creates one from a posted voucher number and names the next posting date", async () => {
    const create = `${URL}/from-voucher-number`;
    const page = open((api) => api.post(create, { recurring: rent }), []);
    expect(await screen.findByText("No recurring journals yet")).toBeInTheDocument();
    const add = screen.getByTestId("button-add-recurring-journal");
    expect(add).toBeDisabled();
    const number = screen.getByLabelText("Source journal voucher number");
    await page.user.type(number, " JOURNAL-90 ");
    await page.user.clear(screen.getByLabelText("Timezone"));
    await page.user.type(screen.getByLabelText("Timezone"), "Africa/Kinshasa");
    await page.user.type(screen.getByLabelText("End date (optional)"), "2027-06-30");
    await page.user.type(screen.getByLabelText("Description template (optional)"), "Rent {{{{month}}");
    await page.user.click(add);
    expect(await screen.findByText("Next automatic posting: 2026-12-31.")).toBeInTheDocument();
    expect(page.sent("POST", create)).toEqual([
      {
        voucherNumber: "JOURNAL-90",
        timezone: "Africa/Kinshasa",
        endDate: "2027-06-30",
        descriptionTemplate: "Rent {{month}}",
      },
    ]);
    expect(number).toHaveValue("");
  });

  it("shows the last failure and pauses or resumes the schedule", async () => {
    let active = true;
    const page = open((api) => {
      api.get(URL, () => ({ recurringJournals: [{ ...rent, active }] }));
      api.patch(`${URL}/4`, () => {
        active = !active;
        return {};
      });
    });
    const card = await screen.findByTestId("recurring-journal-4");
    expect(card).toHaveTextContent("Last automatic run failed: Period is closed");
    expect(card).toHaveTextContent("Not posted yet");
    await page.user.click(within(card).getByRole("button", { name: "Pause" }));
    await page.user.click(await within(card).findByRole("button", { name: "Resume" }));
    expect(await within(card).findByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(page.sent("PATCH", `${URL}/4`)).toEqual([{ active: false }, { active: true }]);
  });

  it("saves edited settings and refreshes the accounts from the source voucher", async () => {
    const refresh = `${URL}/from-voucher/90`;
    const page = open((api) => {
      api.patch(`${URL}/4`, {});
      api.post(refresh, {});
    });
    const card = within(await screen.findByTestId("recurring-journal-4"));
    await page.user.type(card.getByLabelText("End date (optional)"), "2027-01-31");
    await page.user.type(card.getByLabelText("Description template"), "Rent");
    await page.user.clear(card.getByLabelText("Timezone"));
    await page.user.type(card.getByLabelText("Timezone"), "UTC");
    const edited = { timezone: "UTC", endDate: "2027-01-31", descriptionTemplate: "Rent" };
    await page.user.click(card.getByRole("button", { name: "Refresh Accounts & Amounts" }));
    expect(await screen.findByText("Accounts and amounts refreshed")).toBeInTheDocument();
    expect(page.sent("POST", refresh)).toEqual([edited]);
  });

  it("sends blank optional settings as empty, not as text", async () => {
    const page = open((api) => api.patch(`${URL}/4`, {}));
    const card = within(await screen.findByTestId("recurring-journal-4"));
    await page.user.click(card.getByRole("button", { name: "Save Settings" }));
    expect(await screen.findByText("Recurring journal updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${URL}/4`)).toEqual([
      { timezone: "Asia/Beirut", endDate: null, descriptionTemplate: null },
    ]);
  });

  it("keeps the typed values and shows the reason when a save is refused", async () => {
    const refused = respond(400, { message: "Unknown timezone" });
    const page = open((api) => {
      api.patch(`${URL}/4`, refused);
      api.post(`${URL}/from-voucher/90`, refused);
      api.post(`${URL}/from-voucher-number`, refused);
    });
    const card = within(await screen.findByTestId("recurring-journal-4"));
    await page.user.clear(card.getByLabelText("Timezone"));
    await page.user.type(card.getByLabelText("Timezone"), "Mars");
    await page.user.click(card.getByRole("button", { name: "Save Settings" }));
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    expect(card.getByLabelText("Timezone")).toHaveValue("Mars");
    await page.user.click(card.getByRole("button", { name: "Refresh Accounts & Amounts" }));
    expect(await screen.findByText("Refresh failed")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Source journal voucher number"), "JOURNAL-1");
    await page.user.click(screen.getByTestId("button-add-recurring-journal"));
    expect(await screen.findByText("Create failed")).toBeInTheDocument();
    expect(screen.getAllByText(/Unknown timezone/).length).toBeGreaterThan(0);
  });

  it("offers a retry when the list cannot be loaded", async () => {
    let failing = true;
    const page = open((api) =>
      api.get(URL, () => (failing ? respond(500, { message: "down" }) : { recurringJournals: [rent] }))
    );
    const retry = await screen.findByRole("button", { name: "Try again" });
    failing = false;
    await page.user.click(retry);
    expect(await screen.findByTestId("recurring-journal-4")).toBeInTheDocument();
  });
});
