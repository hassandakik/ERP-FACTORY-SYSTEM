/**
 * Pressing supervision when things are missing or refused: opening the scan
 * page without access, a station that cannot be activated, a device that cannot
 * keep scans, corrections with an audit filter, and workers without a name.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import PressingCorrectionReview from "@/pages/factory/bale-stock-entry/PressingCorrectionReview";
import PressingMachineManagement from "@/pages/factory/bale-stock-entry/PressingMachineManagement";
import PressingWorkerTotals from "@/pages/factory/bale-stock-entry/PressingWorkerTotals";
import type { PressingDetailRow } from "@/pages/factory/pressing-scanner/pressingReportClient";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { captureDownloads, workbookRows } from "../downloads";

const ROOT = "/api/factory/pressing-machines";
const REPORT = `${ROOT}/report`;
const NO_HOURS = {
  day: "2026-11-10",
  serverNow: "2026-11-10T08:30:00Z",
  canEdit: false,
  workers: [],
  hours: [],
  hourlyTargetsKg: {},
};
const NOTHING = { rows: [], total: 0, summary: {}, page: 1, limit: 100 };

const mount = (ui: React.ReactElement, api: NonNullable<RenderPageOptions["api"]>, rest: RenderPageOptions = {}) =>
  renderPage(ui, { appMode: "factory", axe: FACTORY_AXE, ...rest, api });

const scan = (id: number, overrides: Partial<PressingDetailRow> = {}): PressingDetailRow => ({
  id,
  referenceNumber: `REF-${id}`,
  articleCode: "HMD-101",
  productName: "LADY DRESS",
  weightKg: "45.000",
  machineId: 1,
  machineName: "Press 1",
  operatorUserId: "p1",
  operatorName: "Ali",
  shiftId: null,
  productionDate: "2026-11-10",
  confirmedAt: "2026-11-10T07:15:00Z",
  deviceCapturedAt: null,
  voidedAt: null,
  timezoneName: "Asia/Beirut",
  secondsSincePrevious: null,
  ...overrides,
});

describe("Opening Pressing Scan", () => {
  const assignment = { assignmentId: 3, machineId: 4, machineCode: "PRESS", machineName: "Press", machineActive: true };
  const me = (overrides: object) => ({
    companyId: 1,
    userId: "test-user",
    canManage: true,
    canScan: true,
    assignment,
    ...overrides,
  });

  it("says the user has no access and shows no scanner", async () => {
    mount(<PressingMachineManagement active />, (api) => api.get(`${ROOT}/me`, respond(403, { message: "x" })));
    const alert = await screen.findByText("Pressing access is not available for this user", {}, { timeout: 8000 });
    expect(alert).toHaveAttribute("role", "alert");
    expect(screen.queryByTestId("button-pressing-camera")).toBeNull();
  });

  it("explains why the station could not be prepared and tries again on request", async () => {
    let refuse = true;
    const page = mount(<PressingMachineManagement active />, (api) => {
      api.get(`${REPORT}/hourly-targets`, NO_HOURS);
      api.get(`${ROOT}/me`, () => me({ canManage: false, assignment: refuse ? null : assignment }));
      api.post(`${ROOT}/activate`, () => (refuse ? respond(409, { message: "Station is busy" }) : { ok: true }));
    });
    expect(await screen.findByText(/Station is busy/)).toBeInTheDocument();
    expect(screen.getByTestId("button-pressing-camera")).toBeDisabled();
    refuse = false;
    await page.user.click(screen.getByRole("button", { name: "Retry access setup" }));
    await waitFor(() => expect(screen.getByTestId("button-pressing-camera")).toBeEnabled());
    expect(page.sent("POST", `${ROOT}/activate`)).toHaveLength(2);
  });

  it("does not count a typed scan the device could not save", async () => {
    // jsdom has no IndexedDB, as in a browser that blocks site storage.
    const page = mount(<PressingMachineManagement active />, (api) => {
      api.get(`${ROOT}/me`, me({}));
      api.get(REPORT, NOTHING);
      api.get(`${REPORT}/hourly-targets`, NO_HOURS);
    });
    await page.user.click(await screen.findByRole("button", { name: "Manual Entry" }));
    expect(screen.getByText("Type a bale or priority product reference and press Scan")).toBeInTheDocument();
    const input = screen.getByTestId("input-pressing-scan");
    await waitFor(() => expect(input).toBeEnabled());
    await page.user.type(input, "{Enter}");
    expect(screen.getByTestId("button-pressing-scan")).toBeDisabled();
    await page.user.type(input, "ref-9");
    await page.user.click(screen.getByTestId("button-pressing-scan"));
    expect(await screen.findByText("Scan not accepted")).toBeInTheDocument();
    expect(screen.getAllByText(/No new pressing confirmation can be assumed/).length).toBeGreaterThan(0);
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Barcode Scan" }));
    expect(screen.getByText("Ready for USB or Bluetooth barcode scanner")).toBeInTheDocument();
  });
});

describe("Correcting pressing scans", () => {
  const review = (rows: PressingDetailRow[], api: NonNullable<RenderPageOptions["api"]>, rest?: RenderPageOptions) =>
    mount(<PressingCorrectionReview companyId={1} userId="admin" rows={rows} />, api, rest);

  it("lists a scan once and offers Return only for voided bales without a replacement", async () => {
    const voided = { voidedAt: "2026-11-10T08:00:00Z" };
    const page = review(
      [scan(1), scan(2, { ...voided, canReturn: true }), scan(3, { ...voided, canReturn: false })],
      (api) =>
        api.get(REPORT, ({ query }) =>
          query.get("status") === "voided"
            ? { ...NOTHING, rows: [scan(2, { ...voided, canReturn: true })] }
            : { ...NOTHING, rows: [scan(1), scan(4)] }
        )
    );
    await screen.findByText("REF-4");
    expect(screen.getAllByText("REF-1")).toHaveLength(1);
    expect(screen.queryByText("REF-2")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Voided bales" }));
    expect(screen.getAllByText("REF-2")).toHaveLength(1);
    expect(screen.queryByText("REF-3")).toBeNull();
    expect(screen.getByRole("button", { name: "Return voided bale REF-2" })).toBeEnabled();
  });

  it("shows the server's reason and reloads the lists when a change is refused", async () => {
    const page = review([scan(1)], (api) => {
      api.get(REPORT, NOTHING);
      api.post(`${ROOT}/confirmations/:id/:action`, respond(409, { message: "Already voided on another device" }));
    });
    const reads = () => page.api.callsTo("GET", REPORT).length;
    await waitFor(() => expect(reads()).toBe(2));
    await page.user.click(screen.getByRole("button", { name: "Delete pressing scan REF-1" }));
    expect(await screen.findByText("Pressing change failed")).toBeInTheDocument();
    expect(screen.getByText(/Already voided on another device/)).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/confirmations/1/void`)).toEqual([{}]);
    await waitFor(() => expect(reads()).toBe(4));
  });

  it("filters the audit by reference and says when nothing matches", async () => {
    const page = review([], (api) => {
      api.get(REPORT, NOTHING);
      api.get(`${ROOT}/corrections`, ({ query }) =>
        query.has("reference")
          ? []
          : [
              {
                id: 1,
                companyId: 1,
                confirmationId: 5,
                replacementConfirmationId: null,
                action: "VOID",
                reason: "Removed from active pressing scans by supervisor",
                supervisorUserId: "u",
                supervisorDisplayName: " ",
                createdAt: "2026-11-10T09:00:00Z",
              },
            ]
      );
    });
    expect(await screen.findByText("No pressing scans to manage.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Show audit/ }));
    expect((await screen.findByText("Deleted from totals")).closest("p")).toHaveTextContent(
      /^Deleted from totals · Original #5$/
    );
    expect(screen.getByText(/Supervisor Display name not set/)).toBeInTheDocument();
    await page.user.type(screen.getByPlaceholderText("Filter by bale reference"), " ref-7");
    expect(await screen.findByText("No correction records match this filter.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${ROOT}/corrections`).at(-1)?.query.get("reference")).toBe("REF-7");
  });

  it("reports lists and audit history that cannot load", async () => {
    const page = review([scan(1)], (api) => {
      api.get(REPORT, respond(500, { message: "x" })).get(`${ROOT}/corrections`, respond(500, { message: "x" }));
    });
    expect(await screen.findByText(/Some pressing scans could not load/, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByText("REF-1")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Show audit/ }));
    expect(
      await screen.findByText("Unable to retrieve pressing correction audit history", {}, { timeout: 8000 })
    ).toBeInTheDocument();
  });
});

describe("Worker totals", () => {
  const TOTALS = `${REPORT}/worker-totals`;
  const totals = <PressingWorkerTotals active companyId={1} userId="p1" />;

  it("counts missing figures as zero on screen and in the exported file", async () => {
    const saved = captureDownloads();
    const page = mount(totals, (api) => {
      api.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api.get(TOTALS, {
        day: "2026-11-10",
        serverToday: "2026-11-10",
        workers: [
          { userId: "p1", name: "Ali", totalBales: 2, totalKg: "85.5" },
          { userId: "p2", name: " ", totalBales: null, totalKg: null },
        ],
      });
    });
    const idle = await screen.findByTestId("pressing-worker-row-p2");
    expect(
      within(idle)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Display name not setLowest", "0", "0"]);
    await page.user.click(screen.getByRole("button", { name: "Export" }));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel" }));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 4000 });
    const rows = await workbookRows(saved[0]);
    expect(rows).toContainEqual(["Ali", "Leading", 2, 85.5]);
    expect(rows).toContainEqual(["Display name not set", "Lowest", 0, 0]);
    expect(rows).toContainEqual(["Total", null, 2, 85.5]);
  });

  it("says why the totals are missing and recovers on Refresh", async () => {
    let fail = true;
    const page = mount(totals, (api) =>
      api.get(TOTALS, () => (fail ? respond(500, {}) : { day: "2026-11-10", serverToday: "2026-11-10", workers: [] }))
    );
    expect(await screen.findByText("Could not load pressing worker totals", {}, { timeout: 8000 })).toBeInTheDocument();
    fail = false;
    await page.user.click(screen.getByTestId("button-refresh-pressing-totals"));
    expect(await screen.findByText("No pressing workers yet.")).toBeInTheDocument();
  });
});
