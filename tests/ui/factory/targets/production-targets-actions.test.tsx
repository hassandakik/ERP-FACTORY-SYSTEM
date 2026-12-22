/**
 * Production Targets actions: End Production finalizes the day with every
 * worker's category, target and attendance and moves on to the next day; the
 * WhatsApp image is sent for the day; failures are reported and nothing else
 * is sent.
 */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { respond } from "../../pageHarness";
import { BULK, DAY, dayQuery, mountTargets, pinClock, ready, trackingQueries, worker } from "./productionTargetsPage";

const WHATSAPP = "/api/factory/send-mix-batch-image-whatsapp";
const { html2canvas } = vi.hoisted(() => ({
  html2canvas: vi.fn(async () => ({ toDataURL: () => "data:image/png;base64,UFJPRA==" })),
}));
vi.mock("html2canvas", () => ({ default: html2canvas }));

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

const record = (personId: number, extra: Record<string, unknown> = {}) => ({
  personType: "worker",
  personId,
  groupName: "",
  category: "Pressing",
  categoryOverridden: false,
  targetBales: 10,
  targetBalesOverridden: false,
  producedBales: null,
  status: "Present",
  ...extra,
});

const twoWorkers = () => [
  worker(1, "Ali", { targetBales: 10, producedBales: 12, groupName: "Press A", targetBalesOverridden: true }),
  worker(2, "Bea", { category: "Jeans", categoryOverridden: true, targetBales: null, status: "Absent" }),
];

describe("Production Targets — End Production", () => {
  // Closing the day sends no notes: the server keeps each worker's saved daily note.
  it("finalizes the day with each worker's category, target and attendance, then opens the next day", async () => {
    const page = mountTargets({ rowsFor: twoWorkers, api: (api) => api.post(BULK, { success: true }) });
    await ready();
    await page.user.click(screen.getByTestId("button-end-production"));

    await waitFor(() => expect(page.sent("POST", BULK)).toHaveLength(1));
    expect(page.sent("POST", BULK)[0]).toEqual({
      page: "production",
      periodType: "daily",
      periodStart: DAY,
      periodEnd: DAY,
      finalize: true,
      records: [
        record(1, { groupName: "Press A", targetBalesOverridden: true }),
        record(2, { category: "Jeans", categoryOverridden: true, targetBales: null, status: "Absent" }),
      ],
    });
    expect(await screen.findByText("Production ended and this day is locked")).toBeInTheDocument();
    await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-19")));
    expect(page.writes().filter((write) => write.path === WHATSAPP)).toEqual([]);
  });

  it("reports the server's refusal and stays on the day", async () => {
    const page = mountTargets({ api: (api) => api.post(BULK, respond(409, { message: "Day already closed" })) });
    await ready();
    await page.user.click(screen.getByTestId("button-end-production"));
    expect(await screen.findByText("Day already closed")).toBeInTheDocument();
    expect(screen.getAllByText("Could not end production").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Reference date")).toHaveValue(DAY);
  });
});

describe("Production Targets — WhatsApp image", () => {
  it("refreshes the day and sends its report image to the production group", async () => {
    const page = mountTargets({ api: (api) => api.post(WHATSAPP, { success: true }) });
    await ready();
    const before = trackingQueries(page).length;
    await page.user.click(screen.getByTestId("button-send-production-whatsapp"));

    await waitFor(() => expect(page.sent("POST", WHATSAPP)).toHaveLength(1));
    expect(page.sent("POST", WHATSAPP)[0]).toEqual({
      imageBase64: "data:image/png;base64,UFJPRA==",
      date: DAY,
      fileName: `Production_${DAY}.png`,
      caption: `Production Targets — ${DAY}`,
      reportLabel: `Production Targets — ${DAY}`,
      recipient: "production",
    });
    expect(trackingQueries(page).length).toBe(before + 1);
    expect(await screen.findByText("Production image sent to WhatsApp group")).toBeInTheDocument();
    expect(page.sent("POST", BULK)).toEqual([]);
  });

  it("reports a failed send", async () => {
    const page = mountTargets({ api: (api) => api.post(WHATSAPP, respond(502, { message: "Group not linked" })) });
    await ready();
    await page.user.click(screen.getByTestId("button-send-production-whatsapp"));
    expect(await screen.findByText("Group not linked")).toBeInTheDocument();
  });
});
