/**
 * Container loading: scan tones and the overload override, import by article code,
 * the import templates, the removed-bales log, the compact view and stock links.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { respond } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";
import { BALES, openScanner, ORDER, order, scan } from "./containerLoadingFixtures";

afterEach(() => vi.unstubAllGlobals());

/** Records the tones the scanner plays: a fixed frequency, or "sweep" for a hard failure. */
function captureTones() {
  const tones: Array<number | "sweep"> = [];
  class FakeAudioContext {
    destination = {};
    currentTime = 0;
    createOscillator() {
      const frequency = {
        value: 0,
        setValueAtTime: () => undefined,
        linearRampToValueAtTime: () => {
          tones.push("sweep");
        },
      };
      return {
        type: "sine",
        frequency,
        connect: () => undefined,
        start: () => {
          if (frequency.value) tones.push(frequency.value);
        },
        stop: () => undefined,
      };
    }
    resume = async () => undefined;
    close = async () => undefined;
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  return tones;
}

async function workbook(rows: unknown[][]) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Bales").addRows(rows);
  return new File([await book.xlsx.writeBuffer()], "bales.xlsx");
}

describe("Container loading scan feedback", () => {
  it("plays its own tone for an accepted, an overloaded and a failed scan", async () => {
    const tones = captureTones();
    const answers = [
      respond(400, { message: "Over the proforma", overloaded: true }),
      order,
      respond(404, { message: "Bale REF-Z not found" }),
    ];
    const page = openScanner({ api: (api) => api.post(BALES, () => answers.shift() ?? order) });
    await scan(page, "REF-O");
    expect(await screen.findByText("QUANTITY EXCEEDED")).toBeInTheDocument();
    await scan(page, "REF-O");
    await waitFor(() => expect(screen.queryByText("QUANTITY EXCEEDED")).toBeNull());
    await scan(page, "REF-Z");
    expect(await screen.findByText("Bale REF-Z not found")).toBeInTheDocument();
    expect(page.sent("POST", BALES)).toEqual([
      { scanCode: "REF-O", locationId: 11 },
      { scanCode: "REF-O", locationId: 11, allowBypassOverload: true },
      { scanCode: "REF-Z", locationId: 11 },
    ]);
    await waitFor(() => expect(tones).toEqual([550, 1000, "sweep"]));
    // The failure banner clears itself.
    await waitFor(() => expect(screen.queryByText("SCAN ERROR")).toBeNull());
  });

  it("refuses to scan into a loading that is already finalized", async () => {
    const page = openScanner({ api: (api) => api.get(ORDER, { ...order, status: "INVOICED" }) });
    await scan(page, "REF-2");
    expect(await screen.findByText("Loading is no longer scannable")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("sends every scan past the proforma while Ignore Proforma is on", async () => {
    const page = openScanner({ api: (api) => api.post(BALES, order) });
    await screen.findByTestId("row-bale-10");
    const ignore = screen.getByTestId("button-ignore-proforma");
    await page.user.click(ignore);
    expect(ignore).toHaveAttribute("aria-pressed", "true");
    await scan(page, "REF-3");
    await waitFor(() =>
      expect(page.sent("POST", BALES)).toEqual([{ scanCode: "REF-3", locationId: 11, allowBypassProforma: true }])
    );
    await page.user.click(ignore);
    expect(ignore).toHaveAttribute("aria-pressed", "false");
  });
});

describe("Container loading import", () => {
  it("imports quantities by article code and lists what was short", async () => {
    const page = openScanner({
      api: (api) =>
        api.post(`${BALES}/bulk-import`, {
          added: 3,
          notFound: [{ articleCode: "B2", requestedQty: 4, foundQty: 1 }],
        }),
    });
    await screen.findByTestId("row-bale-10");
    await page.user.upload(
      screen.getByTestId("input-import-file"),
      await workbook([
        ["Article Code", "Qty"],
        ["A1", 2],
        ["B2", 4],
        ["C3", 0],
      ])
    );
    const dialog = await screen.findByRole("dialog", { name: "Import Bales from Excel" });
    expect(within(dialog).getByTestId("row-import-preview-1")).toHaveTextContent("B24");
    expect(within(dialog).getByText("6 total bales across 2 article codes")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Add 6 Bales" }));
    expect(await screen.findByText("Import complete — 3 bales added")).toBeInTheDocument();
    expect(screen.getByText("Short: B2: requested 4, found 1")).toBeInTheDocument();
    expect(page.sent("POST", `${BALES}/bulk-import`)).toEqual([
      {
        locationId: 11,
        items: [
          { articleCode: "A1", qty: 2 },
          { articleCode: "B2", qty: 4 },
        ],
      },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the preview when the import is refused, and drops it on cancel", async () => {
    const page = openScanner({
      api: (api) => api.post(`${BALES}/bulk-import`, respond(409, { message: "Loading is closed" })),
    });
    await screen.findByTestId("row-bale-10");
    await page.user.upload(screen.getByTestId("input-import-file"), await workbook([["Ref"], ["REF-3"]]));
    await page.user.click(await screen.findByRole("button", { name: "Add 1 Bale" }));
    expect(await screen.findByText("Loading is closed")).toBeInTheDocument();
    expect(screen.getByTestId("row-import-ref-0")).toHaveTextContent("REF-3");
    await page.user.click(screen.getByTestId("button-cancel-import"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says when the file is not a workbook", async () => {
    const page = openScanner();
    await screen.findByTestId("row-bale-10");
    await page.user.upload(screen.getByTestId("input-import-file"), new File(["not a workbook"], "bales.xlsx"));
    expect(await screen.findByText("Parse error")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("downloads both import templates", async () => {
    const saved = captureDownloads();
    const page = openScanner();
    await screen.findByTestId("row-bale-10");
    await page.user.upload(screen.getByTestId("input-import-file"), await workbook([["Ref"], ["REF-3"]]));
    await page.user.click(await screen.findByTestId("button-download-ref-template"));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 30_000 });
    await page.user.click(screen.getByTestId("button-download-article-template"));
    await waitFor(() => expect(saved).toHaveLength(2), { timeout: 30_000 });
    expect(saved.map((file) => file.name)).toEqual([
      "bale-import-ref-number-template.xlsx",
      "bale-import-article-code-template.xlsx",
    ]);
    expect((await workbookRows(saved[0]))[0]).toEqual(["Ref Number"]);
    expect((await workbookRows(saved[1])).slice(0, 2)).toEqual([
      ["Article Code", "Qty"],
      ["ART001", 10],
    ]);
  }, 60_000);
});

describe("Container loading history and views", () => {
  const removals = [
    {
      id: 1,
      orderId: 77,
      baleId: 30,
      referenceNumber: "REF-30",
      articleCode: "A1",
      productName: "Shirts",
      weightKg: "48.50",
      removedByUsername: "loader",
      removedAt: "2026-06-10T09:00:00.000Z",
    },
    {
      id: 2,
      orderId: 77,
      baleId: 31,
      referenceNumber: "REF-31",
      articleCode: null,
      productName: null,
      weightKg: null,
      removedByUsername: null,
      removedAt: "2026-06-11T09:00:00.000Z",
    },
  ];

  it("lists the removed bales and filters them by reference", async () => {
    const page = openScanner({ api: (api) => api.get(`${ORDER}/bale-removals`, removals) });
    expect(await screen.findByTestId("badge-removal-count")).toHaveTextContent("2");
    // Once the loading is restored the scan field takes the focus, which closes any open menu.
    await waitFor(() => expect(screen.getByTestId("input-scan-code")).toHaveFocus());
    await page.user.click(screen.getByTestId("button-toggle-removal-log"));
    expect(screen.getByTestId("row-removal-1")).toHaveTextContent("REF-30A148.5 kgloader");
    expect(screen.getByTestId("row-removal-2")).toHaveTextContent("REF-31———");

    await page.user.click(screen.getByTestId("loading-removals-desktop-reference"));
    const filter = await screen.findByRole("dialog", { name: "Reference column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(filter).findByRole("checkbox", { name: "REF-31" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByTestId("row-removal-1")).toBeNull());
    expect(screen.getByTestId("row-removal-2")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-toggle-removal-log"));
    expect(screen.queryByTestId("row-removal-2")).toBeNull();
  });

  it("switches to article totals and back, and opens the article's stock", async () => {
    const page = openScanner();
    await screen.findByTestId("row-bale-10");
    await page.user.click(screen.getByTestId("button-toggle-view-mode"));
    expect(screen.queryByTestId("row-bale-10")).toBeNull();
    expect(screen.getByTestId("group-article-A1")).toHaveTextContent("50 kg");
    await page.user.click(screen.getByTestId("button-toggle-view-mode"));
    expect(screen.getByTestId("row-bale-10")).toBeInTheDocument();

    await page.user.click(await screen.findByTestId("button-stock-detail-A1"));
    const target = new URL(page.path(), "http://localhost");
    expect(target.pathname).toBe("/factory/stock-bale-list");
    expect(target.searchParams.get("articleCode")).toBe("A1");
    expect(target.searchParams.get("locationId")).toBe("11");
  });

  it("opens the truck dispatch of the loading", async () => {
    const page = openScanner();
    await page.user.click(await screen.findByTestId("button-loading-dispatch"));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/77");
  });
});
