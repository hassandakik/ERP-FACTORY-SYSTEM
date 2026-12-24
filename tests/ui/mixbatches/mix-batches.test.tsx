/** Mix batches: the list, assigning raw stock to bales, deleting and the report. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import MixBatches from "@/pages/mixbatches/MixBatches";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { choose, optionsOf } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const API = "/api/factory/mix-batches";
const batch = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  companyId: 1,
  batchCode: `MB-${id}`,
  name: `Mix ${id}`,
  batchDate: `2026-01-${String(id).padStart(2, "0")}`,
  totalWeightKg: "100",
  usedKg: "0",
  costPerKg: "2",
  totalCost: "200",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});
const bales = [
  { id: 501, baleCode: "B-501", productName: "Shirts", weightKg: "40", status: "IN_STOCK" },
  { id: 502, baleCode: "B-502", weightKg: "45", status: "IN_STOCK" },
];

function openPage(options: RenderPageOptions = {}) {
  return renderPage(<MixBatches />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get(API, [
        batch(1, { usedKg: "20" }),
        batch(2, { name: null }),
        batch(3, { status: "CLOSED", usedKg: "100" }),
      ]);
      api.get("/api/factory/bales/unlinked", bales);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
}

describe("the list", () => {
  it("shows the newest active batches first and filters by status", async () => {
    const page = openPage();
    const names = () => screen.getAllByTestId(/^text-batch-name-/).map((cell) => cell.textContent);
    await screen.findByTestId("row-batch-1");
    expect(names()).toEqual(["MB-2", "Mix 1"]);
    expect(screen.getByTestId("text-summary-total-kg")).toHaveTextContent("200");
    expect(screen.getByTestId("text-summary-blended-cost")).toHaveTextContent("$2.0000/kg");
    await choose(page, "select-status-filter", "Closed");
    expect(names()).toEqual(["Mix 3"]);
    await choose(page, "select-status-filter", "Completed");
    expect(screen.getByText("No batches with status: COMPLETED")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create First Batch" })).toBeNull();
  });

  it("shows fifteen batches until asked for all", async () => {
    const many = Array.from({ length: 17 }, (_, index) => batch(index + 1));
    const page = openPage({ api: (api) => api.get(API, many) });
    expect(await screen.findAllByTestId(/^row-batch-/)).toHaveLength(15);
    await page.user.click(screen.getByRole("button", { name: "Show all 17 batches" }));
    expect(screen.getAllByTestId(/^row-batch-/)).toHaveLength(17);
    await page.user.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.getAllByTestId(/^row-batch-/)).toHaveLength(15);
  });

  it("offers a first batch when there is none, and reads again after a failure", async () => {
    const page = openPage({ api: (api) => api.get(API, respond(403, {})) });
    await page.user.click(await screen.findByRole("button", { name: "Try again" }, { timeout: 8000 }));
    page.api.get(API, []);
    await page.user.click(await screen.findByRole("button", { name: "Try again" }, { timeout: 8000 }));
    await page.user.click(await screen.findByRole("button", { name: "Create First Batch" }, { timeout: 8000 }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  }, 30000);

  it("only shows the batches to a person who may not change records", async () => {
    openPage({ role: "View Only" });
    expect(await screen.findByTestId("row-batch-1")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("button-delete-batch-1")).toBeNull());
    expect(screen.queryByTestId("button-assign-to-bales")).toBeNull();
    expect(screen.queryByTestId("button-create-mix-batch")).toBeNull();
  });

  it("opens the batch that was clicked", async () => {
    const page = openPage({ api: (api) => api.get(`${API}/:id`, respond(404, { message: "Batch not found" })) });
    await page.user.click(await screen.findByTestId("row-batch-1"));
    await waitFor(() => expect(page.api.callsTo("GET", `${API}/1`).length).toBeGreaterThan(0));
    expect(screen.queryByTestId("row-batch-1")).toBeNull();
  });
});

describe("assigning raw stock", () => {
  it("assigns the chosen bales while they fit in what is left of the batch", async () => {
    const page = openPage({ api: (api) => api.post(`${API}/1/assign-bales`, { balesUpdated: 1 }) });
    await page.user.click(await screen.findByTestId("button-assign-to-bales"));
    expect(await optionsOf(page, "select-source-batch")).toEqual(["Mix 1 — 80 kg left", "MB-2 — 100 kg left"]);
    await choose(page, "select-source-batch", /^Mix 1/);
    const confirm = screen.getByTestId("button-confirm-assign");
    expect(confirm).toBeDisabled();
    await page.user.click(await screen.findByRole("button", { name: "All" }));
    expect(screen.getByText(/exceed available stock/)).toHaveTextContent(
      "Selected bales (85 kg) exceed available stock (80 kg)"
    );
    expect(confirm).toBeDisabled();
    await page.user.click(screen.getByTestId("row-unlinked-bale-501"));
    expect(screen.getByRole("checkbox", { name: "B-502" })).toBeChecked();
    expect(confirm).toHaveTextContent("Assign 1 Bale");
    await page.user.click(confirm);
    expect(await screen.findByText("1 bale(s) assigned to batch")).toBeInTheDocument();
    expect(page.sent("POST", `${API}/1/assign-bales`)).toEqual([{ baleIds: [502] }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("drops the selection when another batch is chosen, and keeps it when refused", async () => {
    const page = openPage({
      api: (api) => api.post(`${API}/:id/assign-bales`, respond(409, { message: "Bale already sold" })),
    });
    await page.user.click(await screen.findByTestId("button-assign-to-bales"));
    await choose(page, "select-source-batch", /^Mix 1/);
    await page.user.click(await screen.findByTestId("row-unlinked-bale-501"));
    await choose(page, "select-source-batch", /^MB-2/);
    expect(screen.getByRole("checkbox", { name: "B-501" })).not.toBeChecked();
    await page.user.click(screen.getByRole("button", { name: "All" }));
    await page.user.click(screen.getByRole("button", { name: "None" }));
    await page.user.click(screen.getByTestId("row-unlinked-bale-501"));
    await page.user.click(screen.getByTestId("button-confirm-assign"));
    expect(await screen.findByText("Bale already sold")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "B-501" })).toBeChecked();
    await page.user.click(screen.getByTestId("button-cancel-assign"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says when there is no stock or no bale to assign", async () => {
    const page = openPage({ api: (api) => api.get("/api/factory/bales/unlinked", []) });
    await page.user.click(await screen.findByTestId("button-assign-to-bales"));
    await choose(page, "select-source-batch", /^Mix 1/);
    expect(await screen.findByText(/^No unlinked bales found/)).toBeInTheDocument();
    page.unmount();
    const empty = openPage({ api: (api) => api.get(API, [batch(1, { usedKg: "100" })]) });
    await empty.user.click(await screen.findByTestId("button-assign-to-bales"));
    expect(await screen.findByText(/^No batches with remaining stock/)).toBeInTheDocument();
  });
});

describe("deleting", () => {
  it("deletes only after the confirmation", async () => {
    const page = openPage({ api: (api) => api.delete(`${API}/1`, { success: true }) });
    await page.user.click(await screen.findByTestId("button-delete-batch-1"));
    expect(within(screen.getByRole("dialog")).getByText("Mix 1")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-delete"));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-batch-1"));
    await page.user.click(screen.getByTestId("button-confirm-delete"));
    expect(await screen.findByText("Batch deleted. Bales have been unlinked and are preserved.")).toBeInTheDocument();
    expect(page.sent("DELETE", `${API}/1`)).toHaveLength(1);
  });

  it("keeps the question open when the server refuses", async () => {
    const page = openPage({ api: (api) => api.delete(`${API}/1`, respond(409, { message: "Batch is locked" })) });
    await page.user.click(await screen.findByTestId("button-delete-batch-1"));
    await page.user.click(screen.getByTestId("button-confirm-delete"));
    expect(await screen.findByText("Batch is locked")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("opens the edit dialog for one batch", async () => {
    const page = openPage();
    await page.user.click(await screen.findByTestId("button-edit-batch-1"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("the report", () => {
  it("adds up kilograms per date and batch name", async () => {
    const { read } = await import("@/lib/excelHelper");
    const downloads = captureDownloads();
    const page = openPage({
      api: (api) =>
        api.get(API, [
          batch(1),
          batch(2, { name: "mix 1", batchDate: "2026-01-01" }),
          batch(3),
          batch(4, { batchDate: null }),
        ]),
    });
    await screen.findByTestId("row-batch-1");
    await page.user.click(screen.getByTestId("button-report"));
    await waitFor(() => expect(downloads.files).toHaveLength(1), { timeout: 15000 });
    const book = await read(await downloads.files[0].blob.arrayBuffer(), { type: "array" });
    const text = JSON.stringify(book.Sheets["Mix Batches"].getSheetValues());
    downloads.restore();
    expect(text).toMatch(/2026-01-01[^\]]*200/);
    expect(text).toMatch(/TOTAL[^\]]*200[^\]]*100/);
  }, 30000);

  it("says when there is nothing to export", async () => {
    const page = openPage({ api: (api) => api.get(API, []) });
    await screen.findByText("No batches found");
    await page.user.click(screen.getByTestId("button-report"));
    expect(await screen.findByText("No data to export")).toBeInTheDocument();
  });
});
