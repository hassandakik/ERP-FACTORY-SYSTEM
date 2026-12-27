/**
 * Saving pressing hourly KG targets: the exact request for one hour and for a
 * weekday schedule, entries that are refused before anything is sent, and what
 * the supervisor sees (and keeps) when the server says no.
 */
import { screen, waitFor, within } from "@testing-library/react";
import PressingHourlyTargets from "@/pages/factory/bale-stock-entry/PressingHourlyTargets";
import type { PressingHourlySnapshot } from "@/pages/factory/pressing-scanner/pressingHourlyKpi";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const ENDPOINT = "/api/factory/pressing-machines/report/hourly-targets";
const SCHEDULE = `${ENDPOINT}/daily-schedule`;
const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

// Sunday 08 Nov 2026 in Beirut (UTC+2); 06:00Z is the 08:00 hour.
const snapshot: PressingHourlySnapshot = {
  day: "2026-11-08",
  serverNow: "2026-11-08T08:30:00.000Z",
  canEdit: true,
  workers: [
    { userId: "p1", slot: "P1", name: "Sami", targetKgPerHour: 700 },
    { userId: "p2", slot: "P2", name: "Rami", targetKgPerHour: 700 },
  ],
  hours: [{ hourStart: "2026-11-08T06:00:00.000Z", userId: "p1", kg: "650", bales: 14 }],
  hourlyTargetsKg: { "8": 900 },
};

function open(data: PressingHourlySnapshot = snapshot, api?: RenderPageOptions["api"]) {
  return renderPage(<PressingHourlyTargets active companyId={1} />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api: (fake) => {
      fake.get(ENDPOINT, data);
      api?.(fake);
    },
  });
}
const hourField = () => screen.findByRole("textbox", { name: /^Hourly target for 08:00/ });
const bodies = (page: ReturnType<typeof open>, path: string) => page.sent("PUT", path);

async function openSchedule(page: ReturnType<typeof open>) {
  await page.user.click(await screen.findByTestId("pressing-open-daily-schedule"));
  return within(await screen.findByRole("dialog", { name: "Weekly KG schedule" }));
}

describe("One hour's target", () => {
  it("saves the day, Beirut hour and KG, then follows the server's value", async () => {
    let target = 900;
    const page = open(snapshot, (api) => {
      api.get(ENDPOINT, () => ({ ...snapshot, hourlyTargetsKg: { "8": target } }));
      api.put(ENDPOINT, () => {
        target = 925;
        return { saved: true };
      });
    });
    const field = await hourField();
    await page.user.clear(field);
    await page.user.type(field, "950{Enter}");
    expect(await screen.findByText("Hourly target saved")).toBeInTheDocument();
    expect(bodies(page, ENDPOINT)).toEqual([{ day: "2026-11-08", hour: 8, targetKgPerHour: 950 }]);
    await waitFor(() => expect(field).toHaveValue("925"));
  });

  it("refuses an empty target without sending it, and Escape restores the saved one", async () => {
    const page = open();
    const field = await hourField();
    await page.user.clear(field);
    await page.user.keyboard("{Enter}");
    expect(await screen.findByText("Invalid target")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.type(field, "{Escape}");
    expect(field).toHaveValue("900");
  });

  it.each([
    ["the server's reason", respond(403, { message: "Only a supervisor can set targets" }), "Only a supervisor can"],
    ["a plain message when the reply is not JSON", new Response("<html>", { status: 502 }), "Could not save hourly"],
  ])("keeps the typed target and shows %s", async (_case, reply, message) => {
    const page = open(snapshot, (api) => api.put(ENDPOINT, reply));
    const field = await hourField();
    await page.user.clear(field);
    await page.user.type(field, "800");
    await page.user.click(screen.getByRole("button", { name: /^Save target for 08:00/ }));
    expect(await screen.findByText("Target not saved")).toBeInTheDocument();
    expect(screen.getByText(new RegExp(message))).toBeInTheDocument();
    expect(field).toHaveValue("800");
  });
});

describe("Weekly schedule", () => {
  it("starts on Monday when today is Sunday, filled with the workers' shared target", async () => {
    const page = open(snapshot, (api) => api.put(SCHEDULE, { saved: true }));
    const dialog = await openSchedule(page);
    expect(dialog.getByRole("radio", { name: "Monday" })).toBeChecked();
    await page.user.click(dialog.getByRole("button", { name: "Save Monday schedule" }));
    expect(await screen.findByText("Monday schedule saved")).toBeInTheDocument();
    expect(bodies(page, SCHEDULE)).toEqual([{ weekday: 1, targetsKg: HOURS.map(() => 700) }]);
  });

  it("falls back to 850 KG when the workers' own targets differ", async () => {
    const workers = [snapshot.workers[0], { ...snapshot.workers[1], targetKgPerHour: 600 }];
    const page = open({ ...snapshot, workers, serverNow: "2026-11-10T08:30:00.000Z" });
    const dialog = await openSchedule(page);
    expect(dialog.getByRole("radio", { name: "Tuesday" })).toBeChecked();
    expect(dialog.getByLabelText("Tuesday target for 07:00–08:00")).toHaveValue("850");
  });

  it("names the hour that is missing its target and sends nothing", async () => {
    const page = open();
    const dialog = await openSchedule(page);
    await page.user.clear(dialog.getByLabelText("Monday target for 09:00–10:00"));
    await page.user.click(dialog.getByRole("button", { name: "Save Monday schedule" }));
    expect(await screen.findByText("Invalid daily schedule")).toBeInTheDocument();
    expect(screen.getByText("09:00–10:00: enter a target between 0 and 100,000 KG.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it.each([
    ["the server's reason", respond(409, { message: "Schedule changed elsewhere" }), "Schedule changed elsewhere"],
    ["a plain message", new Response("", { status: 502 }), "Could not save recurring daily schedule"],
  ])("stays open and shows %s when the schedule is refused", async (_case, reply, message) => {
    const page = open(snapshot, (api) => api.put(SCHEDULE, reply));
    const dialog = await openSchedule(page);
    await page.user.click(dialog.getByRole("button", { name: "Save Monday schedule" }));
    expect(await screen.findByText("Daily schedule not saved")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Save Monday schedule" })).toBeEnabled();
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

it("offers another try when the hours cannot load", async () => {
  let fail = true;
  const page = open(snapshot, (api) => api.get(ENDPOINT, () => (fail ? respond(500, { message: "x" }) : snapshot)));
  const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 8000 });
  fail = false;
  await page.user.click(retry);
  expect(await hourField()).toHaveValue("900");
});
