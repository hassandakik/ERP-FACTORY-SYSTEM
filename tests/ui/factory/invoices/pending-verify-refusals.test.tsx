/** Pending invoice verification: every refused action says why and leaves the page as it was. */
import { screen, waitFor } from "@testing-library/react";
import { captureDownloads } from "../downloads";
import { respond, type RenderedPage } from "../../pageHarness";
import { serveFile } from "./factoryTestKit";
import { ORDER, openVerify, orderDetail, verification, verifyAction } from "./pendingVerifyPage";

const refused = (message: string) => respond(409, { message });
const EMPTY = verification({ loadedItems: [], totalLoadedBales: 0, totalLoadedWeight: 0 });
type Step = (page: RenderedPage) => Promise<void>;
const click =
  (testId: string): Step =>
  async (page) =>
    page.user.click(await screen.findByTestId(testId));

const applyProforma: Step = async (page) => {
  await verifyAction(page, "menu-apply-proforma-prices");
  await page.user.click(await screen.findByTestId("select-proforma"));
  await page.user.click(await screen.findByRole("option", { name: /PF-12/ }));
  await page.user.click(screen.getByTestId("button-confirm-proforma"));
};

describe("Pending invoice refusals", () => {
  it.each<[string, string, string, Step]>([
    [
      "a charge",
      "charges",
      "Save failed",
      async (page) => {
        await page.user.type(await screen.findByTestId("input-charge-amount"), "5");
        await page.user.click(screen.getByRole("button", { name: "Add Charge" }));
      },
    ],
    ["the container details", "assign-container", "Assignment failed", click("button-save-container")],
    ["selling prices", "reprice", "Update failed", (page) => verifyAction(page, "menu-apply-selling-prices")],
    ["proforma prices", "apply-proforma-prices", "Update failed", applyProforma],
  ])("explains why %s were refused", async (_what, path, title, act) => {
    const page = openVerify({
      api: (api) =>
        api
          .get("/api/factory/customer-proformas", [{ id: 12, name: "PF-12", lineCount: 0 }])
          .get("/api/factory/customer-proformas/12", { id: 12, name: "PF-12", lineCount: 0, lines: [] })
          .post(`${ORDER}/${path}`, refused("Period is locked")),
    });
    await act(page);
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText("Period is locked")).toBeInTheDocument();
    expect(page.sent("POST", `${ORDER}/${path}`)).toHaveLength(1);
  });

  it("keeps a charge whose deletion is refused", async () => {
    const page = openVerify({
      confirmHost: true,
      api: (api) => api.delete(`${ORDER}/charges/:id`, refused("Voucher is locked")),
    });
    await page.user.click(await screen.findByRole("button", { name: "Delete" }));
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Voucher is locked")).toBeInTheDocument();
    expect(screen.getByTestId("row-charge-61")).toBeInTheDocument();
  });

  it("explains refused recoveries and keeps the pasted references", async () => {
    const page = openVerify({
      summary: EMPTY,
      api: (api) =>
        api
          .post(`${ORDER}/auto-recover-bales`, refused("No proforma"))
          .post(`${ORDER}/recover-bales`, refused("Bales are sold")),
    });
    await page.user.click(await screen.findByTestId("button-recover-bales"));
    await page.user.click(await screen.findByTestId("button-confirm-auto-recover"));
    expect(await screen.findByText("No proforma")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("tab-manual-recover"));
    await page.user.type(screen.getByTestId("input-recover-bales"), "R-1");
    await page.user.click(screen.getByTestId("button-confirm-recover"));
    expect(await screen.findByText("Bales are sold")).toBeInTheDocument();
    expect(screen.getByTestId("input-recover-bales")).toHaveValue("R-1");

    await page.user.click(screen.getByTestId("tab-auto-recover"));
    await page.user.click(screen.getByTestId("button-cancel-recover"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("names the first five references that were not found", async () => {
    const page = openVerify({
      summary: EMPTY,
      api: (api) =>
        api.post(`${ORDER}/recover-bales`, { message: "ok", linked: 0, notFound: ["A", "B", "C", "D", "E", "F", "G"] }),
    });
    await page.user.click(await screen.findByTestId("button-recover-bales"));
    await page.user.click(await screen.findByTestId("tab-manual-recover"));
    await page.user.type(screen.getByTestId("input-recover-bales"), "A");
    await page.user.click(screen.getByTestId("button-confirm-recover"));
    expect(await screen.findByText("Not found: A, B, C, D, E (+2 more)")).toBeInTheDocument();
  });

  it("keeps the fix-status dialog open when marking bales sold is refused", async () => {
    const order = orderDetail({ invoiceNumber: "INV-88" });
    const page = openVerify({
      role: "Developer",
      order,
      api: (api) => api.post(`${ORDER}/force-sync-bale-status`, refused("Bales moved")),
    });
    await page.user.click(await screen.findByTestId("button-fix-bale-status"));
    await page.user.click(await screen.findByTestId("button-confirm-fix-bales"));
    expect(await screen.findByText("Bales moved")).toBeInTheDocument();
  });

  it("saves edited shipping details", async () => {
    const page = openVerify({ api: (api) => api.post(`${ORDER}/assign-container`, { bookingInfo: "BK-55" }) });
    await waitFor(() => expect(screen.getByTestId("input-shipping-company")).toHaveValue("MSC"));
    for (const [field, value] of [
      ["container-number", "TGHU1"],
      ["shipping-company", "Maersk"],
      ["destination", "Beira"],
    ]) {
      await page.user.clear(screen.getByTestId(`input-${field}`));
      await page.user.type(screen.getByTestId(`input-${field}`), value);
    }
    await page.user.click(screen.getByTestId("button-save-container"));
    expect(await screen.findByText("Container info saved")).toBeInTheDocument();
    expect(page.sent("POST", `${ORDER}/assign-container`)).toEqual([
      expect.objectContaining({ containerNumber: "TGHU1", shippingCompany: "Maersk", destination: "Beira" }),
    ]);
  });

  it.each([
    ["menu-export-excel", "export-excel", "xlsx"],
    ["menu-export-excel-no-charges", "export-excel?noCharges=1", "xlsx"],
    ["menu-export-pdf", "export-pdf", "pdf"],
  ])("downloads %s", async (item, path, extension) => {
    const files = captureDownloads();
    const page = openVerify();
    const xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    if (extension === "pdf") serveFile(page.api, `${ORDER}/${path}`, "%PDF-1.4 x", "application/pdf");
    else serveFile(page.api, `${ORDER}/${path}`, "PK\u0003\u0004 sheet", xlsx);
    await verifyAction(page, item);
    await waitFor(() => expect(files).toHaveLength(1));
    expect(files[0].name).toMatch(new RegExp(`^invoice-88.*\\.${extension}$`));
  });
});
