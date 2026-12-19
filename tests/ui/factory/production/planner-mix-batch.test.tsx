import { screen, within } from "@testing-library/react";
import { ATLAS, BALTIC, LOCAL, openRawStock } from "./rawStockFixtures";

const PLAN = "/api/factory/raw-stock/fixed-production-planner";
const BATCH = "/api/factory/mix-batches";

async function openPlanner(options: { role?: string; shortage?: boolean } = {}) {
  const page = openRawStock({
    role: options.role,
    rawStock: options.shortage ? [ATLAS, BALTIC] : [ATLAS, BALTIC, { ...LOCAL, freeKg: "1500" }],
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

it("reviews a chosen tonnage and posts only the planned sources using the existing create operation", async () => {
  const { page, planner } = await openPlanner();
  await page.user.click(planner.getByRole("button", { name: "Create Mix Batch" }));
  expect(await planner.findByText(/Atlas Rags/)).toBeInTheDocument();
  expect(planner.getByText(/Local Sweep/)).toBeInTheDocument();
  expect(page.sent("POST", BATCH)).toHaveLength(0);
  await page.user.click(planner.getByRole("button", { name: "Confirm and create" }));
  expect(await screen.findByText("FMB-TEST-31 created successfully")).toBeInTheDocument();
  expect(page.sent("POST", BATCH)).toEqual([
    expect.objectContaining({
      onHandOnly: true,
      supplierSources: [
        { supplierId: 1, weightKg: "4000" },
        { supplierId: 3, weightKg: "1000" },
      ],
    }),
  ]);
});

it("does not offer mix-batch creation to View Only users", async () => {
  const { page, planner } = await openPlanner({ role: "View Only" });
  expect(planner.queryByRole("button", { name: "Create Mix Batch" })).not.toBeInTheDocument();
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
  await page.user.click(planner.getByRole("button", { name: "Create Mix Batch" }));
  expect(await planner.findByRole("alert")).toHaveTextContent(/Uncategorized is short by 750.5 kg/);
  expect(planner.queryByRole("button", { name: "Confirm and create" })).not.toBeInTheDocument();
  expect(page.sent("POST", BATCH)).toHaveLength(0);
});
