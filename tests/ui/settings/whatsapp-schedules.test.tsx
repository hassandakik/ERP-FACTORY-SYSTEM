/** Scheduled WhatsApp messages: writing a schedule, choosing its groups, and what is refused. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ScheduledWhatsAppMessagesTab } from "@/pages/settings/ScheduledWhatsAppMessagesTab";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const SCHEDULES = "/api/whatsapp/message-schedules";
const RECIPIENTS = "/api/whatsapp/recipients";
const staff = { id: 1, name: "Factory Staff", chatId: "111@g.us", active: true, isGroup: true };
const drivers = { id: 2, name: "Drivers", chatId: "222@g.us", active: true, isGroup: true };
const person = { id: 3, name: "One Person", chatId: "333@c.us", active: true, isGroup: false };
const reminder = {
  id: "s1",
  title: "Morning reminder",
  message: "Please clock in",
  timezone: "Asia/Beirut",
  weeklyTimes: { "1": "08:00", "3": "10:30" },
  startDate: "2026-12-01",
  endDate: null,
  enabled: false,
  recipientIds: [1, 99],
  updatedAt: "2026-12-01T00:00:00Z",
};

function open(extra?: RenderPageOptions["api"], schedules: object[] = [reminder]) {
  return renderPage(<ScheduledWhatsAppMessagesTab />, {
    confirmHost: true,
    api: (api) => {
      api.get(SCHEDULES, schedules);
      api.get(`${SCHEDULES}/history`, []);
      api.get("/api/whatsapp/settings", { enabled: true, hasCredentials: true });
      api.get(RECIPIENTS, [staff, drivers, person]);
      extra?.(api);
    },
  });
}

async function startNew(page: RenderedPage) {
  await screen.findByText("Your scheduled messages");
  await page.user.click(screen.getByTestId("button-add-scheduled-whatsapp-message"));
  await page.user.type(await screen.findByLabelText("Schedule name"), "Payday");
  await page.user.type(screen.getByLabelText("WhatsApp message"), "Salaries are ready");
}
const saveSchedule = (page: RenderedPage) => page.user.click(screen.getByRole("button", { name: "Save schedule" }));

describe("Scheduled WhatsApp messages", () => {
  it("lists each schedule with its days, groups and state", async () => {
    open();
    expect(await screen.findByText("Morning reminder")).toBeInTheDocument();
    expect(screen.getByText("Paused")).toBeInTheDocument();
    expect(screen.getByText(/Mon 08:00 · Wed 10:30/)).toBeInTheDocument();
    expect(await screen.findByText(/Factory Staff, Removed group/)).toBeInTheDocument();
    expect(screen.getByText(/2026-12-01 to Ongoing/)).toBeInTheDocument();
  });

  it("creates a schedule with its own days, times, dates and groups", async () => {
    const page = open((api) => api.post(SCHEDULES, { id: "s2" }), []);
    await startNew(page);
    for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday"]) {
      await page.user.click(screen.getByRole("switch", { name: `Send on ${day}` }));
    }
    await page.user.click(screen.getByRole("switch", { name: "Send on Saturday" }));
    fireEvent.change(screen.getByLabelText("Friday time"), { target: { value: "16:45" } });
    // Clearing a time must not switch the day off or send a blank time.
    fireEvent.change(screen.getByLabelText("Friday time"), { target: { value: "" } });
    expect(screen.getByRole("switch", { name: "Send on Friday" })).toBeChecked();
    await page.user.clear(screen.getByLabelText("Timezone"));
    await page.user.type(screen.getByLabelText("Timezone"), "UTC");
    await page.user.type(screen.getByLabelText("Start date (optional)"), "2027-01-01");
    await page.user.type(screen.getByLabelText("End date (optional)"), "2027-02-01");
    await page.user.click(await screen.findByRole("checkbox", { name: "Select Factory Staff" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select Drivers" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select Factory Staff" }));
    expect(screen.queryByRole("checkbox", { name: "Select One Person" })).not.toBeInTheDocument();
    await saveSchedule(page);
    expect(await screen.findByText("WhatsApp message schedule saved")).toBeInTheDocument();
    expect(page.sent("POST", SCHEDULES)).toEqual([
      {
        title: "Payday",
        message: "Salaries are ready",
        timezone: "UTC",
        weeklyTimes: { "5": "16:45", "6": "09:00" },
        startDate: "2027-01-01",
        endDate: "2027-02-01",
        enabled: true,
        recipientIds: [2],
      },
    ]);
    expect(screen.queryByLabelText("Schedule name")).not.toBeInTheDocument();
  });

  it("refuses a schedule without text or without a group", async () => {
    const page = open(undefined, []);
    await startNew(page);
    await saveSchedule(page);
    expect(await screen.findByText("Select at least one day and WhatsApp group")).toBeInTheDocument();
    await page.user.clear(screen.getByLabelText("Schedule name"));
    await saveSchedule(page);
    expect(await screen.findByText("Enter a title and message")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("edits an existing schedule in place, and keeps it open when the server refuses", async () => {
    let refuse = true;
    const page = open((api) => api.put(`${SCHEDULES}/s1`, () => (refuse ? respond(400, { message: "Bad zone" }) : {})));
    await page.user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Schedule name")).toHaveValue("Morning reminder");
    await page.user.type(screen.getByLabelText("WhatsApp message"), " now");
    await saveSchedule(page);
    expect(await screen.findByText("Unable to save")).toBeInTheDocument();
    refuse = false;
    await saveSchedule(page);
    await waitFor(() => expect(screen.queryByLabelText("Schedule name")).not.toBeInTheDocument());
    expect(page.sent("PUT", `${SCHEDULES}/s1`)[1]).toMatchObject({
      message: "Please clock in now",
      weeklyTimes: reminder.weeklyTimes,
      enabled: false,
      recipientIds: [1, 99],
    });
  });

  it("closes the editor on Cancel without saving", async () => {
    const page = open();
    await startNew(page);
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Schedule name")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("deletes only after confirmation", async () => {
    let refuse = true;
    const page = open((api) => api.delete(`${SCHEDULES}/s1`, () => (refuse ? respond(400, { message: "Busy" }) : {})));
    const remove = async (answer: string) => {
      await page.user.click(await screen.findByRole("button", { name: "Delete Morning reminder" }));
      await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: answer }));
    };
    await remove("Cancel");
    expect(page.writes()).toEqual([]);
    await remove("Delete");
    expect(await screen.findByText("Unable to delete")).toBeInTheDocument();
    refuse = false;
    await remove("Delete");
    expect(await screen.findByText("Schedule deleted")).toBeInTheDocument();
  });

  it("warns when WhatsApp is off or no group is saved, and retries a failed list", async () => {
    let failing = true;
    const page = open((api) => {
      api.get("/api/whatsapp/settings", { enabled: false, hasCredentials: true });
      api.get(RECIPIENTS, [person]);
      api.get(SCHEDULES, () => (failing ? respond(500, { message: "down" }) : []));
    });
    expect(await screen.findByText(/require the main WhatsApp connection/)).toBeInTheDocument();
    expect(screen.getByText(/No WhatsApp groups are saved/)).toBeInTheDocument();
    const retry = await screen.findByRole("button", { name: "Try again" });
    failing = false;
    await page.user.click(retry);
    expect(await screen.findByText("No scheduled messages yet.")).toBeInTheDocument();
  });
});

describe("Choosing WhatsApp groups", () => {
  const nightShift = { id: 7, name: "Night Shift", chatId: "777@g.us", active: true, isGroup: true };

  it("finds connected groups, leaves out saved ones and people, and selects the one added", async () => {
    let saved: object[] = [staff];
    const page = open((api) => {
      api.get(RECIPIENTS, () => saved);
      api.get("/api/whatsapp/chats", [
        { id: "777@g.us", name: "Night Shift", type: "group" },
        { id: "888@g.us", name: "Accounts", type: "unknown" },
        { id: "111@g.us", name: "Factory Staff", type: "group" },
        { id: "9@c.us", name: "Somebody", type: "user" },
      ]);
      api.post(RECIPIENTS, () => {
        saved = [staff, nightShift];
        return nightShift;
      });
    }, []);
    await startNew(page);
    await page.user.click(screen.getByTestId("button-scheduled-wa-find-groups"));
    const found = within(await screen.findByTestId("scheduled-wa-available-groups"));
    expect(await found.findByText("2 to add")).toBeInTheDocument();
    expect(found.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
      "Add Accounts",
      "Add Night Shift",
    ]);
    await page.user.click(found.getByRole("button", { name: "Add Night Shift" }));
    expect(await screen.findByRole("checkbox", { name: "Select Night Shift" })).toBeChecked();
    expect(page.sent("POST", RECIPIENTS)).toEqual([{ name: "Night Shift", chatId: "777@g.us" }]);
    await page.user.type(screen.getByTestId("input-scheduled-wa-group-search"), "zzz");
    expect(screen.getByText("No saved groups match your search.")).toBeInTheDocument();
    expect(found.getByText("No additional connected WhatsApp groups match the search.")).toBeInTheDocument();
  });

  it("adds a group by chat ID, refusing IDs that are not groups", async () => {
    const page = open((api) => api.post(RECIPIENTS, nightShift));
    await startNew(page);
    const name = screen.getByLabelText("Group name");
    const chatId = screen.getByLabelText("Group chat ID");
    const add = screen.getByTestId("button-scheduled-wa-add-manual-group");
    await page.user.type(name, "Night Shift");
    await page.user.type(chatId, "333@c.us");
    await page.user.click(add);
    expect(await screen.findByText("Invalid group chat ID")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.clear(chatId);
    await page.user.type(chatId, "111@g.us");
    await page.user.click(add);
    expect(await screen.findByText("Existing group selected")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select Factory Staff" })).toBeChecked();
    expect(page.writes()).toEqual([]);
    await page.user.type(name, "Night Shift");
    await page.user.type(chatId, "777@g.us");
    await page.user.click(add);
    expect(await screen.findByText("Group added and selected")).toBeInTheDocument();
    expect(page.sent("POST", RECIPIENTS)).toEqual([{ name: "Night Shift", chatId: "777@g.us" }]);
  });

  it("explains a failed lookup and a refused group", async () => {
    const page = open((api) => {
      api.get("/api/whatsapp/chats", respond(502, { message: "Green API offline" }));
      api.post(RECIPIENTS, respond(400, { message: "Already used elsewhere" }));
    });
    await startNew(page);
    await page.user.click(screen.getByTestId("button-scheduled-wa-find-groups"));
    expect(await screen.findByText(/Unable to load WhatsApp groups/)).toHaveTextContent("Green API offline");
    await page.user.type(screen.getByLabelText("Group name"), "Night Shift");
    await page.user.type(screen.getByLabelText("Group chat ID"), "777@g.us");
    await page.user.click(screen.getByTestId("button-scheduled-wa-add-manual-group"));
    expect(await screen.findByText("Could not add WhatsApp group")).toBeInTheDocument();
  });
});
