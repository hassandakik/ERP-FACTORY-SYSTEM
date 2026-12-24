/** The Excel files of a stock transfer, the lines a revision records, and a revision that must not be sent. */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { computeTransferRevisionDiff } from "@/pages/vouchers/stock-transfer-form/transferRevisionDiff";
import { captureDownloads, readWorkbook } from "../factory/downloads";
import { respond, type RenderPageOptions } from "../pageHarness";
import { BRANCH, OIL, RICE, WAREHOUSE, openTransferForm, typeQuantity } from "./stockTransferPage";

afterEach(() => vi.restoreAllMocks());

function openSaved(transfer: object = {}, api?: RenderPageOptions["api"], optional = false) {
  return openTransferForm(
    { voucherIdToEdit: 90 },
    {
      route: "/vouchers?tab=transfer&edit=90",
      api: (fake) => {
        fake.get("/api/excel-export/appearance", {
          appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
          companyName: "Test Co",
        });
        fake.get("/api/vouchers/90", { id: 90, voucherDate: "2026-08-01", optional, voucherNumber: "TRANSFER-90" });
        fake.get("/api/stock-transfers", [
          {
            id: 9,
            voucherId: 90,
            destinationLocationId: BRANCH.id,
            notes: "Weekly",
            items: [
              { stockItemId: RICE.id, sourceLocationId: WAREHOUSE.id, quantity: "5", rate: "10" },
              { stockItemId: OIL.id, sourceLocationId: WAREHOUSE.id, quantity: "2", rate: "8" },
            ],
            ...transfer,
          },
        ]);
        fake.get("/api/stock-transfers/9/revisions", []);
        api?.(fake);
      },
    }
  );
}
type Page = ReturnType<typeof openSaved>;
const loaded = () => waitFor(() => expect(screen.getByTestId("input-item-name-1")).toHaveValue(OIL.name));
async function exportAs(page: Page, kind: "Summary Export" | "Detailed Export") {
  await page.user.click(screen.getByRole("button", { name: /Export/ }));
  await page.user.click(await screen.findByRole("menuitem", { name: kind }));
}
async function rows(saved: ReturnType<typeof captureDownloads>) {
  await waitFor(() => expect(saved).toHaveLength(1));
  const [sheet] = Object.values(await readWorkbook(saved[0]));
  return sheet.map((cells) => cells.map((cell) => String(cell ?? "")));
}

describe("exporting a stock transfer", () => {
  it("lists every line with its amount in the detailed file", async () => {
    const saved = captureDownloads();
    const page = openSaved();
    await loaded();
    await exportAs(page, "Detailed Export");
    expect(await screen.findByText(/with 2 items\./)).toBeInTheDocument();
    const lines = (await rows(saved)).map((cells) => cells.join("|"));
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          `${WAREHOUSE.name}|${BRANCH.name}|${RICE.code}|${RICE.name}|5.00|10.00|50.00|Weekly|No`
        ),
        expect.stringContaining(`${WAREHOUSE.name}|${BRANCH.name}|${OIL.code}|${OIL.name}|2.00|8.00|16.00|Weekly|No`),
      ])
    );
  });

  it("still lists a line whose item and places are no longer listed", async () => {
    const saved = captureDownloads();
    const gone = { stockItemId: 99, sourceLocationId: 55, quantity: "3", rate: null };
    const known = { stockItemId: OIL.id, sourceLocationId: WAREHOUSE.id, quantity: "2", rate: "8" };
    const page = openSaved({ destinationLocationId: 77, notes: null, items: [gone, known] }, undefined, true);
    await loaded();
    await exportAs(page, "Detailed Export");
    const lines = await rows(saved);
    const last = lines.filter((cells) => cells.includes("Yes")).map((cells) => cells.slice(-9));
    expect(last).toEqual([
      ["", "", "", "", "3.00", "0.00", "0.00", "", "Yes"],
      [WAREHOUSE.name, "", OIL.code, OIL.name, "2.00", "8.00", "16.00", "", "Yes"],
    ]);
  });

  it("adds the transfer up on one line in the summary, and says when it is optional", async () => {
    const saved = captureDownloads();
    const page = openSaved({ notes: null }, undefined, true);
    await loaded();
    await exportAs(page, "Summary Export");
    expect(await screen.findByText("Export successful")).toBeInTheDocument();
    const line = (await rows(saved)).find((cells) => cells[0] === "Stock Transfer") ?? [];
    expect(line).toEqual(expect.arrayContaining([BRANCH.name, "2", "7.00", "66.00", "Yes"]));
  });

  it("makes no file when no line has a quantity", async () => {
    const saved = captureDownloads();
    const page = openSaved();
    await loaded();
    await typeQuantity(page, 0, "-5");
    await typeQuantity(page, 1, "-2");
    await exportAs(page, "Detailed Export");
    expect(await screen.findByText("Add at least one entry before exporting.")).toBeInTheDocument();
    expect(saved).toEqual([]);
  });
});

describe("saving a revision", () => {
  async function submit(page: Page) {
    await loaded();
    await typeQuantity(page, 0, "+3");
    await page.user.click(screen.getByTestId("button-save-transfer-revision"));
    const dialog = await screen.findByRole("dialog", { name: "Save as Revision" });
    await page.user.click(within(dialog).getByRole("button", { name: "Save Revision" }));
  }

  it("records nothing when the transfer itself is refused", async () => {
    const page = openSaved({}, (fake) =>
      fake.patch("/api/vouchers/90", respond(409, { message: "Voucher is locked" }))
    );
    await submit(page);
    expect((await screen.findAllByText("Voucher is locked")).length).toBeGreaterThan(0);
    expect(page.sent("POST", "/api/stock-transfers/9/revisions")).toEqual([]);
  });
});

describe("the lines a revision records", () => {
  const names = [RICE, OIL];
  const places = [WAREHOUSE];
  const saved = [
    { stockItemId: RICE.id, sourceLocationId: WAREHOUSE.id, quantity: "5" },
    { stockItemId: OIL.id, sourceLocationId: WAREHOUSE.id, quantity: "2" },
  ];

  it("has none before the saved transfer is known", () => {
    expect(computeTransferRevisionDiff(undefined, names, places, [{ stockItemId: RICE.id, quantity: "1" }])).toEqual(
      []
    );
  });

  it("records a removed line down to zero under its saved names, and skips unchanged and blank lines", () => {
    const kept = { stockItemId: OIL.id, sourceLocationId: WAREHOUSE.id, quantity: "2.0004" };
    expect(computeTransferRevisionDiff(saved, names, places, [kept, { stockItemId: 0, quantity: "9" }])).toEqual([
      {
        stockItemId: RICE.id,
        stockItemName: RICE.name,
        sourceLocationId: WAREHOUSE.id,
        sourceLocationName: WAREHOUSE.name,
        originalQuantity: 5,
        delta: -5,
        newQuantity: 0,
      },
    ]);
  });

  it("records an added line from nothing, and a line moved to another source as two changes", () => {
    const moved = { stockItemId: RICE.id, stockItemName: RICE.name, sourceLocationId: 7, sourceLocationName: "Annex" };
    const changes = computeTransferRevisionDiff([saved[0]], names, places, [{ ...moved, quantity: "5" }]);
    expect(changes.map((line) => [line.sourceLocationName, line.originalQuantity, line.delta])).toEqual([
      [WAREHOUSE.name, 5, -5],
      ["Annex", 0, 5],
    ]);
  });

  it("leaves names blank for an item and source that are no longer listed", () => {
    const gone = [
      { stockItemId: 99, sourceLocationId: null, quantity: "3" },
      { stockItemId: 98, sourceLocationId: 55, quantity: "not a number" },
    ];
    expect(computeTransferRevisionDiff(gone, names, places, [{ stockItemId: 98, sourceLocationId: 55 }])).toEqual([
      {
        stockItemId: 99,
        stockItemName: "",
        sourceLocationId: null,
        sourceLocationName: "",
        originalQuantity: 3,
        delta: -3,
        newQuantity: 0,
      },
    ]);
  });
});
