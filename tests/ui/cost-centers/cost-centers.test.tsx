/** The cost center directory: finding, making, editing and archiving centers, and what was charged to one. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { CostCenter, CostCenterActivity } from "@/api/costCentersApi";
import CostCenters from "@/pages/cost-centers/CostCenters";
import { sortCenters } from "@/pages/cost-centers/CostCentersHelpers";
import { answer, choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const center = (over: Partial<CostCenter> = {}): CostCenter => ({
  id: 1,
  companyId: 1,
  code: "WH",
  name: "Warehouse",
  description: "Storage",
  parentId: null,
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...over,
});
const centers = [
  center({ id: 2, code: "WH-01", name: "Night shift", description: null, parentId: 1 }),
  center(),
  center({ id: 3, code: "ADM", name: "Office", description: null }),
];
type Entry = CostCenterActivity["activity"][number];
const entry = (over: Partial<Entry> = {}): Entry => ({
  id: 100,
  voucherId: 55,
  voucherEntryId: 551,
  factoryDaybookEntryId: null,
  amountNative: "40.00",
  amountBase: "40.00",
  currency: "USD",
  costTreatment: "EXPENSE",
  allocationOrigin: "AUTO",
  sourceDate: "2026-03-05T00:00:00.000Z",
  voucherNumber: "PV-55",
  factoryTxType: null,
  ...over,
});

async function openCenters(options: RenderPageOptions = {}) {
  const base = options.appMode === "factory" ? "/api/factory/cost-centers" : "/api/cost-centers";
  const page = renderPage(<CostCenters />, {
    route: "/cost-centers",
    role: "Admin",
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get(base, ({ query }) => ({
        costCenters: query.get("includeArchived")
          ? [...centers, center({ id: 4, code: "OLD", name: "Old yard", active: false })]
          : centers,
      }));
      api.get(`${base}/1/balance`, {
        center: center(),
        baseCurrency: "USD",
        byTreatment: [
          { costTreatment: "EXPENSE", amountBase: "1240.50", entryCount: 3 },
          { costTreatment: "INVENTORY_COST", amountBase: "10.00", entryCount: 1 },
        ],
      });
      api.get(`${base}/1/activity`, { center: center(), activity: [entry()] });
      for (const part of [
        "/automation/accounts",
        "/automation/rules",
        "/automation/failures",
        "/historical/batches",
        "/budgets",
      ])
        api.get(base + part, { accounts: [], rules: [], failures: [], batches: [], budgets: [] });
      for (const part of ["/release-readiness", "/reports/summary", "/historical/reconciliation"])
        api.get(base + part, respond(403, { message: "Not shown here" }));
      options.api?.(api);
    },
  });
  await screen.findByRole("heading", { name: "Cost Centers" });
  return page;
}
const listed = () => screen.queryAllByRole("button", { name: /^View / }).map((button) => button.textContent);

describe("the directory", () => {
  it("lists children under their parent, finds by code and shows archived ones on request", async () => {
    const page = await openCenters();
    await screen.findByRole("button", { name: "View Warehouse" });
    expect(listed()).toEqual(["OfficeADM", "WarehouseWH", "Night shiftWH-01"]);
    await fill(screen.getByRole("searchbox", { name: "Search cost centers" }), "adm");
    expect(listed()).toEqual(["OfficeADM"]);
    await fill(screen.getByRole("searchbox", { name: "Search cost centers" }), "nothing");
    expect(screen.getByText(/^No matching centers/)).toBeInTheDocument();
    await fill(screen.getByRole("searchbox", { name: "Search cost centers" }), "");
    await page.user.click(screen.getByRole("button", { name: "Show archived" }));
    expect(await screen.findByRole("button", { name: "View Old yard" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archive Old yard" })).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Hide archived" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "View Old yard" })).toBeNull());
  });

  it("keeps centers whose parent is missing or that point at each other", () => {
    const loop = [center({ id: 5, code: "A", parentId: 6 }), center({ id: 6, code: "B", parentId: 5 })];
    expect(sortCenters([...loop, center({ id: 7, code: "C", parentId: 99 })])).toEqual([
      { center: expect.objectContaining({ id: 7 }), depth: 0 },
      { center: expect.objectContaining({ id: 5 }), depth: 0 },
      { center: expect.objectContaining({ id: 6 }), depth: 0 },
    ]);
  });

  it("says why it cannot be loaded and reads it again", async () => {
    const page = await openCenters({
      api: (api) => api.get("/api/cost-centers", respond(403, { message: "No access" })),
    });
    expect(await screen.findByText(/^Could not load cost centers/)).toHaveTextContent("No access");
    page.api.get("/api/cost-centers", { costCenters: centers });
    await page.user.click(screen.getAllByRole("button", { name: "Refresh" })[0]);
    expect(await screen.findByRole("button", { name: "View Office" })).toBeInTheDocument();
  });

  it("offers a reader no changes, and goes back to the accounts", async () => {
    const page = await openCenters({ role: "Accountant" });
    await screen.findByRole("button", { name: "View Office" });
    expect(screen.queryByRole("button", { name: /^(Add Cost Center|Edit |Archive )/ })).toBeNull();
    await page.user.click(screen.getByRole("button", { name: /Back/ }));
    expect(page.path()).toBe("/accounts");
  });
});

describe("changing centers", () => {
  it("creates one under a parent and keeps what was typed when refused", async () => {
    const page = await openCenters({
      api: (api) => api.post("/api/cost-centers", respond(409, { message: "Code is already used" })),
    });
    await screen.findByRole("button", { name: "View Office" });
    await page.user.click(screen.getByRole("button", { name: "Add Cost Center" }));
    const dialog = within(await screen.findByRole("dialog", { name: "New Cost Center" }));
    const save = dialog.getByRole("button", { name: "Save Cost Center" });
    expect(save).toBeDisabled();
    await fill(dialog.getByRole("textbox", { name: "Code" }), " WH-02 ");
    await fill(dialog.getByRole("textbox", { name: "Name" }), "Loading bay");
    await choose(page, dialog.getByRole("combobox", { name: "Parent Cost Center" }), "WH — Warehouse");
    await page.user.click(save);
    expect(await screen.findByText("Code is already used")).toBeInTheDocument();
    page.api.post("/api/cost-centers", respond(201, center({ id: 9 })));
    await page.user.click(save);
    expect(await screen.findByText("Cost center created")).toBeInTheDocument();
    expect(page.sent("POST", "/api/cost-centers").at(-1)).toMatchObject({
      code: "WH-02",
      name: "Loading bay",
      description: null,
      parentId: 1,
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("edits one, which cannot become its own parent", async () => {
    const page = await openCenters({ api: (api) => api.patch("/api/cost-centers/2", center({ id: 2 })) });
    await page.user.click(await screen.findByRole("button", { name: "Edit Night shift" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit Cost Center" }));
    const parent = dialog.getByRole("combobox", { name: "Parent Cost Center" });
    expect(parent).toHaveTextContent("WH — Warehouse");
    await page.user.click(parent);
    expect(screen.queryByRole("option", { name: /Night shift/ })).toBeNull();
    await page.user.click(await screen.findByRole("option", { name: "None (top level)" }));
    await fill(dialog.getByRole("textbox", { name: "Description (optional)" }), "Evenings");
    await page.user.click(dialog.getByRole("button", { name: "Save Cost Center" }));
    expect(await screen.findByText("Cost center updated")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/cost-centers/2")).toMatchObject([
      { code: "WH-01", name: "Night shift", description: "Evenings", parentId: null },
    ]);
    await page.user.click(screen.getByRole("button", { name: "Edit Office" }));
    await page.user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("archives only after confirmation", async () => {
    const page = await openCenters({
      api: (api) => api.post("/api/cost-centers/3/archive", respond(409, { message: "Has active children" })),
    });
    const archive = await screen.findByRole("button", { name: "Archive Office" });
    await page.user.click(archive);
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(archive);
    await answer(page, "Archive");
    expect(await screen.findByText("Has active children")).toBeInTheDocument();
    page.api.post("/api/cost-centers/3/archive", { success: true });
    await waitFor(() => expect(archive).toBeEnabled());
    await page.user.click(archive);
    await answer(page, "Archive");
    expect(await screen.findByText("Historical allocations are preserved.")).toBeInTheDocument();
  });
});

describe("a center's activity", () => {
  it("totals by treatment and opens the voucher behind a charge", async () => {
    const page = await openCenters();
    expect(screen.getByText(/^Select a cost center to view/)).toBeInTheDocument();
    await page.user.click(await screen.findByRole("button", { name: "View Warehouse" }));
    expect(await screen.findByText("USD 1,240.50")).toBeInTheDocument();
    expect(screen.getByText("Capitalized / inventory")).toBeInTheDocument();
    const voucher = await screen.findByRole("button", { name: "PV-55" });
    expect(screen.getByText(/2026-03-05/)).toHaveTextContent("2026-03-05 · EXPENSE · Automatic");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.user.click(voucher);
    expect(page.path()).toBe("/voucher-detail/55");
  });

  it("pages through a long history", async () => {
    const page = await openCenters({
      api: (api) =>
        api.get("/api/cost-centers/1/activity", ({ query }) => ({
          center: center(),
          activity:
            query.get("offset") === "0"
              ? Array.from({ length: 50 }, (_, i) =>
                  entry({ id: i + 1, voucherNumber: null, voucherId: i + 1, sourceDate: null })
                )
              : [],
        })),
    });
    await page.user.click(await screen.findByRole("button", { name: "View Warehouse" }));
    expect(await screen.findByRole("button", { name: "Voucher #50" })).toBeInTheDocument();
    expect(screen.getAllByText(/^Date unavailable/)).toHaveLength(50);
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("No allocated transactions in this date range.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("button", { name: "Voucher #50" })).toBeInTheDocument();
  });

  it("links factory charges to the factory daybook", async () => {
    const page = await openCenters({
      appMode: "factory",
      route: "/factory/cost-centers",
      api: (api) =>
        api.get("/api/factory/cost-centers/1/activity", {
          center: center(),
          activity: [
            entry({
              voucherId: null,
              voucherEntryId: null,
              factoryDaybookEntryId: 8,
              factoryTxType: "Fuel",
              allocationOrigin: "MANUAL",
            }),
            entry({ id: 101, voucherId: null, voucherEntryId: null }),
            entry({ id: 102 }),
          ],
        }),
    });
    await page.user.click(await screen.findByRole("button", { name: "View Warehouse" }));
    expect(await screen.findByText("Entry #101")).toBeInTheDocument();
    expect(screen.getByText(/· Manual$/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "PV-55" }));
    expect(page.path()).toBe("/factory/voucher-detail/55");
    await page.user.click(screen.getByRole("button", { name: "Fuel #8" }));
    expect(page.path()).toBe("/factory/daybook?entryId=8");
  });
});
