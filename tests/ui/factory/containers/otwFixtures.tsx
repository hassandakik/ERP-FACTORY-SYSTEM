/** Fixtures and the mount helper for the on-the-way (OTW) container tracking tab. */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import FactoryOtwTrackingTab from "@/pages/factory/dailyproductionreport/FactoryOtwTrackingTab";
import type { OtwTrackingTabProps } from "@/pages/factory/factoryotwtrackingtab/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { container, type ContainerRow } from "./containerFixtures";

export const CONTAINERS = "/api/factory/containers";

/** In transit, overdue, USD cost 20,000 kg x 1.5, freight and commission, docs in. */
export const OVERDUE = container({
  id: 11,
  containerNumber: "MSKU-011",
  supplierId: 7,
  supplierName: "Atlas Fibres",
  status: "IN_TRANSIT",
  arrivalDate: "2020-01-10",
  totalKg: "20000",
  ratePerKg: "1.5",
  freight: "2500",
  commissionAmount: "100",
  destination: "Lusaka",
  otwDocsReceived: true,
  otwNote: 'Priority "hot"',
});
/** Arrived, ETA ahead, EUR final payable, no freight. */
export const ARRIVED = container({
  id: 12,
  containerNumber: "TGHU-012",
  supplierId: 9,
  supplierName: "Beta Brokers",
  status: "ARRIVED",
  arrivalDate: "2099-03-01",
  currencyCode: "EUR",
  finalPayableAmount: "8000",
  totalKg: "5000",
});
/** Pending, no supplier, no ETA, nothing priced. */
export const NO_ETA = container({ id: 13, containerNumber: "OOLU-013", status: "PENDING" });
/** Offloaded containers are no longer on the way. */
export const OFFLOADED = container({ id: 14, containerNumber: "CMAU-014", status: "OFFLOADED" });

export const OTW_ROWS: ContainerRow[] = [ARRIVED, OVERDUE, NO_ETA, OFFLOADED];

export interface OtwOptions extends RenderPageOptions {
  rows?: ContainerRow[];
  onEdit?: OtwTrackingTabProps["onEdit"];
}

export function openOtw(options: OtwOptions = {}): RenderedPage {
  const { rows = OTW_ROWS, onEdit, ...rest } = options;
  return renderPage(<FactoryOtwTrackingTab onEdit={onEdit} />, {
    appMode: "factory",
    route: "/tracking?section=containers-otw",
    ...rest,
    api: (api) => {
      api.get(CONTAINERS, rows);
      rest.api?.(api);
    },
  });
}

/** Container numbers in the table, top to bottom. */
export function visibleContainers(): string[] {
  return screen
    .queryAllByTestId(/^row-otw-container-/)
    .map((row) => within(row).getAllByRole("cell")[1].textContent ?? "");
}

/** The value shown on the summary card with this label. */
export function card(label: string): string {
  const stat = defined(
    screen
      .getByText(label, { selector: "[data-responsive-stat-card] span" })
      .closest<HTMLElement>("[data-responsive-stat-card]"),
    "...ement>('[data-responsive-stat-card]')"
  );
  return stat.querySelector("[data-testid^='text-stat-value-']")?.textContent ?? "";
}
