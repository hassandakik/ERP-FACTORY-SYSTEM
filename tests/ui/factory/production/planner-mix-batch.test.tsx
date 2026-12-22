import { screen, within } from "@testing-library/react";
import { ATLAS, BALTIC, LOCAL, openRawStock } from "./rawStockFixtures";

const PLAN = "/api/factory/raw-stock/fixed-production-planner";
const BATCH = "/api/factory/mix-batches";

async function openPlanner(options: { role?: string; shortage?: boolean } = {}) {
  const page = openRawStock({
    role: options.role,
    rawStock: options.shortage ? [ATLAS, BALTIC] : [ATLAS, BALTIC, { ...LOCAL, freeKg: "2500" }],
    api: (api) => {
      api.get(PLAN, {
        allocations20t: { "cat:10": options.shortage ? 20000 : 16000, "cat:uncategorized": 4000 },
        locked: true,
        revision: 2,
      });
      api.get("/api/factory/containers", []);
      api.post(BATCH, { id: 31, batchCode: "FMB-TEST-31" });
    },
  });
  await page.user.click(await screen.findByTestId("button-fixed-production-planner"));
  const planner = within(await screen.findByRole("dialog", { name: "Fixed Production Planner" }));
  await planner.findByText("PLAN FOR");
  await page.user.selectOptions(planner.getByLabelText("Coverage calculated for:"), "5");
  return { page, planner };
}

it("shows a read-only weighted cost beside Download PNG and updates it as tonnage changes", async () => {
  const { page, planner } = await openPlanner();
  const toolbarButton = planner.getByRole("button", { name: "Preview Mix Cost" });
  expect(planner.getByTestId("button-fixed-production-download-image").nextElementSibling).toBe(toolbarButton);
  await page.user.click(toolbarButton);
  const preview = within(await planner.findByRole("region", { name: "Mix Cost Preview" }));
  expect(preview.getByText("Blended cost: USD 0.72/kg")).toBeInTheDocument();
  expect(preview.getByText("Estimated material cost: USD 3,600.00")).toBeInTheDocument();
  expect(preview.getByText(/Atlas Rags/)).toBeInTheDocument();
  expect(preview.queryByText(/Baltic Textiles/)).not.toBeInTheDocument();

  await page.user.selectOptions(planner.getByLabelText("Coverage calculated for:"), "10");
  expect(preview.getByText("Blended cost: USD 0.7325/kg")).toBeInTheDocument();
  expect(preview.getByText("Estimated material cost: USD 7,325.00")).toBeInTheDocument();
  expect(preview.getByText(/Baltic Textiles/)).toBeInTheDocument();
  expect(planner.queryByRole("button", { name: /confirm and create/i })).not.toBeInTheDocument();
  expect(page.sent("POST", BATCH)).toHaveLength(0);
});

it("does not expose cost preview to View Only users", async () => {
  const { page, planner } = await openPlanner({ role: "View Only" });
  expect(planner.queryByRole("button", { name: "Preview Mix Cost" })).not.toBeInTheDocument();
  expect(page.sent("POST", BATCH)).toHaveLength(0);
});

it("shows the category shortage even when incoming stock covers it", async () => {
  const page = openRawStock({
    rawStock: [ATLAS, BALTIC, LOCAL],
    api: (api) => {
      api.get(PLAN, { allocations20t: { "cat:10": 16000, "cat:uncategorized": 4000 }, locked: true, revision: 2 });
      api.get("/api/factory/containers", [{ id: 8, supplierId: 3, status: "IN_TRANSIT", totalKg: "8000" }]);
    },
  });
  await page.user.click(await screen.findByTestId("button-fixed-production-planner"));
  const planner = within(await screen.findByRole("dialog", { name: "Fixed Production Planner" }));
  await planner.findByText("PLAN FOR");
  await page.user.selectOptions(planner.getByLabelText("Coverage calculated for:"), "5");
  await page.user.click(planner.getByRole("button", { name: "Preview Mix Cost" }));
  expect(await planner.findByRole("alert")).toHaveTextContent(/Uncategorized is short by 750.5 kg/);
  expect(planner.queryByRole("button", { name: "Confirm and create" })).not.toBeInTheDocument();
  expect(page.sent("POST", BATCH)).toHaveLength(0);
});
