/**
 * Drafts started under one company never carry over to the next: Factory
 * Sheets (status builder) drops unsaved edits and their pending autosave and
 * loads the new company's sheets and history; the invoice-create draft forgets
 * its customer, order and charge; the mix optimizer forgets its target product
 * and material rows.
 *
 * Replaces the source-text checks in the old
 * tests/factory-unification-permission-cache-followup.test.ts:
 *   - "does not keep Status Builder sheets and autosave timers after company change"
 *     (`clearTimeout(autosaveTimerRef.current)`, `setLocalSheets([])`,
 *     `setInitialised(false)` keyed on the selected company)
 *   - "scopes FactoryStatusBuilder.tsx reads" (status-builder/sheets, status-builder/log)
 *   - "clears invoice and optimizer drafts when the selected company changes"
 *     (`setSelectedCustomerId("")`, `setOrderId(null)`, `lastCompanyRef`,
 *     `setTargetProduct("")`, `setMaterials([{ supplierId: ... }])`)
 */
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import FactoryMixOptimizer from "@/pages/factory/production-intel-hub/FactoryMixOptimizer";
import { useFactoryStatusBuilderState } from "@/pages/factory/dailyproductionreport/useFactoryStatusBuilderState";
import { useFactoryInvoiceCreateData } from "@/pages/factory/invoice-create/useFactoryInvoiceCreateData";
import type { ApiSheet } from "@/pages/factory/factorystatusbuilder/types";
import {
  COMPANY_A,
  COMPANY_B,
  perCompany,
  renderHookWithCompanySwitch,
  renderWithCompanySwitch,
} from "./companySwitchHarness";

const SHEETS = "/api/factory/status-builder/sheets";
const LOG = "/api/factory/status-builder/log";
const AUTOSAVE_WAIT_MS = 2600; // the page autosaves 2 s after the last edit

const sheet = (companyId: number, name: string, value: number): ApiSheet => ({
  id: 1,
  companyId,
  name,
  orderIndex: 0,
  columns: [{ id: "c_qty", label: "Qty" }],
  rows: [{ id: "r_1", label: "Bales", cells: [value] }],
  updatedAt: "2026-06-01T10:00:00.000Z",
});

function mountStatusBuilder() {
  window.localStorage.clear();
  return renderHookWithCompanySwitch(() => useFactoryStatusBuilderState(), {
    route: "/factory/production-report",
    api: (api, server) => {
      api.get(
        SHEETS,
        perCompany(server, {
          [COMPANY_A]: [sheet(COMPANY_A, "Alpha", 10)],
          [COMPANY_B]: [sheet(COMPANY_B, "Bravo", 20)],
        })
      );
      api.get(
        LOG,
        perCompany(server, {
          [COMPANY_A]: [
            { id: 1, sheetId: 1, sheetName: "Alpha", rowLabel: "Bales", columnLabel: "Qty", newValue: "10" },
          ],
          [COMPANY_B]: [
            { id: 2, sheetId: 1, sheetName: "Bravo", rowLabel: "Bales", columnLabel: "Qty", newValue: "20" },
          ],
        })
      );
      api.put(`${SHEETS}/:id`, { ok: true });
    },
  });
}

const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

afterEach(() => cleanup());

describe("Factory Sheets on a company switch", () => {
  it("autosaves an edit two seconds later when the company stays the same", async () => {
    const { api, result } = mountStatusBuilder();
    await waitFor(() => expect(result.current.localSheets.map((s) => s.name)).toEqual(["Alpha"]));
    act(() => result.current.setCellDirect(0, 0, "99"));
    await wait(AUTOSAVE_WAIT_MS);
    await waitFor(() => expect(api.callsTo("PUT", `${SHEETS}/1`)).toHaveLength(1));
  });

  it("drops company A's unsaved edit and its pending autosave, then shows company B's sheets", async () => {
    const { api, result, switchCompany } = mountStatusBuilder();
    await waitFor(() => expect(result.current.localSheets.map((s) => s.name)).toEqual(["Alpha"]));
    act(() => result.current.setCellDirect(0, 0, "99"));
    expect(result.current.isDirty).toBe(true);

    switchCompany();
    expect(result.current.localSheets.map((s) => s.name)).not.toContain("Alpha");
    await waitFor(() => expect(result.current.localSheets.map((s) => s.name)).toEqual(["Bravo"]));
    expect(result.current.localSheets[0].rows[0].cells[0].value).toBe(20);
    expect(result.current.isDirty).toBe(false);

    // The edit made under company A is never saved, under A or under B.
    await wait(AUTOSAVE_WAIT_MS);
    expect(api.callsTo("PUT", `${SHEETS}/:id`)).toEqual([]);
  });

  it("re-reads the sheets and the change history for the new company", async () => {
    const { api, result, switchCompany } = mountStatusBuilder();
    await waitFor(() => expect(result.current.localSheets.map((s) => s.name)).toEqual(["Alpha"]));
    act(() => result.current.setViewMode("history"));
    await waitFor(() => expect(result.current.historyLog?.[0]).toMatchObject({ sheetName: "Alpha" }));
    const sheetReads = api.callsTo("GET", SHEETS).length;
    const logReads = api.callsTo("GET", LOG).length;

    switchCompany();
    expect(result.current.historyLog?.[0]).not.toMatchObject({ sheetName: "Alpha" });
    await waitFor(() => expect(result.current.historyLog?.[0]).toMatchObject({ sheetName: "Bravo" }));
    expect(api.callsTo("GET", SHEETS).length).toBeGreaterThan(sheetReads);
    expect(api.callsTo("GET", LOG).length).toBeGreaterThan(logReads);
  });
});

describe("Invoice create draft on a company switch", () => {
  it("keeps a deep-linked order on first load but forgets customer, order and charge after a switch", async () => {
    const { api, result, switchCompany } = renderHookWithCompanySwitch(() => useFactoryInvoiceCreateData(), {
      route: "/factory/sales/new?orderId=7",
      api: (fake, server) => {
        const order = (customerId: number) => ({
          id: 7,
          customerId,
          orderDate: "2026-06-10T00:00:00.000Z",
          bales: [],
          charges: [],
        });
        fake.get(
          "/api/factory/customer-orders/7",
          perCompany(server, { [COMPANY_A]: order(5), [COMPANY_B]: order(9) })
        );
        fake.get(
          "/api/factory/customer-proformas",
          perCompany(server, { [COMPANY_A]: [], [COMPANY_B]: [{ id: 30, name: "PF-B", isActive: true, lineCount: 1 }] })
        );
      },
    });
    // Initial company hydration keeps ?orderId= and fills the customer from the order.
    expect(result.current.orderId).toBe(7);
    await waitFor(() => expect(result.current.selectedCustomerId).toBe("5"));
    act(() => {
      result.current.setChargeName("Freight");
      result.current.setChargeAmount("50");
      result.current.setSelectedLocationId("2");
      result.current.setScanCode("REF-1");
    });

    switchCompany();
    expect(result.current.orderId).toBeNull();
    expect(result.current.selectedCustomerId).toBe("");
    expect(result.current.orderDetail).toBeUndefined();
    expect(result.current.chargeName).toBe("");
    expect(result.current.chargeAmount).toBe("");
    expect(result.current.selectedLocationId).toBe("");
    expect(result.current.scanCode).toBe("");

    // Even if company B also has an order 7, nothing of it (or of A's) refills the draft,
    // and no draft order is created for company A's customer under company B.
    await wait(150);
    expect(result.current.orderId).toBeNull();
    expect(result.current.selectedCustomerId).toBe("");
    expect(result.current.orderDetail).toBeUndefined();
    expect(result.current.activeProforma).toBeNull();
    expect(api.callsTo("POST", "/api/factory/customer-orders")).toEqual([]);
  });
});

describe("Mix optimizer draft on a company switch", () => {
  it("forgets the target product and material rows", async () => {
    const user = userEvent.setup({ delay: null });
    const { switchCompany } = renderWithCompanySwitch(<FactoryMixOptimizer />, {
      route: "/factory/mix-optimizer",
      api: (api, server) => {
        api.get(
          "/api/factory/bale-products",
          perCompany(server, {
            [COMPANY_A]: [{ id: 1, name: "Alpha Mix", articleCode: "A1" }],
            [COMPANY_B]: [{ id: 2, name: "Bravo Mix", articleCode: "B1" }],
          })
        );
        api.get("/api/factory/suppliers", [{ id: 3, name: "Supplier", parentId: null }]);
      },
    });
    await user.click(await screen.findByTestId("select-trigger-target-product"));
    await user.click(await screen.findByRole("option", { name: "Alpha Mix" }));
    expect(screen.getByTestId("select-trigger-target-product")).toHaveTextContent("Alpha Mix");
    await user.click(await screen.findByTestId("button-add-material"));
    expect(screen.getByTestId("row-material-1")).toBeInTheDocument();
    await user.clear(screen.getByTestId("input-kg-available-0"));
    await user.type(screen.getByTestId("input-kg-available-0"), "500");
    expect(screen.getByTestId("input-kg-available-0")).toHaveValue("500");

    switchCompany();
    // Once company B's suppliers and products load, one blank material row is left.
    expect(await screen.findByTestId("row-material-0")).toBeInTheDocument();
    expect(screen.queryByTestId("row-material-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("input-kg-available-0")).toHaveValue("0");
    const target = await screen.findByTestId("select-trigger-target-product");
    expect(target).not.toHaveTextContent("Alpha Mix");
    expect(target).toHaveTextContent("Select a product");
  });
});
