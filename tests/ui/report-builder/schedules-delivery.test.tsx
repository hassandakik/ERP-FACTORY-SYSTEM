/** Report schedules, approved WhatsApp recipients and delivery of a validated report. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import {
  createScheduleSchema,
  listSchedulesSchema,
  setScheduleEnabledSchema,
  updateScheduleSchema,
} from "@shared/reportBuilder/scheduleCommands";
import {
  createRecipientSchema,
  listDeliveriesSchema,
  listRecipientsSchema,
  queueManualDeliverySchema,
  retryDeliverySchema,
  setRecipientEnabledSchema,
  setScheduleRecipientsSchema,
} from "@shared/reportBuilder/deliveryCommands";
import { generateReportSchema, reportPreviewPageSchema } from "@shared/reportBuilder/generationCommands";
import { respond } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import { definitionWith, previewPage, previewRun, STAMP, titleLabel, uuid } from "./reportFixtures";
import {
  click,
  command,
  expand,
  lastSent,
  openEditor,
  refused,
  region,
  sentCount,
  set,
  storedTemplate,
  type PilotPage,
} from "./reportBuilderWorld";

const LATER = "2026-06-02T10:00:00.000Z";
const recipient = (n: number, name: string, enabled = true) => ({
  companyId: 1,
  id: uuid(n),
  name,
  kind: "individual",
  chatId: `2507880000${n}@c.us`,
  enabled,
  updatedAt: STAMP,
});
const schedule = (changes = {}) => ({
  companyId: 1,
  id: uuid(200),
  templateId: uuid(1),
  versionId: uuid(101),
  name: "Month end",
  timezone: "Africa/Kigali",
  recurrence: { frequency: "monthly", time: "07:30", day: "last" },
  enabled: false,
  nextRunAt: null as string | null,
  updatedAt: STAMP,
  ...changes,
});
type Schedule = ReturnType<typeof schedule>;

function serve(api: FakeApi, schedules: Schedule[], recipients: ReturnType<typeof recipient>[], chosen: string[]) {
  const find = (id: string, expected: string) => schedules.find((s) => s.id === id && s.updatedAt === expected);
  command(api, "schedules/list", listSchedulesSchema, () => ({ items: schedules, next: null }));
  command(api, "schedules/create", createScheduleSchema, (input) => {
    schedules.push(schedule({ ...input, id: uuid(200 + schedules.length) }));
    return schedules[schedules.length - 1];
  });
  command(api, "schedules/update", updateScheduleSchema, ({ scheduleId, expectedUpdatedAt, ...input }) => {
    const row = find(scheduleId, expectedUpdatedAt);
    return row ? Object.assign(row, input, { updatedAt: LATER }) : refused();
  });
  command(api, "schedules/enabled", setScheduleEnabledSchema, (input) => {
    const row = find(input.scheduleId, input.expectedUpdatedAt);
    if (!row) return refused();
    const nextRunAt = input.enabled ? "2026-06-30T05:30:00.000Z" : null;
    return Object.assign(row, { enabled: input.enabled, nextRunAt, updatedAt: LATER });
  });
  command(api, "recipients/list", listRecipientsSchema, (input) =>
    input.after
      ? { items: [recipient(39, "Third")], next: null }
      : { items: recipients, next: recipients.length > 1 ? recipients[1].id : null }
  );
  command(api, "recipients/create", createRecipientSchema, (input) => {
    recipients.push({ ...recipient(40, input.name, false), ...input });
    return recipients[recipients.length - 1];
  });
  command(api, "recipients/enabled", setRecipientEnabledSchema, (input) => {
    const row = recipients.find((r) => r.id === input.recipientId);
    return row ? Object.assign(row, { enabled: input.enabled }) : refused(404, "NOT_FOUND");
  });
  api.post("/api/report-builder/recipients/schedule-list", () => chosen);
  command(api, "recipients/schedule-save", setScheduleRecipientsSchema, (input) => {
    schedules[0].updatedAt = LATER;
    chosen.splice(0, chosen.length, ...input.recipientIds);
    return { schedule: schedules[0], recipientIds: input.recipientIds };
  });
}

interface World {
  schedules?: Schedule[];
  recipients?: ReturnType<typeof recipient>[];
  chosen?: string[];
  published?: boolean;
  api?: (api: FakeApi) => void;
}
async function open({ schedules = [], recipients = [], chosen = [], published = true, api }: World = {}) {
  const template = storedTemplate(1, definitionWith([titleLabel]));
  if (published) template.versions[0].state = "published";
  return openEditor(template, {
    api: (fake) => {
      serve(fake, schedules, recipients, chosen);
      api?.(fake);
    },
  });
}
const idle = () => waitFor(() => expect(screen.queryByText("Working…")).not.toBeInTheDocument());
const panel = () => region("Report schedules");
const refresh = async (page: PilotPage) => {
  await click(page, "Refresh schedules");
  await idle();
};

describe("report schedules", () => {
  it("creates a disabled weekly schedule pinned to the published version", async () => {
    const page = await open();
    expect(within(panel()).getByRole("button", { name: "Save disabled schedule" })).toBeDisabled();
    set(panel(), "Schedule name", " Weekly rent ");
    set(panel(), "Time zone", "Africa/Kigali");
    set(panel(), "Frequency", "weekly");
    set(panel(), "Local time", "06:15");
    await page.user.click(within(panel()).getByRole("checkbox", { name: "Fri" }));
    await page.user.click(within(panel()).getByRole("checkbox", { name: "Mon" }));
    await click(page, "Save disabled schedule");
    expect(await within(panel()).findByText(/Disabled schedule saved/)).toBeVisible();
    expect(lastSent(page, "schedules/create")).toEqual({
      input: {
        templateId: uuid(1),
        versionId: uuid(101),
        name: "Weekly rent",
        timezone: "Africa/Kigali",
        recurrence: { frequency: "weekly", time: "06:15", weekdays: [5] },
      },
    });
    expect(await within(panel()).findByText("Weekly rent · Disabled")).toBeVisible();
    expect(within(panel()).getByLabelText("Schedule name")).toHaveValue("");
  });

  it("edits, cancels an edit, enables and pauses against the listed revision", async () => {
    const page = await open({ schedules: [schedule()] });
    await refresh(page);
    expect(within(panel()).getByText("monthly · 07:30 · Africa/Kigali")).toBeVisible();
    await click(page, "Edit", panel());
    expect(within(panel()).getByLabelText("Day")).toHaveValue("last");
    await click(page, "Cancel edit", panel());
    expect(within(panel()).getByText("Create disabled schedule")).toBeVisible();
    await click(page, "Edit", panel());
    set(panel(), "Day", "15");
    await click(page, "Save disabled schedule");
    await waitFor(() => expect(sentCount(page, "schedules/list")).toBe(2));
    expect(lastSent(page, "schedules/update")).toMatchObject({
      input: {
        scheduleId: uuid(200),
        expectedUpdatedAt: STAMP,
        name: "Month end",
        recurrence: { frequency: "monthly", time: "07:30", day: 15 },
      },
    });
    await idle();
    await click(page, "Enable", panel());
    expect(await within(panel()).findByText("Month end · Enabled")).toBeVisible();
    expect(lastSent(page, "schedules/enabled")).toMatchObject({ input: { enabled: true, expectedUpdatedAt: LATER } });
    expect(within(panel()).getByText(/Next occurrence: 2026-06-30T05:30/)).toBeVisible();
    expect(within(panel()).getByRole("button", { name: "Edit" })).toBeDisabled();
    await idle();
    await click(page, "Pause", panel());
    expect(await within(panel()).findByText("Month end · Disabled")).toBeVisible();
  });

  it("loads a weekly schedule's days into the form and saves a daily one", async () => {
    const weekly = schedule({ recurrence: { frequency: "weekly", time: "08:00", weekdays: [0, 3] } });
    const page = await open({ schedules: [weekly] });
    await refresh(page);
    await click(page, "Edit", panel());
    expect(within(panel()).getByRole("checkbox", { name: "Wed" })).toBeChecked();
    expect(within(panel()).getByRole("checkbox", { name: "Mon" })).not.toBeChecked();
    set(panel(), "Frequency", "daily");
    await click(page, "Save disabled schedule");
    expect(await within(panel()).findByText(/Disabled schedule saved/)).toBeVisible();
    expect(lastSent(page, "schedules/update")).toMatchObject({
      input: { recurrence: { frequency: "daily", time: "08:00" } },
    });
  });

  it("offers no new schedule for an unpublished draft", async () => {
    await open({ published: false });
    expect(within(panel()).queryByLabelText("Schedule name")).not.toBeInTheDocument();
  });

  it("follows the next page of schedules", async () => {
    const page = await open({
      api: (api) =>
        command(api, "schedules/list", listSchedulesSchema, (input) =>
          input.after ? { items: [schedule({ name: "Late" })], next: null } : { items: [schedule()], next: uuid(200) }
        ),
    });
    await refresh(page);
    await click(page, "Next schedules");
    expect(await within(panel()).findByText("Late · Disabled")).toBeVisible();
    expect(lastSent(page, "schedules/list")).toEqual({ input: { templateId: uuid(1), after: uuid(200), limit: 50 } });
  });

  it.each<[string, (api: FakeApi) => void]>([
    ["the list is refused", (api) => api.post("/api/report-builder/schedules/list", refused(403, "FORBIDDEN"))],
    [
      "the list holds another template's schedule",
      (api) =>
        api.post("/api/report-builder/schedules/list", { items: [schedule({ templateId: uuid(9) })], next: null }),
    ],
  ])("reports a failure when %s", async (_what, api) => {
    const page = await open({ api });
    await refresh(page);
    expect(within(panel()).getByRole("alert")).toHaveTextContent("Schedule request failed. Refresh before retrying.");
    expect(within(panel()).queryByText(/Month end/)).not.toBeInTheDocument();
  });

  it("does not confirm a schedule the server returned enabled, and keeps the form", async () => {
    const page = await open({
      api: (api) => api.post("/api/report-builder/schedules/create", schedule({ enabled: true })),
    });
    set(panel(), "Schedule name", "Weekly rent");
    await click(page, "Save disabled schedule");
    expect(await within(panel()).findByRole("alert")).toHaveTextContent(/Schedule request failed/);
    expect(within(panel()).getByLabelText("Schedule name")).toHaveValue("Weekly rent");
  });
});

describe("approved recipients", () => {
  const add = async (page: PilotPage, name: string, type: string, chat: string) => {
    set(document.body, "Recipient name", name);
    set(document.body, "Recipient type", type);
    set(document.body, "Exact WhatsApp chat ID", chat);
    await click(page, "Add disabled recipient");
  };

  it("adds a recipient disabled, then approves and disables them", async () => {
    const page = await open();
    await add(page, "Finance group", "group", " 120363000000000001@g.us ");
    expect(await screen.findByText("Recipient created disabled.")).toBeVisible();
    expect(lastSent(page, "recipients/create")).toEqual({
      input: { name: "Finance group", kind: "group", chatId: "120363000000000001@g.us" },
    });
    expect(await screen.findByText(/Finance group · group · .* · Disabled/)).toBeVisible();
    await idle();
    await click(page, "Approve");
    expect(await screen.findByText(/Finance group · group · .* · Approved/)).toBeVisible();
    expect(lastSent(page, "recipients/enabled")).toEqual({
      input: { recipientId: uuid(40), expectedUpdatedAt: STAMP, enabled: true },
    });
    await idle();
    await click(page, "Disable");
    expect(await screen.findByText(/Finance group · group · .* · Disabled/)).toBeVisible();
  });

  it("does not send a chat ID that does not fit the recipient type", async () => {
    const page = await open();
    await add(page, "Finance group", "group", "250788000001@c.us");
    expect(await screen.findByText(/Request failed. Refresh permissions/)).toBeVisible();
    expect(sentCount(page, "recipients/create")).toBe(0);
  });
});

describe("schedule recipients", () => {
  const people = [recipient(31, "Amina"), recipient(32, "Boss"), recipient(33, "Left", false)];
  const openRecipients = async (row: Schedule, chosen: string[]) => {
    const page = await open({ schedules: [row], recipients: people, chosen });
    await refresh(page);
    await expand(page, "Configure WhatsApp recipients", panel());
    await click(page, "Refresh recipients", panel());
    await idle();
    return page;
  };
  const select = (name: string) => within(panel()).getByRole("checkbox", { name: "Select " + name });

  it("saves the chosen recipients across pages against the schedule's revision", async () => {
    const page = await openRecipients(schedule(), [uuid(31)]);
    expect(select("Amina")).toBeChecked();
    expect(select("Left")).toBeDisabled();
    await page.user.click(select("Boss"));
    await page.user.click(select("Amina"));
    await click(page, "Next recipients", panel());
    await page.user.click(await within(panel()).findByRole("checkbox", { name: "Select Third" }));
    expect(within(panel()).getByText("2 selected across pages.")).toBeVisible();
    await click(page, "Remove", within(panel()).getByText(uuid(32)).parentElement ?? undefined);
    await click(page, "Save recipient list", panel());
    await waitFor(() => expect(sentCount(page, "schedules/list")).toBe(2));
    expect(lastSent(page, "recipients/schedule-save")).toEqual({
      input: {
        templateId: uuid(1),
        scheduleId: uuid(200),
        expectedUpdatedAt: STAMP,
        recipientIds: [uuid(39)],
      },
    });
    await idle();
  });

  it("locks the list while the schedule is enabled", async () => {
    await openRecipients(schedule({ enabled: true }), [uuid(31)]);
    expect(select("Boss")).toBeDisabled();
    expect(within(panel()).getByRole("button", { name: "Save recipient list" })).toBeDisabled();
    expect(within(panel()).getByRole("button", { name: "Remove" })).toBeDisabled();
  });

  it("refuses a list with a repeated recipient and cannot save over it", async () => {
    await openRecipients(schedule(), [uuid(31), uuid(31)]);
    expect(within(panel()).getByText(/Request failed. Refresh permissions/)).toBeVisible();
    expect(within(panel()).getByRole("button", { name: "Save recipient list" })).toBeDisabled();
  });
});

describe("delivering a validated report", () => {
  const delivery = (n: number, recipientId: string, state: string, providerMessageId: string | null = null) => ({
    id: uuid(n),
    recipientId,
    state,
    providerMessageId,
    updatedAt: STAMP,
  });
  const preview = () => region("Report preview and download");

  async function openDelivery(api: (api: FakeApi) => void = () => undefined) {
    let deliveries: ReturnType<typeof delivery>[] = [];
    const page = await open({
      recipients: [recipient(31, "Amina")],
      api: (fake) => {
        command(fake, "runs/generate", generateReportSchema, (input) =>
          previewRun({ ...input, state: "validated", previewReady: false })
        );
        command(fake, "runs/preview", reportPreviewPageSchema, (input) => previewPage(input));
        command(fake, "deliveries/list", listDeliveriesSchema, () => deliveries);
        command(fake, "deliveries/queue", queueManualDeliverySchema, () => {
          deliveries = [
            delivery(301, uuid(31), "failed"),
            delivery(302, uuid(38), "uncertain"),
            delivery(303, uuid(37), "accepted", "wamid-778899"),
          ];
          return [];
        });
        command(fake, "deliveries/retry", retryDeliverySchema, (input) => {
          deliveries = [delivery(301, uuid(31), "queued")];
          return { id: input.deliveryId, state: "queued", nextAttemptAt: LATER };
        });
        api(fake);
      },
    });
    set(preview(), "Reporting date", "2026-05-31");
    await click(page, "Generate validated report");
    await click(page, "Refresh recipients and delivery status", preview());
    await page.user.click(await within(preview()).findByRole("checkbox", { name: "Select Amina" }));
    return page;
  }

  it("queues the selected recipients, shows each outcome and retries only a definite failure", async () => {
    const page = await openDelivery();
    await click(page, "Queue selected deliveries", preview());
    expect(await within(preview()).findByText("Delivery request queued, not yet accepted.")).toBeVisible();
    expect(lastSent(page, "deliveries/queue")).toEqual({ input: { runId: uuid(90), recipientIds: [uuid(31)] } });
    expect(await within(preview()).findByText("Amina · failed")).toBeVisible();
    expect(within(preview()).getByText(uuid(38) + " · uncertain")).toBeVisible();
    expect(within(preview()).getByText(/Automatic retry is blocked/)).toBeVisible();
    expect(within(preview()).getByText("Provider ID: wamid-778899")).toBeVisible();
    expect(within(preview()).getByRole("button", { name: "Queue selected deliveries" })).toBeDisabled();
    await click(page, "Request retry", preview());
    expect(await within(preview()).findByText("Amina · queued")).toBeVisible();
    expect(lastSent(page, "deliveries/retry")).toEqual({ input: { runId: uuid(90), deliveryId: uuid(301) } });
  });

  it("keeps the selection when queueing is refused", async () => {
    const page = await openDelivery((api) => api.post("/api/report-builder/deliveries/queue", respond(409, {})));
    await click(page, "Queue selected deliveries", preview());
    expect(await within(preview()).findByText(/Request failed. Refresh permissions/)).toBeVisible();
    expect(within(preview()).getByRole("checkbox", { name: "Select Amina" })).toBeChecked();
  });
});
