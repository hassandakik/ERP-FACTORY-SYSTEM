/**
 * Weekly bonus method: the setting in force for the chosen date, its saved
 * history, and the editor that starts a new version from a Monday. A flat fee
 * needs a real amount; a refusal keeps the entry open; view-only roles can
 * read the setting but not change it.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductionBonusWeeklyMethodPanel } from "@/pages/factory/productiontargets/ProductionBonusWeeklyMethodPanel";
import type { FakeHandler } from "../../fakeApi";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { choose, FACTORY_AXE } from "../invoices/factoryTestKit";

const METHOD = "/api/factory/production-target-bonuses/weekly-method";
const flat = { id: 8, method: "weekly_flat", flatBonusUsd: "25.00", effectiveWeek: "2026-11-09" };
const perBale = { id: 3, method: "per_extra_bale", flatBonusUsd: "0.00", effectiveWeek: "2026-10-05" };

const settings = (extra: object = {}) => ({
  currency: "USD",
  weekStart: "2026-11-16",
  effective: flat,
  history: [flat, perBale],
  historyTruncated: false,
  ...extra,
});

function mount(reply: FakeHandler = settings(), options: Partial<RenderPageOptions> = {}): RenderedPage {
  return renderPage(<ProductionBonusWeeklyMethodPanel initialDate="2026-11-18" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    ...options,
    api: (api) => {
      api.get(METHOD, reply);
      options.api?.(api);
    },
  });
}

async function edit(page: RenderedPage) {
  await screen.findByText("Configured method for week starting 2026-11-16");
  await page.user.click(screen.getByRole("button", { name: "Set method / flat fee" }));
  return within(await screen.findByRole("dialog", { name: "Weekly Production Targets bonus method" }));
}

describe("Weekly bonus method in force", () => {
  it("shows a flat fee and lists the saved versions", async () => {
    const page = mount();
    expect(await screen.findByText("$25.00 per eligible worker/week")).toBeInTheDocument();
    expect(page.api.callsTo("GET", METHOD)[0].query.toString()).toBe("asOf=2026-11-18");
    expect(screen.getByText("Saved method history (2)")).toBeInTheDocument();
    expect(screen.getByText("Week of 2026-11-09 · Weekly flat").parentElement).toHaveTextContent("$25.00");
    expect(screen.getByText("Week of 2026-10-05 · Per extra bale").parentElement).toHaveTextContent("Existing rates");
  });

  it("marks a shortened history and shows no history when nothing was saved", async () => {
    const first = mount(settings({ historyTruncated: true }));
    expect(await screen.findByText("Saved method history (2+)")).toBeInTheDocument();
    first.unmount();

    mount(settings({ effective: { ...perBale, id: null, effectiveWeek: null }, history: [] }));
    expect(await screen.findByText("Per extra bale (existing)")).toBeInTheDocument();
    expect(screen.queryByText(/Saved method history/)).not.toBeInTheDocument();
  });

  it("asks for a date when it is cleared, and reads the setting of another date", async () => {
    const page = mount();
    await screen.findByText("Weekly flat bonus");
    const asOf = screen.getByLabelText("Weekly bonus settings as of");
    fireEvent.change(asOf, { target: { value: "" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a valid date.");
    expect(page.api.callsTo("GET", METHOD)).toHaveLength(1);

    fireEvent.change(asOf, { target: { value: "2026-11-02" } });
    await waitFor(() => expect(page.api.callsTo("GET", METHOD)).toHaveLength(2));
    expect(page.api.callsTo("GET", METHOD)[1].query.get("asOf")).toBe("2026-11-02");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows why the setting could not be read and offers no editing", async () => {
    mount(respond(500, { message: "Cannot load weekly bonus settings" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Cannot load weekly bonus settings");
    expect(screen.getByRole("button", { name: "Set method / flat fee" })).toBeDisabled();
  });

  it("lets a view-only role read the setting without an edit button", async () => {
    mount(settings(), { role: "View Only" });
    expect(await screen.findByText("Weekly flat bonus")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Set method / flat fee" })).not.toBeInTheDocument();
  });
});

describe("Weekly bonus method editor", () => {
  it("starts from the flat fee in force and saves the corrected amount for that week", async () => {
    const page = mount(settings(), { api: (api) => api.post(METHOD, { ok: true }) });
    const dialog = await edit(page);
    const amount = dialog.getByLabelText("Weekly flat bonus USD");
    const save = dialog.getByRole("button", { name: "Save week setting" });
    expect(dialog.getByLabelText("Type bonus week date")).toHaveValue("2026-11-16");
    expect(amount).toHaveValue("25.00");

    await page.user.clear(amount);
    expect(save).toBeDisabled();
    await page.user.type(amount, "0");
    expect(save).toBeDisabled();
    await page.user.clear(amount);
    await page.user.type(amount, "30.5");
    await page.user.type(dialog.getByLabelText("Weekly bonus method note"), "Peak season");
    await page.user.click(save);

    expect(await screen.findByText("Weekly bonus method saved")).toBeInTheDocument();
    expect(page.sent("POST", METHOD)).toEqual([
      {
        effectiveWeek: "2026-11-16",
        method: "weekly_flat",
        flatBonusUsd: "30.5",
        note: "Peak season",
        requestKey: expect.stringMatching(/^[A-Za-z0-9_-]{8,128}$/),
      },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("asks for an amount when a week moves from per extra bale to a flat fee", async () => {
    const page = mount(settings({ effective: perBale }), { api: (api) => api.post(METHOD, { ok: true }) });
    const dialog = await edit(page);
    await choose(page, dialog.getByRole("combobox", { name: "Bonus calculation method" }), "Weekly flat bonus (new)");
    const save = dialog.getByRole("button", { name: "Save week setting" });
    expect(dialog.getByLabelText("Weekly flat bonus USD")).toHaveValue("0.00");
    expect(save).toBeDisabled();
    await page.user.clear(dialog.getByLabelText("Weekly flat bonus USD"));
    await page.user.type(dialog.getByLabelText("Weekly flat bonus USD"), "12");
    await page.user.click(save);
    await waitFor(() => expect(page.sent("POST", METHOD)).toHaveLength(1));
    expect(page.sent("POST", METHOD)[0]).toMatchObject({ method: "weekly_flat", flatBonusUsd: "12" });
  });

  it("sends no fee when the method goes back to per extra bale", async () => {
    const page = mount(settings(), { api: (api) => api.post(METHOD, { ok: true }) });
    const dialog = await edit(page);
    await choose(page, dialog.getByRole("combobox", { name: "Bonus calculation method" }), "Per extra bale (existing)");
    expect(dialog.queryByLabelText("Weekly flat bonus USD")).not.toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Save week setting" }));
    await waitFor(() => expect(page.sent("POST", METHOD)).toHaveLength(1));
    expect(page.sent("POST", METHOD)[0]).toMatchObject({ method: "per_extra_bale", flatBonusUsd: "0.00", note: "" });
  });

  it("keeps an unreadable week as typed and refuses to save it", async () => {
    const page = mount();
    const dialog = await edit(page);
    const week = dialog.getByLabelText("Type bonus week date");
    await page.user.clear(week);
    await page.user.type(week, "31/12/2026");
    await page.user.tab();
    expect(week).toHaveValue("31/12/2026");
    expect(dialog.getByLabelText("Choose bonus week date from calendar")).toHaveValue("");
    expect(dialog.getByRole("button", { name: "Save week setting" })).toBeDisabled();
  });

  it("keeps the entry open with the server's reason when saving is refused", async () => {
    const page = mount(settings(), {
      api: (api) => api.post(METHOD, respond(409, { message: "This week already has approved bonuses" })),
    });
    const dialog = await edit(page);
    await page.user.click(dialog.getByRole("button", { name: "Save week setting" }));
    expect(await screen.findByText("This week already has approved bonuses")).toBeInTheDocument();
    expect(dialog.getByLabelText("Weekly flat bonus USD")).toHaveValue("25.00");
  });

  it("closes on Escape and on Cancel without saving", async () => {
    const page = mount();
    await edit(page);
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const dialog = await edit(page);
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });
});
