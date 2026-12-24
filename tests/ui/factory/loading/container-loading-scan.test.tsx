/**
 * Container loading scanner (/factory/sales/loading/new?orderId=…), driven
 * through the real query layer: a typed reference + Enter is posted to the
 * loading; an item not on the proforma must be scanned twice; unknown or
 * already-loaded bales are refused with a visible error; a loaded bale is
 * removed after confirmation; and bales are bulk-imported from a workbook.
 */
import { screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { respond } from "../../pageHarness";
import { bale, BALES, openScanner, order, scan } from "./containerLoadingFixtures";

describe("Container loading scanner", () => {
  it("adds a scanned bale and shows the new totals", async () => {
    const page = openScanner({
      api: (api) =>
        api.post(BALES, {
          ...order,
          bales: [bale, { id: 11, baleReference: "REF-2", baleName: "Shirts", articleCode: "A1", weight: "49.5" }],
        }),
    });
    await scan(page, " REF-2 ");
    await waitFor(() => expect(page.sent("POST", BALES)).toEqual([{ scanCode: "REF-2", locationId: 11 }]));
    expect(await screen.findByText("SCANNED")).toBeInTheDocument();
    expect(await screen.findByTestId("row-bale-11")).toHaveTextContent("REF-2");
    await waitFor(() => expect(screen.getByTestId("badge-bale-count")).toHaveTextContent("2"));
    expect(screen.getByTestId("input-scan-code")).toHaveValue("");
    // The success banner hides itself half a second after the scan.
    await waitFor(() => expect(screen.queryByText("SCANNED")).toBeNull(), { timeout: 2000 });
  });

  it("asks for a second scan of an item the proforma did not request", async () => {
    let attempts = 0;
    const page = openScanner({
      api: (api) =>
        api.post(BALES, () => {
          attempts += 1;
          return attempts === 1 ? respond(400, { message: "Not in proforma", notInProforma: true }) : order;
        }),
    });
    await scan(page, "REF-X");
    expect(await screen.findByText("ITEM NOT REQUESTED")).toBeInTheDocument();
    expect(screen.getByText("Scan again to bypass")).toBeInTheDocument();
    await scan(page, "REF-X");
    await waitFor(() =>
      expect(page.sent("POST", BALES)).toEqual([
        { scanCode: "REF-X", locationId: 11 },
        { scanCode: "REF-X", locationId: 11, allowBypassProforma: true },
      ])
    );
    await waitFor(() => expect(screen.queryByText("ITEM NOT REQUESTED")).toBeNull());
  });

  it.each([
    [404, "Bale REF-404 not found"],
    [409, "Bale REF-1 has already been loaded on this container"],
  ])("refuses a bad scan with a visible error (HTTP %i)", async (status, message) => {
    const page = openScanner({ api: (api) => api.post(BALES, respond(status, { message })) });
    await scan(page, "REF-BAD");
    expect(await screen.findByText("SCAN ERROR")).toBeInTheDocument();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByTestId("badge-bale-count")).toHaveTextContent("1");
  });

  it("removes a loaded bale after confirmation", async () => {
    const page = openScanner({ api: (api) => api.delete(`${BALES}/:id`, respond(204)) });
    await page.user.click(await screen.findByTestId("button-remove-bale-10"));
    const dialog = await screen.findByTestId("dialog-confirm-remove-bale");
    await page.user.click(within(dialog).getByTestId("button-confirm-remove-bale"));
    await waitFor(() => expect(page.writes()).toEqual([{ method: "DELETE", path: `${BALES}/10`, body: undefined }]));
    expect(await screen.findByText("Bale removed")).toBeInTheDocument();
  });

  it("imports bales by reference from a workbook", async () => {
    const page = openScanner({
      api: (api) => api.post(`${BALES}/bulk-import`, { added: 1, notFoundRefs: ["REF-9"] }),
    });
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Bales");
    sheet.addRows([["Ref Number"], ["REF-3"], ["REF-9"], [""]]);
    const bytes = await workbook.xlsx.writeBuffer();
    const file = new File([bytes], "bales.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    await screen.findByTestId("row-bale-10");
    await page.user.upload(screen.getByTestId("input-import-file"), file);
    expect(await screen.findByTestId("row-import-ref-0")).toHaveTextContent("REF-3");
    expect(screen.getByTestId("row-import-ref-1")).toHaveTextContent("REF-9");
    await page.user.click(screen.getByTestId("button-confirm-import"));
    await waitFor(() =>
      expect(page.sent("POST", `${BALES}/bulk-import`)).toEqual([{ locationId: 11, refNumbers: ["REF-3", "REF-9"] }])
    );
    expect(await screen.findByText("Import complete — 1 bale added")).toBeInTheDocument();
    expect(screen.getByText("Not found: REF-9")).toBeInTheDocument();
  });

  it("says when a workbook has no usable rows", async () => {
    const page = openScanner();
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Bales").addRows([
      ["Article Code", "Qty"],
      ["A1", 0],
    ]);
    const file = new File([await workbook.xlsx.writeBuffer()], "empty.xlsx");
    await screen.findByTestId("row-bale-10");
    await page.user.upload(screen.getByTestId("input-import-file"), file);
    expect(await screen.findByText("No valid rows found")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("keeps scanning closed to a view-only role", async () => {
    const page = openScanner({ role: "View Only" });
    await screen.findByTestId("row-bale-10");
    await page.user.type(screen.getByTestId("input-scan-code"), "REF-2{Enter}");
    expect(page.writes()).toEqual([]);
  });
});
