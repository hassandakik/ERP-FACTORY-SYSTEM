/**
 * Pressing history "Scanned Items": opening the history, switching between
 * condensed and detailed views (exact request mode and rendered rows), paging
 * through the server's pages, and the load-error message.
 */
import { screen, waitFor, within } from "@testing-library/react";
import PressingHistoryReport from "@/pages/factory/bale-stock-entry/PressingHistoryReport";
import type { PressingDetailRow, PressingReportResponse } from "@/pages/factory/pressing-scanner/pressingReportClient";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const ROOT = "/api/factory/pressing-machines/report";
const options = {
  operators: [{ userId: "p1", username: "P1", displayName: "Ali", isPressingWorker: true }],
  canViewAll: false,
  canCorrect: false,
  serverToday: "2026-11-10",
  timeZone: "Asia/Beirut",
  weightsKg: ["45"],
};

function scan(id: number, extra: Partial<PressingDetailRow> = {}): PressingDetailRow {
  return {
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
    ...extra,
  };
}

function response(query: URLSearchParams) {
  const detailed = query.get("mode") === "detailed";
  const page = Number(query.get("page"));
  const all = detailed
    ? Array.from({ length: 120 }, (_, i) =>
        scan(i + 11, i === 1 ? { articleCode: null, productName: null, operatorName: null } : {})
      )
    : [];
  const rows = query.get("history") === "complete" ? all : all.slice((page - 1) * 50, page * 50);
  const summary = { totalBales: 120, totalKg: "5400.000", voidedBales: 0, byOperator: [] };
  const body = {
    rows,
    total: all.length,
    summary,
    page,
    limit: 50,
    mode: detailed ? "detailed" : "condensed",
    asOf: "2026-11-10T10:00:00Z",
  } as Omit<PressingReportResponse, "overview">;
  if (query.get("history") !== "complete") return body;
  const { rows: items, ...metadata } = body;
  return {
    companyId: 1,
    snapshotToken: "pressing-fixture",
    offset: 0,
    total: items.length,
    items,
    nextOffset: null,
    metadata,
  };
}

function open(api?: RenderPageOptions["api"]) {
  return renderPage(<PressingHistoryReport active companyId={1} userId="p1" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api: (fake) => {
      fake.get(`${ROOT}/options`, options).get(ROOT, (req) => response(req.query));
      api?.(fake);
    },
  });
}

const lastQuery = (page: ReturnType<typeof open>) => page.api.callsTo("GET", ROOT).at(-1)?.query;

describe("Pressing history — scanned items", () => {
  it("shows the detailed scans and pages through them", async () => {
    const page = open();
    const toggle = await screen.findByRole("button", { name: /Scanned Items/ });
    await page.user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("No scanned items for these filters.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Detailed" }));
    expect(screen.getByRole("button", { name: "Detailed" })).toHaveAttribute("aria-pressed", "true");
    const first = (await screen.findByText("REF-11")).closest("tr") as HTMLElement;
    expect(lastQuery(page)?.get("mode")).toBe("detailed");
    expect(
      within(first)
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["REF-11", "HMD-101", "LADY DRESS", "45", "Ali", "2026-11-10 09:15:00"]);
    const second = screen.getByText("REF-12").closest("tr") as HTMLElement;
    expect(
      within(second)
        .getAllByRole("cell")
        .slice(1, 3)
        .map((c) => c.textContent)
    ).toEqual(["—", "—"]);
    expect(screen.getByText(/scans · Page 1 \/ 3/)).toBeInTheDocument();

    const previous = screen.getByRole("button", { name: "Previous" });
    expect(previous).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("REF-61")).toBeInTheDocument();
    expect(lastQuery(page)?.get("page")).toBe("1");
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("REF-111")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("REF-61")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Condensed" }));
    await waitFor(() => expect(lastQuery(page)?.get("mode")).toBe("condensed"));
    await page.user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("shows why the history could not load", async () => {
    const page = open((api) => api.get(ROOT, respond(500, {})));
    await page.user.click(await screen.findByRole("button", { name: /Scanned Items/ }));
    expect(await screen.findByText("Unable to read complete history")).toBeInTheDocument();
  });
});
