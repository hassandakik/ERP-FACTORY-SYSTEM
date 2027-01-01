/**
 * Fixed Production Planner on Raw Production: category stock in hand and on
 * the way, the 15 / 17.5 / 20 ton allocations with coverage days and
 * containers to order, Save & Lock / Unlock request bodies, quantity
 * validation, the WhatsApp image (html2canvas mocked) and read-only roles.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { openRawStock } from "./rawStockFixtures";

const mocks = vi.hoisted(() => ({ html2canvas: vi.fn() }));
vi.mock("html2canvas", () => ({ default: mocks.html2canvas }));
beforeEach(() => {
  localStorage.removeItem("factory.fixedPlanner.hiddenColumns.v1");
  localStorage.removeItem("factory.fixedPlanner.customTons.v1");
  mocks.html2canvas.mockReset().mockResolvedValue({ toDataURL: () => "data:image/png;base64,UExBTg==" });
});

const PLAN_URL = "/api/factory/raw-stock/fixed-production-planner";
const OPEN_PLAN = {
  // "1" is a legacy supplier-level value kept for history; "99" belongs to a removed supplier.
  allocations20t: { "cat:10": 8000, "cat:uncategorized": 2400, "1": 500, "99": 7 },
  locked: false,
  revision: 2,
  updatedAt: null,
  updatedBy: null,
};
const OTW = [
  { id: 1, supplierId: 1, totalKg: "18000", status: "IN_TRANSIT" },
  { id: 2, supplierId: 2, totalKg: "5000", status: "DELIVERED" },
];

interface PlannerOptions {
  plan?: object;
  role?: string;
  settled?: boolean;
  plannerApi?: NonNullable<Parameters<typeof openRawStock>[0]>["api"];
}

async function openPlanner(options: PlannerOptions = {}) {
  const page = openRawStock({
    role: options.role,
    api: (api) => {
      api.get(PLAN_URL, options.plan ?? OPEN_PLAN);
      api.get("/api/factory/containers", OTW);
      options.plannerApi?.(api);
    },
  });
  await screen.findByTestId("row-raw-stock-3");
  await page.user.click(screen.getByTestId("button-fixed-production-planner"));
  const dialog = await screen.findByRole("dialog", { name: /Fixed Production Planner/ });
  if (options.settled !== false) await within(dialog).findByText("PLAN FOR");
  return { page, dialog };
}

const plannerRow = (dialog: HTMLElement, name: string) =>
  Array.from(
    defined(within(dialog).getByText(name).closest("tr"), "...dialog).getByText(name).closest('tr')").querySelectorAll(
      "td"
    )
  ).map((cell) => cell.querySelector("input")?.value ?? cell.textContent);

describe("Fixed Production Planner", () => {
  it("removes the 7-ton preset but keeps 7.5 tons", async () => {
    const { dialog } = await openPlanner();
    const select = within(dialog).getByLabelText("Coverage calculated for:");
    expect(within(select).queryByRole("option", { name: "7 Tons (kg)" })).toBeNull();
    expect(within(select).getByRole("option", { name: "7.5 Tons (kg)" })).toBeInTheDocument();
  });

  it("captures the same visible columns for both PNG and WhatsApp, including custom tonnage and coverage", async () => {
    const { dialog, page } = await openPlanner({
      plan: { ...OPEN_PLAN, locked: true },
      plannerApi: (api) => api.post("/api/factory/send-mix-batch-image-whatsapp", { ok: true }),
    });
    const ui = within(dialog);
    await page.user.type(ui.getByLabelText("Custom tons"), "12.5");
    await page.user.click(ui.getByRole("button", { name: "Add tonnage" }));
    await page.user.click(ui.getByRole("button", { name: "Columns" }));
    for (const label of [/^OTW \(kg\)$/i, /^10 Tons \(kg\)$/i, /^Without OTW/i]) {
      await page.user.click(ui.getByRole("checkbox", { name: label }));
    }
    const visible = ui.getAllByRole("columnheader").map((header) => header.textContent?.trim());
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    try {
      await page.user.click(ui.getByTestId("button-fixed-production-download-image"));
      await waitFor(() => expect(click).toHaveBeenCalledOnce());
      await page.user.click(ui.getByTestId("button-fixed-production-send-whatsapp"));
      await waitFor(() => expect(page.sent("POST", "/api/factory/send-mix-batch-image-whatsapp")).toHaveLength(1));
      expect(mocks.html2canvas).toHaveBeenCalledTimes(2);
      for (const [node] of mocks.html2canvas.mock.calls) {
        const image = node as HTMLElement;
        const headers = [...image.querySelectorAll("thead th")].map((header) => header.textContent?.trim());
        // The origin heading repeats when the image is split into another table.
        expect(headers.filter((text, index) => index === 0 || text !== visible[0])).toEqual(visible);
        expect(headers).toContain("12.5 Tons (kg)");
        expect(headers).toContain("With OTW Stock (12.5 Ton)");
        expect(image).toHaveTextContent("5.50");
      }
    } finally {
      click.mockRestore();
    }
  });

  it("plans each category from stock in hand and containers on the way", async () => {
    const { dialog, page } = await openPlanner();
    expect(page.api.callsTo("GET", "/api/factory/containers")[0].query.get("activeOnly")).toBe("true");
    // Cyprus: 9,500 kg in hand + 18,000 in transit (the delivered container no longer counts).
    expect(plannerRow(dialog, "Cyprus")).toEqual([
      "Cyprus",
      "9,500",
      "18,000",
      "27,500",
      "2000",
      "3000",
      "4000",
      "6000",
      "7000",
      "8000",
      "3.93",
      "1.36",
      "9.10",
    ]);
    expect(plannerRow(dialog, "Uncategorized")).toEqual([
      "Uncategorized",
      "249.5",
      "0",
      "249.5",
      "600",
      "900",
      "1200",
      "1800",
      "2100",
      "2400",
      "0.12",
      "0.12",
      "2.73",
    ]);
    expect(plannerRow(dialog, "PLAN FOR")).toEqual([
      "PLAN FOR",
      "9,749.5",
      "18,000",
      "27,749.5",
      "2,600",
      "3,900",
      "5,200",
      "7,800",
      "9,100",
      "10,400",
      "4.05",
      "1.48",
      "11.83",
    ]);
    expect(dialog).toHaveTextContent("20t allocation total: 10,400 kg");
  });

  it("recalculates coverage days for the chosen tonnage", async () => {
    const { dialog, page } = await openPlanner();
    await page.user.selectOptions(within(dialog).getByLabelText("Coverage calculated for:"), "20");
    expect(within(dialog).getByRole("columnheader", { name: "With OTW Stock (20 Ton)" })).toBeInTheDocument();
    expect(plannerRow(dialog, "Cyprus").slice(10, 12)).toEqual(["3.44", "1.19"]);
    await page.user.selectOptions(within(dialog).getByLabelText("Coverage calculated for:"), "15");
    expect(plannerRow(dialog, "Cyprus").slice(10, 12)).toEqual(["4.58", "1.58"]);
  });

  it("links custom allocations to presets and uses the selection for containers", async () => {
    const { dialog, page } = await openPlanner();
    const ui = within(dialog);
    for (const tons of ["8", "12.5"]) {
      await page.user.type(ui.getByLabelText("Custom tons"), tons);
      await page.user.click(ui.getByRole("button", { name: "Add tonnage" }));
    }
    const input = ui.getByLabelText("12.5-ton allocation for Cyprus");
    await page.user.clear(input);
    await page.user.type(input, "6250");
    expect(ui.getByLabelText("8-ton allocation for Cyprus")).toHaveValue("4000");
    expect(ui.getByLabelText("15-ton allocation for Cyprus")).toHaveValue("7500");
    expect(ui.getByLabelText("20-ton allocation for Cyprus")).toHaveValue("10000");
    expect(plannerRow(dialog, "Cyprus").slice(-3)).toEqual(["4.40", "1.52", "8.13"]);
    for (const tons of ["8", "12.5"]) {
      await page.user.selectOptions(ui.getByLabelText("Coverage calculated for:"), tons);
      await page.user.click(ui.getByRole("button", { name: "Remove tonnage" }));
    }
  });

  it("saves and locks the edited allocations against the loaded revision", async () => {
    const { dialog, page } = await openPlanner({
      plannerApi: (api) =>
        api.post(PLAN_URL + "/save", ({ body }) => ({ ...OPEN_PLAN, ...(body as object), locked: true, revision: 3 })),
    });
    const cyprus = within(dialog).getByLabelText("20-ton allocation for Cyprus");
    await page.user.clear(cyprus);
    await page.user.type(cyprus, "10000.5");
    expect(plannerRow(dialog, "Cyprus")[8]).toBe("8750.438");
    await page.user.click(within(dialog).getByRole("button", { name: "Save & Lock" }));
    await waitFor(() =>
      expect(page.sent("POST", PLAN_URL + "/save")).toEqual([
        { allocations20t: { "cat:10": 10000.5, "cat:uncategorized": 2400, "1": 500 }, expectedRevision: 2 },
      ])
    );
    expect(await screen.findByText("Production plan saved and locked")).toBeInTheDocument();
    expect(await within(dialog).findByText("Saved and locked")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("20-ton allocation for Cyprus")).toBeNull();
  });

  it("refuses a quantity with more than three decimals", async () => {
    const { dialog, page } = await openPlanner();
    const cyprus = within(dialog).getByLabelText("20-ton allocation for Cyprus");
    await page.user.clear(cyprus);
    await page.user.type(cyprus, "12.3456");
    await page.user.click(within(dialog).getByRole("button", { name: "Save & Lock" }));
    expect(
      await screen.findByText("Enter a nonnegative kg value (up to three decimals) for Cyprus.")
    ).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("shows the server's reason when saving fails", async () => {
    const { dialog, page } = await openPlanner({
      plannerApi: (api) => api.post(PLAN_URL + "/save", respond(409, { message: "Plan changed by another user" })),
    });
    await page.user.click(within(dialog).getByRole("button", { name: "Save & Lock" }));
    expect(await screen.findByText("Could not save plan")).toBeInTheDocument();
  });

  it("unlocks a locked plan for editing", async () => {
    const { dialog, page } = await openPlanner({
      plan: { ...OPEN_PLAN, locked: true, updatedAt: "2026-12-01T09:00:00Z" },
      plannerApi: (api) => api.post(PLAN_URL + "/unlock", { ...OPEN_PLAN, locked: false, revision: 3 }),
    });
    expect(within(dialog).getByText("Saved and locked")).toBeInTheDocument();
    expect(within(dialog).getByText(/^Last saved:/)).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Unlock to Edit" }));
    await waitFor(() => expect(page.sent("POST", PLAN_URL + "/unlock")).toEqual([{ expectedRevision: 2 }]));
    expect(await within(dialog).findByLabelText("20-ton allocation for Cyprus")).toHaveValue("8000");
  });

  it("sends the saved plan image to WhatsApp", async () => {
    const { dialog, page } = await openPlanner({
      plan: { ...OPEN_PLAN, locked: true },
      plannerApi: (api) => api.post("/api/factory/send-mix-batch-image-whatsapp", { ok: true }),
    });
    await page.user.click(within(dialog).getByTestId("button-fixed-production-send-whatsapp"));
    await waitFor(() => expect(page.sent("POST", "/api/factory/send-mix-batch-image-whatsapp")).toHaveLength(1));
    const now = new Date();
    const day = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
    expect(page.sent("POST", "/api/factory/send-mix-batch-image-whatsapp")[0]).toEqual({
      imageBase64: "data:image/png;base64,UExBTg==",
      date: day,
      fileName: `FixedProductionPlan_${day}.png`,
      caption: expect.stringContaining(day.split("-").reverse().join("/")),
      reportLabel: "Fixed Production Planner",
    });
    expect(await screen.findByText("Fixed Production Plan sent to WhatsApp group")).toBeInTheDocument();
  });

  it("downloads the saved plan as a PNG", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const { dialog, page } = await openPlanner({ plan: { ...OPEN_PLAN, locked: true } });
    await page.user.click(within(dialog).getByTestId("button-fixed-production-download-image"));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.href).toBe("data:image/png;base64,UExBTg==");
    expect(link.download).toMatch(/^FixedProductionPlan_\d{4}-\d{2}-\d{2}\.png$/);
    click.mockRestore();
  });

  it("reports a plan that cannot be loaded", async () => {
    const { dialog } = await openPlanner({ settled: false, plannerApi: (api) => api.get(PLAN_URL, respond(500, {})) });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Unable to load the saved plan");
  });

  it("lets View Only users read the plan but not change or send it", async () => {
    const { dialog, page } = await openPlanner({ role: "View Only" });
    expect(within(dialog).queryByLabelText("20-ton allocation for Cyprus")).toBeNull();
    expect(plannerRow(dialog, "Cyprus")[9]).toBe("8,000");
    expect(within(dialog).queryByRole("button", { name: "Save & Lock" })).toBeNull();
    expect(within(dialog).queryByTestId("button-fixed-production-send-whatsapp")).toBeNull();
    await page.user.click(within(dialog).getByRole("button", { name: "Refresh" }));
    expect(page.writes()).toEqual([]);
  });

  it("says so instead of planning on unknown stock when the suppliers cannot be loaded", async () => {
    const { dialog } = await openPlanner({
      settled: false,
      plannerApi: (api) => api.get("/api/factory/suppliers", respond(500, { message: "Suppliers unavailable" })),
    });
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    expect(within(dialog).queryByText("Cyprus")).toBeNull();
  });
});
