/** Daily Scan: checking off the day's bales, already-scanned and refused codes, and removing a scan. */
import { screen, waitFor, within } from "@testing-library/react";
import DailyScan from "@/pages/factory/bale-stock-entry/DailyScan";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const SCANS = "/api/factory/daily-bale-scans";
const today = () => new Date().toLocaleDateString("en-CA");

const bale = (id: number, scanId: number | null = null) => ({
  id,
  company_id: 1,
  reference_number: `REF-${id}`,
  article_code: `ART-${id}`,
  product_name: `Product ${id}`,
  weight_kg: "50.5",
  status: "IN_STOCK",
  is_in_loading_order: false,
  is_deleted: false,
  date_bale_produced: today(),
  worker_name: "Ali",
  scan_id: scanId,
  scanned_at: scanId ? `${today()}T09:15:00Z` : null,
});

const open = (options: RenderPageOptions = {}) =>
  renderPage(<DailyScan />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api.get(SCANS, [bale(1, 101), bale(2)]);
      options.api?.(api);
    },
  });

describe("Daily Scan", () => {
  it("checks off the last bale and says the day is complete", async () => {
    const page = open({
      api: (api) =>
        api.post(SCANS, { id: 102, reference_number: "REF-2", scan_date: today(), scanned_at: `${today()}T10:00:00Z` }),
    });
    expect(await screen.findByText(/Unverified — 1 bale remaining/)).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-daily-scan-ref"), " ref-2 {Enter}");
    expect(await screen.findByText(/All 2 bales verified/)).toBeInTheDocument();
    expect(page.sent("POST", SCANS)).toEqual([{ referenceNumber: "REF-2" }]);
    await page.user.click(screen.getByTestId("button-toggle-scanned-section"));
    if (!screen.queryByTestId("row-scanned-bale-2"))
      await page.user.click(screen.getByTestId("button-toggle-scanned-section"));
    expect(screen.getByTestId("row-scanned-bale-2")).toHaveTextContent("Product 2");
  });

  it("does not record a bale twice, and shows why a code is refused", async () => {
    const page = open({ api: (api) => api.post(SCANS, respond(404, { message: "Bale not found" })) });
    await screen.findByTestId("row-unscanned-bale-2");
    const input = screen.getByTestId("input-daily-scan-ref");
    await page.user.type(input, "REF-1{Enter}");
    expect(await screen.findByText(/Already scanned for/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.type(input, "NOPE{Enter}");
    expect(await screen.findByText("Bale not found")).toBeInTheDocument();
    expect(screen.getByTestId("row-unscanned-bale-2")).toBeInTheDocument();
  });

  it("removes a scan and reports when it cannot", async () => {
    let refuse = true;
    const page = open({
      api: (api) => api.delete(`${SCANS}/:id`, () => (refuse ? respond(409, { message: "Day closed" }) : { ok: true })),
    });
    await screen.findByTestId("row-unscanned-bale-2");
    if (!screen.queryByTestId("row-scanned-bale-1"))
      await page.user.click(screen.getByTestId("button-toggle-scanned-section"));
    const remove = () =>
      page.user.click(
        within(screen.getByTestId("row-scanned-bale-1")).getByRole("button", { name: "Remove scan REF-1" })
      );
    await remove();
    expect(await screen.findByText(/Day closed/)).toBeInTheDocument();
    refuse = false;
    await remove();
    await waitFor(() => expect(page.api.callsTo("DELETE", `${SCANS}/101`)).toHaveLength(2));
  });

  it("offers another try when the day cannot load, and says when nothing was produced", async () => {
    let fail = true;
    const page = open({ api: (api) => api.get(SCANS, () => (fail ? respond(500, { message: "x" }) : [])) });
    await page.user.click(await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 }));
    fail = false;
    await page.user.click(await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 }));
    expect(await screen.findByText(/No bales produced on/)).toBeInTheDocument();
  });
});
