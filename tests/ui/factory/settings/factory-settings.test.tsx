/** Factory settings: the shared switches, WhatsApp groups, automatic printing and the admin tools. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import FactorySettings from "@/pages/factory/factorysettings/FactorySettings";
import { defaultSettings } from "@/pages/factory/factorysettings/utils";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, sheetRows, workbookFile } from "../../settings/workbooks";

const SETTINGS = "/api/factory/settings";
const AUTOMATIC = "/api/factory/automatic-priority-mode";
const saved = {
  ...defaultSettings,
  laborCostPerKg: 2,
  baleArticlePrefix: "HMD",
  productionWorkerMatrixWhatsappGroupId: "p1@g.us",
};

afterEach(() => vi.restoreAllMocks());

function open(options: RenderPageOptions = {}) {
  return renderPage(<FactorySettings />, {
    role: "Developer",
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get(SETTINGS, saved);
      api.get("/api/locations", [{ id: 3, name: "Warehouse" }]);
      api.get(AUTOMATIC, { enabled: false, canEdit: true });
      api.get("/api/factory/weekly-report-wa-settings", { groupChatId: "", hasCredentials: true });
      const chats = [
        { id: "p1@g.us", name: "Floor", type: "group" },
        { id: "p2@g.us", name: "Office", type: "group" },
        { id: "9@c.us", name: "Maya", type: "user" },
      ];
      api.get("/api/whatsapp/chats", chats);
      api.get("/api/whatsapp/chats/pos", chats);
      options.api?.(api);
    },
  });
}

describe("factory switches", () => {
  it("saves or undoes edits together", async () => {
    let answer: object = respond(500, { message: "Not saved" });
    const page = open({ api: (api) => api.put(SETTINGS, () => answer) });
    await page.user.click(await screen.findByLabelText("KPIs"));
    await page.user.selectOptions(screen.getByLabelText("Bale article code prefix"), "H&M");
    const labour = screen.getByLabelText("Labor Cost per KG");
    await page.user.clear(labour);
    await page.user.type(labour, "0.25");
    const bar = within(screen.getByTestId("factory-settings-save"));
    await page.user.click(bar.getByRole("button", { name: /save/i }));
    expect(await screen.findByText(/Not saved/)).toBeInTheDocument();
    answer = {};
    await page.user.click(bar.getByRole("button", { name: /save/i }));
    expect(await screen.findByText("Factory settings have been updated successfully.")).toBeInTheDocument();
    expect(page.sent("PUT", SETTINGS).at(-1)).toEqual({
      ...saved,
      kpisEnabled: false,
      baleArticlePrefix: "H&M",
      laborCostPerKg: 0.25,
    });
  });

  it("switches everything on at once", async () => {
    const page = open({
      api: (api) => {
        api.get(SETTINGS, { ...saved, kpisEnabled: false, daybookEnabled: false, hideAvgCost: true });
        api.put(SETTINGS, {});
      },
    });
    await page.user.click(await screen.findByTestId("button-enable-all"));
    await waitFor(() => expect(page.sent("PUT", SETTINGS)).toEqual([{ ...saved, hideAvgCost: true }]));
  });

  it("does not offer to save defaults over settings it could not read", async () => {
    let answer: object = respond(500, { message: "Down" });
    const page = open({ api: (api) => api.get(SETTINGS, () => answer) });
    const retry = await within(await screen.findByTestId("factory-settings-error")).findByRole("button", {
      name: "Try again",
    });
    expect(screen.queryByTestId("button-enable-all")).toBeNull();
    answer = saved;
    await page.user.click(retry);
    expect(await screen.findByTestId("button-enable-all")).toBeInTheDocument();
  });

  it("opens the label banners and product images pages", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-open-label-banners"));
    expect(page.path()).toBe("/factory/label-banners");
    await page.user.click(screen.getByTestId("button-open-product-images"));
    expect(page.path()).toBe("/factory/bale-product-images");
  });
});

describe("WhatsApp groups", () => {
  it("keeps unsaved switches when a group is saved, and shows the new group", async () => {
    let group = "p1@g.us";
    const page = open({
      api: (api) => {
        api.get(SETTINGS, () => ({ ...saved, productionWorkerMatrixWhatsappGroupId: group }));
        api.put(SETTINGS, () => {
          group = "p2@g.us";
          return {};
        });
      },
    });
    const kpis = await screen.findByLabelText("KPIs");
    await page.user.click(kpis);
    await page.user.click(await screen.findByTestId("button-change-prod-wa-group"));
    await page.user.type(screen.getByTestId("input-prod-wa-search"), "off");
    await page.user.click(await screen.findByTestId("option-prod-wa-chat-p2@g.us"));
    expect(screen.queryByTestId("option-prod-wa-chat-p1@g.us")).toBeNull();
    await page.user.click(screen.getByTestId("button-save-prod-wa-group"));
    expect(await screen.findByText("Production WhatsApp group updated.")).toBeInTheDocument();
    expect(await screen.findByTestId("text-prod-wa-group")).toHaveTextContent("Office");
    expect(kpis).not.toBeChecked();
    await page.user.click(within(screen.getByTestId("factory-settings-save")).getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(page.sent("PUT", SETTINGS).at(-1)).toMatchObject({
        kpisEnabled: false,
        productionWorkerMatrixWhatsappGroupId: "p2@g.us",
      })
    );
  });

  it("changes nothing when the picker is cancelled", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-select-weekly-wa-group"));
    expect(screen.getByTestId("button-save-weekly-wa-group")).toBeDisabled();
    await page.user.click(await screen.findByTestId("option-weekly-wa-chat-9@c.us"));
    await page.user.click(screen.getByTestId("button-cancel-weekly-wa-group"));
    expect(screen.queryByTestId("text-weekly-wa-group")).toBeNull();
    expect(screen.getByTestId("button-select-weekly-wa-group")).toBeInTheDocument();
  });

  it("offers only groups for attendance, and reports what went wrong", async () => {
    const page = open({ api: (api) => api.put(SETTINGS, respond(400, { message: "Not a group" })) });
    await page.user.click(await screen.findByTestId(/^button-(change|select)-attendance-wa-group$/));
    await page.user.click(await screen.findByTestId("option-attendance-wa-chat-p2@g.us"));
    expect(screen.queryByTestId("option-attendance-wa-chat-9@c.us")).toBeNull();
    await page.user.click(screen.getByTestId("button-save-attendance-wa-group"));
    expect(await screen.findByText(/Not a group/)).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-attendance-wa-search"), "zzz");
    expect(screen.getByText("No chats found")).toBeInTheDocument();
  });

  it("says why the chats are missing", async () => {
    const page = open({ api: (api) => api.get("/api/whatsapp/chats/pos", respond(502, { message: "Phone offline" })) });
    await page.user.click(await screen.findByTestId("button-change-prod-wa-group"));
    expect(await screen.findByText(/Phone offline/)).toBeInTheDocument();
  });
});

describe("automatic priority printing", () => {
  it("only moves after the server agrees", async () => {
    let answer: object = respond(409, { message: "Printing now" });
    const page = open({ api: (api) => api.put(AUTOMATIC, () => answer) });
    const mode = await screen.findByTestId("switch-automatic-priority-mode");
    await waitFor(() => expect(mode).toBeEnabled());
    await page.user.click(mode);
    expect(await screen.findByText(/Printing now/)).toBeInTheDocument();
    expect(mode).not.toBeChecked();
    answer = { enabled: true, canEdit: true };
    await page.user.click(mode);
    expect(await screen.findByText("Automatic Priority Printing enabled")).toBeInTheDocument();
    expect(page.sent("PUT", AUTOMATIC)).toEqual([{ enabled: true }, { enabled: true }]);
  });

  it("is locked without permission or when it cannot be read", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get(AUTOMATIC, () => answer) });
    const card = within(await screen.findByTestId("automatic-priority-mode-card"));
    const retry = await card.findByRole("button", { name: "Try again" });
    answer = { enabled: true, canEdit: false };
    await page.user.click(retry);
    expect(await card.findByText(/Only Admin or Developer users/)).toBeInTheDocument();
    expect(card.getByRole("switch")).toBeDisabled();
  });
});

describe("admin tools", () => {
  it("previews and applies a bulk rename", async () => {
    const PREVIEW = "/api/factory/bale-products/bulk-rename-preview";
    let preview: object = { total: 4, matches: [] };
    const match = { id: 1, code: "HMD13001", currentName: "A-B", newName: "A B" };
    const page = open({
      api: (api) => {
        api.post(PREVIEW, () => preview);
        api.post("/api/factory/bale-products/bulk-rename-apply", { updated: 1 });
      },
    });
    await page.user.type(await screen.findByLabelText("Replace With"), "x");
    await page.user.click(screen.getByTestId("button-preview-rename"));
    expect(await screen.findByText(/none have "-" in their name/)).toBeInTheDocument();
    preview = { total: 4, matches: [match] };
    await page.user.click(screen.getByTestId("button-preview-rename"));
    expect(await screen.findByTestId("row-rename-1")).toHaveTextContent("A B");
    await page.user.type(screen.getByLabelText("Find in Name"), "-");
    expect(screen.queryByTestId("row-rename-1")).toBeNull();
    await page.user.click(screen.getByTestId("button-preview-rename"));
    await page.user.click(await screen.findByTestId("button-apply-rename"));
    expect(await screen.findByText("1 product name(s) updated.")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/bale-products/bulk-rename-apply")).toEqual([{ items: [match] }]);
    preview = respond(400, { message: "Bad prefix" });
    await page.user.type(screen.getByLabelText("Code Prefix"), "9");
    await page.user.click(screen.getByTestId("button-preview-rename"));
    expect(await screen.findByText(/Bad prefix/)).toBeInTheDocument();
  });

  it("imports products from a workbook", async () => {
    let answer: object = respond(400, { message: "No articleCode column" });
    const page = open({ api: (api) => api.post("/api/factory/bale-products/import-excel", () => answer) });
    const card = within(await screen.findByTestId("card-product-import"));
    await page.user.upload(await screen.findByTestId("input-excel-file"), await workbookFile([["articleCode"]]));
    await page.user.click(card.getByTestId("button-upload-excel"));
    expect(await screen.findByText(/No articleCode column/)).toBeInTheDocument();
    answer = { created: 1, updated: 2, categoriesCreated: 3 };
    await page.user.click(card.getByTestId("button-upload-excel"));
    expect(await screen.findByTestId("text-excel-result")).toHaveTextContent(
      "2 product(s) updated, 1 new product(s) created, 3 new category(ies)"
    );
    expect(card.getByTestId("button-upload-excel")).toBeDisabled();
  });

  it("downloads a bale template the upload accepts", async () => {
    const downloads = captureDownloads();
    const page = open();
    await page.user.click(await screen.findByTestId("button-download-bale-template"));
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0].name).toMatch(/\.xlsx$/);
    expect((await sheetRows(downloads[0].blob))[0]).toEqual(["ITEM BARCODE", "QUANTITY", "PRODUCTION DATE"]);
  });

  it("checks old bales before importing them into the chosen location", async () => {
    const row = {
      rowIndex: 2,
      articleCode: "HMD1",
      productName: "Mix",
      productId: 1,
      quantity: 2,
      weight: 50,
      productionDate: "2026-02-11",
    };
    const skipped = [{ rowIndex: 3, articleCode: "", reason: "No code" }];
    let check: object = {
      totalRows: 1,
      validRows: [],
      skippedRows: skipped,
      totalBales: 0,
      totalWeight: 0,
      totalProducts: 0,
    };
    let result: object = respond(500, { message: "Import stopped" });
    const page = open({
      api: (api) => {
        api.post("/api/factory/bales/validate-import", () => check);
        api.post("/api/factory/bales/import-excel", () => result);
      },
    });
    const file = await workbookFile([["ITEM BARCODE"], ["HMD1"]]);
    await page.user.upload(await screen.findByTestId("input-bale-import-file"), file);
    await page.user.click(screen.getByTestId("button-validate-bales"));
    expect(await screen.findByText("Row 3: (empty) - No code")).toBeInTheDocument();
    check = { totalRows: 2, validRows: [row], skippedRows: skipped, totalBales: 2, totalWeight: 100, totalProducts: 1 };
    await page.user.click(screen.getByTestId("button-validate-bales"));
    const finalize = await screen.findByTestId("button-finalize-import-bales");
    expect(finalize).toBeDisabled();
    await page.user.click(screen.getByLabelText("Location / Warehouse"));
    await page.user.click(await screen.findByRole("option", { name: "Warehouse" }));
    await page.user.click(finalize);
    expect(await screen.findByText(/Import stopped/)).toBeInTheDocument();
    result = { totalBalesCreated: 2, skippedRows: 1, skippedDetails: ["Row 3: No code"] };
    await page.user.click(finalize);
    expect(await screen.findByTestId("text-bale-import-result")).toHaveTextContent(
      "2 bale(s) created with automatic REF codes | 1 row(s) skipped"
    );
    expect(screen.queryByTestId("button-finalize-import-bales")).toBeNull();
    await page.user.upload(screen.getByTestId("input-bale-import-file"), file);
    await page.user.click(screen.getByTestId("button-validate-bales"));
    await page.user.click(await screen.findByTestId("button-cancel-import"));
    expect(screen.getByTestId("button-validate-bales")).toBeDisabled();
  });

  it("re-posts other charges that were entered in the wrong currency", async () => {
    const PREVIEW = "/api/factory/admin/other-charges-currency-preview";
    const charge = (id: number) => ({ id, description: `Port ${id}`, amount: "1200.5", currencyCode: "EUR" });
    let preview: object = respond(500, { message: "No preview" });
    let fix: object = respond(409, { message: "Period closed" });
    const page = open({
      api: (api) => {
        api.get(PREVIEW, () => preview);
        api.post("/api/factory/admin/fix-other-charges-currency", () => fix);
      },
    });
    const look = async () => page.user.click(await screen.findByTestId("button-oc-currency-preview"));
    await look();
    expect(await screen.findByText(/No preview/)).toBeInTheDocument();
    preview = { containers: [] };
    await look();
    expect(await screen.findByText("All clear")).toBeInTheDocument();
    preview = { containers: [{ containerId: 7, containerNumber: "C7", charges: [charge(1), charge(2)] }] };
    await look();
    expect(await screen.findByTestId("row-oc-preview-7-0")).toHaveTextContent("1,200.50");
    await page.user.click(screen.getByTestId("button-oc-currency-apply"));
    expect(await screen.findByText(/Period closed/)).toBeInTheDocument();
    fix = { fixed: 1 };
    await page.user.click(screen.getByTestId("button-oc-currency-apply"));
    expect(await screen.findByTestId("text-oc-fix-result")).toHaveTextContent("1 container re-posted in USD");
    expect(page.sent("POST", "/api/factory/admin/fix-other-charges-currency").at(-1)).toEqual({ containerIds: [7] });
  });

  it("recalculates old bale costs", async () => {
    let answer: object = respond(500, { message: "Busy" });
    const page = open({ api: (api) => api.post("/api/factory/raw-stock/recalculate-bale-costs", () => answer) });
    const run = await screen.findByTestId("button-recalculate-bale-costs");
    await page.user.click(run);
    expect(await screen.findByText(/Busy/)).toBeInTheDocument();
    answer = { balesUpdated: 12, message: "Costs updated" };
    await page.user.click(run);
    expect(await screen.findByText("Last run: updated 12 bale(s).")).toBeInTheDocument();
  });
});
