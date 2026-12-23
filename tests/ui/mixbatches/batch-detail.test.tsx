/** One mix batch: its figures, sources and bales, and editing or deleting it. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import BatchDetail from "@/pages/batch-detail/BatchDetail";
import { fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const API = "/api/factory/mix-batches";
const batch = {
  id: 7,
  companyId: 1,
  batchCode: "MB-7",
  name: "Cyprus mix",
  notes: "Dry",
  totalWeightKg: "200",
  usedKg: "50",
  remainingKg: "150.000",
  costPerKg: "2",
  totalCost: "400",
  status: "ACTIVE",
  createdAt: "2026-01-02T00:00:00.000Z",
};
const bales = [
  {
    bale: {
      id: 1,
      baleCode: "B-1",
      weightKg: "40",
      costPerKg: "2",
      status: "IN_STOCK",
      createdAt: "2026-01-03T00:00:00.000Z",
    },
    product: { name: "Shirts", articleCode: "A-1" },
    location: { name: "Hall A" },
  },
  {
    bale: {
      id: 2,
      baleCode: "B-2",
      weightKg: "10",
      costPerKg: "4",
      category: "Summer",
      status: "SOLD",
      warehouseLocation: "Rack 3",
    },
  },
];

function openBatch(options: RenderPageOptions = {}) {
  const left: string[] = [];
  const page = renderPage(
    <BatchDetail batchId={7} onBack={() => left.push("back")} onDeleted={() => left.push("deleted")} />,
    {
      appMode: "factory",
      company: { companyType: "factory" },
      ...options,
      api: (api) => {
        api.get(API, [batch, { ...batch, id: 8, name: "Other" }]);
        api.get(`${API}/7`, batch);
        api.get(`${API}/7/sources`, [
          { id: 1, mixBatchId: 7, sourceType: "container", weightKg: "200", costPerKg: "2", totalCost: "400" },
        ]);
        api.get("/api/factory/bales", bales);
        options.api?.(api);
      },
    }
  );
  return { page, left };
}

describe("one batch", () => {
  it("shows the figures of this batch, its sources and its bales", async () => {
    const { page } = openBatch();
    expect(await screen.findByTestId("text-batch-name")).toHaveTextContent("Cyprus mix");
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent("200 kg");
    expect(screen.getByTestId("text-used-weight")).toHaveTextContent("50 kg");
    expect(screen.getByTestId("text-remaining-weight")).toHaveTextContent("150 kg");
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(screen.getByTestId("row-source-1")).toHaveTextContent("200");
    expect(screen.getByTestId("row-bale-1")).toHaveTextContent(/B-1Shirts.*A-1.*40.*Hall A/);
    expect(screen.getByTestId("row-bale-2")).toHaveTextContent(/B-2.*Summer.*Rack 3/);
    expect(screen.getByTestId("summary-footer")).toHaveTextContent(/Total Bales: 2.*50 kg/);
    expect(page.api.callsTo("GET", "/api/factory/bales")[0].query.get("mixBatchId")).toBe("7");
  });

  it("goes back from a batch that is gone, and says when nothing was made from it", async () => {
    const gone = openBatch({ api: (api) => api.get(`${API}/7`, respond(404, { message: "Mix batch not found" })) });
    expect(await screen.findByText("Batch not found", {}, { timeout: 8000 })).toBeInTheDocument();
    await gone.page.user.click(screen.getByTestId("button-back"));
    expect(gone.left).toEqual(["back"]);
    gone.page.unmount();
    openBatch({
      api: (api) => {
        api.get(`${API}/7/sources`, []);
        api.get("/api/factory/bales", []);
      },
    });
    expect(await screen.findByText("No bales produced from this batch yet")).toBeInTheDocument();
    expect(screen.getByText("No sources recorded")).toBeInTheDocument();
  }, 15000);

  it("edits the name and keeps the notes that were there", async () => {
    const { page } = openBatch({ api: (api) => api.patch(`${API}/7`, batch) });
    await page.user.click(await screen.findByTestId("button-edit-batch"));
    expect(await screen.findByTestId("input-edit-batch-name")).toHaveValue("Cyprus mix");
    fill("input-edit-batch-name", "Spain mix");
    await page.user.click(screen.getByTestId("button-save-edit"));
    expect(await screen.findByText("Batch updated successfully")).toBeInTheDocument();
    expect(page.sent("PATCH", `${API}/7`)).toEqual([{ name: "Spain mix", notes: "Dry" }]);
    page.api.patch(`${API}/7`, respond(409, { message: "Batch is closed" }));
    await page.user.click(screen.getByTestId("button-edit-batch"));
    await page.user.click(await screen.findByTestId("button-save-edit"));
    expect(await screen.findByText("Batch is closed")).toBeInTheDocument();
  });

  it("deletes after the confirmation and leaves the page", async () => {
    const { page, left } = openBatch({
      api: (api) => api.delete(`${API}/7`, respond(409, { message: "Bales were sold" })),
    });
    await page.user.click(await screen.findByTestId("button-delete-batch"));
    await page.user.click(screen.getByTestId("button-cancel-delete"));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-batch"));
    await page.user.click(screen.getByTestId("button-confirm-delete"));
    expect(await screen.findByText("Bales were sold")).toBeInTheDocument();
    expect(left).toEqual([]);
    page.api.delete(`${API}/7`, { success: true });
    await page.user.click(screen.getByTestId("button-confirm-delete"));
    await waitFor(() => expect(left).toEqual(["deleted"]));
  });
});
