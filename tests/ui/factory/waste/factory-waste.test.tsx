/** Factory waste: entries of a period, their total, adding one and deleting one. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryWaste from "@/pages/factory/waste/FactoryWaste";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";
import { pickOption, rowCells } from "../pickers";

const WASTE = "/api/factory/waste";
/** The kilos are a database decimal, which the API sends as text. */
const entry = (id: number, kgWaste: string, changes = {}) => ({
  id,
  companyId: 1,
  date: "2026-06-10",
  wasteType: "GARBAGE",
  kgWaste,
  reason: "Wet",
  mixBatchId: 7,
  supplierId: 8,
  containerId: 9,
  createdBy: "1",
  ...changes,
});
const blank = { wasteType: null, reason: null, mixBatchId: null, supplierId: null, containerId: null };
const openWaste = ({ api, ...options }: RenderPageOptions = {}) =>
  renderPage(<FactoryWaste />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get(WASTE, [entry(1, "12.500"), entry(2, "3.250", blank)]);
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });
const fill = (testId: string, value: string) => fireEvent.change(screen.getByTestId(testId), { target: { value } });

describe("factory waste", () => {
  it("opens on the day a dashboard link names", async () => {
    window.history.replaceState(null, "", "/factory/intelligence/production-hub?section=waste&date=2026-06-10");
    const page = openWaste();
    await screen.findByTestId("row-waste-1");
    expect(page.api.callsTo("GET", WASTE)[0]?.query.toString()).toBe("from=2026-06-10&to=2026-06-10");
    expect(window.location.search).toBe("?section=waste");
    window.history.replaceState(null, "", "/");
  });

  it("lists the last thirty days and adds the kilos up", async () => {
    const page = openWaste();
    await screen.findByTestId("row-waste-1");
    expect(rowCells("row-waste-1").slice(0, 7)).toEqual(["10/06/2026", "GARBAGE", "12.5", "Wet", "7", "8", "9"]);
    expect(rowCells("row-waste-2").slice(1, 7)).toEqual(["—", "3.25", "—", "—", "—", "—"]);
    expect(screen.getByTestId("text-total-waste-kg")).toHaveTextContent("15.75");
    expect(page.api.callsTo("GET", WASTE)[0]?.query.toString()).toBe("from=2026-05-16&to=2026-06-15");
  });

  it("exports the entries with their total", async () => {
    const files = captureDownloads();
    const page = openWaste();
    await screen.findByTestId("row-waste-1");
    await page.user.click(screen.getByRole("button", { name: /export/i }));
    await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
    await waitFor(() => expect(files).toHaveLength(1));
    const rows = await workbookRows(files[0]);
    expect(rows.find((row) => row.includes("GARBAGE"))).toEqual(["10/06/2026", "GARBAGE", 12.5, "Wet", 7, 8, 9]);
    expect(rows.find((row) => row[0] === "Total")?.[2]).toBe(15.75);
  });

  it("says when there is nothing, and offers another try when it cannot load", async () => {
    const page = openWaste({ api: (api) => api.get(WASTE, respond(500, { message: "Down" })) });
    page.api.get(WASTE, []);
    await page.user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("text-no-data")).toHaveTextContent("No waste entries for selected range");
    expect(screen.getByTestId("text-total-waste-kg")).toHaveTextContent("0.00");
  });

  it("adds an entry with its links, keeping what was typed when the server refuses", async () => {
    const page = openWaste({ api: (api) => api.post(WASTE, respond(400, { message: "Invalid quantity" })) });
    await page.user.click(await screen.findByTestId("button-add-waste"));
    await waitFor(() => expect(screen.getByTestId("input-waste-date")).toHaveValue("2026-06-15"));
    fill("input-waste-date", "2026-06-14");
    fill("input-waste-kg", "4.5");
    fill("input-waste-reason", " Torn ");
    fill("input-waste-mix-batch-id", "7");
    fill("input-waste-supplier-id", "8");
    fill("input-waste-container-id", "9");
    await pickOption(page, "select-waste-type", "Wipers");
    await page.user.click(screen.getByTestId("button-submit-waste"));
    expect(await screen.findByText("Invalid quantity")).toBeInTheDocument();
    expect(screen.getByTestId("input-waste-kg")).toHaveValue("4.5");
    page.api.post(WASTE, entry(3, "4.500"));
    await page.user.click(screen.getByTestId("button-submit-waste"));
    await waitFor(() => expect(screen.queryByTestId("input-waste-kg")).not.toBeInTheDocument());
    expect(page.sent("POST", WASTE).at(-1)).toEqual({
      date: "2026-06-14",
      kgWaste: 4.5,
      wasteType: "WIPERS",
      reason: "Torn",
      mixBatchId: 7,
      supplierId: 8,
      containerId: 9,
    });
    await page.user.click(screen.getByTestId("button-add-waste"));
    await waitFor(() => expect(screen.getByTestId("input-waste-kg")).toHaveValue(""));
    fill("input-waste-kg", "2");
    await pickOption(page, "select-waste-type", "Garbage");
    await pickOption(page, "select-waste-type", "— None —");
    await page.user.click(screen.getByTestId("button-submit-waste"));
    await waitFor(() => expect(page.sent("POST", WASTE).at(-1)).toEqual({ date: "2026-06-15", kgWaste: 2 }));
  });

  it("deletes an entry only after confirming", async () => {
    const page = openWaste({
      api: (api) => api.delete(`${WASTE}/1`, respond(404, { message: "Waste entry not found" })),
    });
    await page.user.click(await screen.findByTestId("button-delete-waste-1"));
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-waste-1"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-waste"));
    expect(await screen.findByText("Waste entry not found")).toBeInTheDocument();
    page.api.delete(`${WASTE}/1`, { success: true });
    page.api.get(WASTE, [entry(2, "3.250")]);
    await page.user.click(screen.getByTestId("button-confirm-delete-waste"));
    await waitFor(() => expect(screen.queryByTestId("row-waste-1")).not.toBeInTheDocument());
    expect(screen.queryByText("Delete Waste Entry?")).not.toBeInTheDocument();
  });

  it("is read-only for a viewer", async () => {
    openWaste({ role: "View Only" });
    await screen.findByTestId("row-waste-1");
    expect(screen.queryByTestId("button-add-waste")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-delete-waste-1")).not.toBeInTheDocument();
  });
});
