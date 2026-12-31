/**
 * POS container detail (client/src/pages/pos/POSContainerDetail.tsx): item
 * quantities without cost or freight, search, and the no-cost Excel export.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import POSContainerDetail from "@/pages/pos/POSContainerDetail";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const downloads = vi.hoisted(() => [] as Array<{ blob: Blob; filename: string }>);
vi.mock("@/lib/downloadBlob", () => ({
  downloadBlob: (blob: Blob, filename: string) => downloads.push({ blob, filename }),
}));

const DETAIL = {
  container: {
    id: 2,
    containerNumber: "MSKU2",
    supplierName: "Coast Supplies",
    supplierCode: "CS",
    status: "At Border",
    eta: "2026-12-20",
    numberPlate: "ABZ 123",
    trackingLocation: "Chirundu",
    agent: "Ali",
    transporter: "FastTruck",
    docReceived: true,
    docsSentDate: null,
  },
  items: [
    { itemName: "Rice 25kg", itemCode: "C1", quantity: "120" },
    { itemName: "Sugar 50kg", itemCode: "C2", quantity: "40.5" },
  ],
  totalQty: 160.5,
};

function openDetail(options: RenderPageOptions = {}) {
  downloads.length = 0;
  return renderPage(<POSContainerDetail />, {
    role: "POS",
    route: "/pos-containers/2",
    path: "/pos-containers/:id",
    ...options,
    api: (api) => {
      api.get("/api/pos/containers-otw/:id", DETAIL);
      options.api?.(api);
    },
  });
}

async function keepOnly(page: ReturnType<typeof openDetail>, testId: string, dialogName: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: dialogName });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(picker).getByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("POS container detail", () => {
  it("lists item quantities with the container total, and no cost columns", async () => {
    const page = openDetail();
    expect(await screen.findByRole("heading", { name: "Container MSKU2" })).toBeInTheDocument();
    expect(screen.getByTestId("text-pos-container-total-qty")).toHaveTextContent("160.5");
    expect(screen.getByTestId("row-pos-container-item-1")).toHaveTextContent("Sugar 50kg40.5");
    expect(screen.getByText("2 of 2 item lines")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /cost|freight/i })).toBeNull();
    expect(page.api.callsTo("GET", "/api/pos/containers-otw/2")).toHaveLength(1);
  });

  it("shows a loading state first", () => {
    openDetail({ api: (api) => api.get("/api/pos/containers-otw/:id", () => new Promise(() => undefined)) });
    expect(screen.getByTestId("pos-container-detail-loading")).toBeInTheDocument();
  });

  it("explains an unavailable container and leads back to the list", async () => {
    const page = openDetail({
      api: (api) => api.get("/api/pos/containers-otw/:id", respond(404, { message: "Container is not for your shop" })),
    });
    expect(await screen.findByText("Container unavailable")).toBeInTheDocument();
    expect(screen.getByText("Container is not for your shop")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back to containers" }));
    expect(page.path()).toBe("/pos-containers");
  });

  it("searches item lines and explains an empty result", async () => {
    const page = openDetail();
    const search = await screen.findByTestId("input-pos-container-item-search");
    await page.user.type(search, "c2");
    expect(screen.getByText("1 of 2 item lines")).toBeInTheDocument();
    await page.user.type(search, "zz");
    expect(screen.getByText("No items match your search")).toBeInTheDocument();
  });

  it("filters complete item lines while preserving the posted total and full no-cost export", async () => {
    const page = openDetail();
    await screen.findByTestId("row-pos-container-item-1");
    expect(screen.getByTestId("pos-container-detail-items-mobile-item")).toBeInTheDocument();
    await keepOnly(page, "pos-container-detail-items-desktop-item", "Item Name column filter", "Sugar 50kg");
    expect(screen.queryByText("Rice 25kg")).toBeNull();
    expect(screen.getByText("Sugar 50kg")).toBeInTheDocument();
    expect(screen.getByTestId("text-pos-container-total-qty")).toHaveTextContent("160.5");
    await page.user.click(screen.getByTestId("button-pos-container-no-cost-export"));
    expect(await screen.findByText("No-cost export downloaded")).toBeInTheDocument();
    await waitFor(() => expect(downloads).toHaveLength(1));
    const { ExcelJS } = await import("@/lib/excelHelper");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await downloads[0].blob.arrayBuffer());
    const sheet = defined(workbook.getWorksheet("Container Items"), "workbook.getWorksheet('Container Items')");
    expect(sheet.getRow(4).getCell(3).value).toBe("Rice 25kg");
    expect(sheet.getRow(5).getCell(3).value).toBe("Sugar 50kg");
  });

  it("opens a Supplier Partner row by its signed tracking identifier and downloads a no-cost file", async () => {
    const partner = { ...DETAIL, container: { ...DETAIL.container, id: -13, containerNumber: "SP-13" } };
    const page = openDetail({
      route: "/pos-containers/-13",
      api: (api) => api.get("/api/pos/containers-otw/-13", partner),
    });
    expect(await screen.findByRole("heading", { name: "Container SP-13" })).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/pos/containers-otw/-13")).toHaveLength(1);
    await page.user.click(screen.getByTestId("button-pos-container-no-cost-export"));
    await waitFor(() => expect(downloads).toHaveLength(1));
    const { ExcelJS } = await import("@/lib/excelHelper");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await downloads[0].blob.arrayBuffer());
    const sheet = defined(workbook.getWorksheet("Container Items"), "supplier partner export");
    expect(sheet.getRow(3).values).toEqual([undefined, "NO", "BARCODE", "DESCRIPTION", "Q'TY"]);
    expect(sheet.getRow(4).values).toEqual([undefined, 1, "C1", "Rice 25kg", 120]);
  });

  it("says when a container has no items", async () => {
    openDetail({ api: (api) => api.get("/api/pos/containers-otw/:id", { ...DETAIL, items: [], totalQty: 0 }) });
    expect(await screen.findByText("No items found in this container")).toBeInTheDocument();
  });

  it("exports the items without cost or freight", async () => {
    const page = openDetail();
    await page.user.click(await screen.findByTestId("button-pos-container-no-cost-export"));
    expect(await screen.findByText("No-cost export downloaded")).toBeInTheDocument();
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0].filename).toMatch(/^container-msku2-no-cost_\d{4}-\d{2}-\d{2}\.xlsx$/);

    const { ExcelJS } = await import("@/lib/excelHelper");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await downloads[0].blob.arrayBuffer());
    const sheet = defined(workbook.getWorksheet("Container Items"), "workbook.getWorksheet('Container Items')");
    expect(sheet.getRow(2).getCell(4).value).toBe("TRUCK: ABZ 123");
    expect(sheet.getRow(3).values).toEqual([undefined, "NO", "BARCODE", "DESCRIPTION", "Q'TY"]);
    expect(sheet.getRow(5).values).toEqual([undefined, 2, "C2", "Sugar 50kg", 40.5]);
    expect(sheet.getRow(4).values).toEqual([undefined, 1, "C1", "Rice 25kg", 120]);
  });

  it("says why when the file cannot be saved", async () => {
    const page = openDetail();
    const button = await screen.findByTestId("button-pos-container-no-cost-export");
    vi.spyOn(downloads, "push").mockImplementationOnce(() => {
      throw new Error("The disk is full");
    });
    await page.user.click(button);
    expect(await screen.findByText("The disk is full")).toBeInTheDocument();
    expect(screen.queryByText("No-cost export downloaded")).toBeNull();
    expect(downloads).toHaveLength(0);
  });

  it("marks what is not known yet about a container", async () => {
    const unknown = { eta: null, numberPlate: null, trackingLocation: null, agent: null, transporter: null };
    openDetail({
      api: (api) =>
        api.get("/api/pos/containers-otw/:id", {
          ...DETAIL,
          container: { ...DETAIL.container, ...unknown, supplierCode: null, docReceived: false },
        }),
    });
    expect(await screen.findByText("Not assigned")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByText(/Coast Supplies/)).not.toHaveLength(0);
  });

  it("explains rules that hide every item, and a failure without a reason", async () => {
    const page = openDetail();
    await screen.findByTestId("row-pos-container-item-1");
    await page.user.click(screen.getByTestId("pos-container-detail-items-desktop-item"));
    const picker = await screen.findByRole("dialog", { name: "Item Name column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("No items match these column rules")).toBeInTheDocument();
    page.unmount();
    openDetail({ api: (api) => api.get("/api/pos/containers-otw/:id", respond(500, {})) });
    expect(await screen.findByText("Failed to load container")).toBeInTheDocument();
  });
});
