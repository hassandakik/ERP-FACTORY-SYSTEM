/**
 * Behavioural coverage for the scan-audit line under each loaded bale.
 *
 * Audit metadata now travels on the order's bale rows, so the loading panel
 * does not issue a second growing request after every scan.
 */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ScannedBalesPanel } from "@/pages/factory/factorycontainerloadingscan/ScannedBalesPanel";
import type { FactoryContainerLoadingScanModel } from "@/pages/factory/factorycontainerloadingscan/useFactoryContainerLoadingScanModel";
import type { OrderBale } from "@/pages/factory/factorycontainerloadingscan/types";
import { translateFactoryContainerLoadingText } from "@/i18n/factoryContainerLoadingTranslations";

type TestBale = Pick<
  OrderBale,
  "id" | "baleReference" | "baleName" | "articleCode" | "weight" | "scannedBy" | "scannedAt"
>;

const BALES: TestBale[] = [
  {
    id: 10,
    baleReference: "REF-10",
    baleName: "Shirts",
    articleCode: "A1",
    weight: "50",
    scannedBy: "loader",
    scannedAt: "2026-08-28T10:00:00.000Z",
  },
  {
    id: 11,
    baleReference: "REF-11",
    baleName: "Shirts",
    articleCode: "A1",
    weight: "48",
    scannedBy: "supervisor",
    scannedAt: "2026-08-28T11:30:00.000Z",
  },
];

type Model = FactoryContainerLoadingScanModel;
type MutationKey = "addBaleMutation" | "removeBaleMutation" | "emptyContainerMutation";
/** What the panel reads: the model's own members, with idle mutations reduced to the state it shows. */
type PanelModel = Partial<Omit<Model, MutationKey | "bales" | "orderedGroups">> & {
  bales: TestBale[];
  orderedGroups: Array<Omit<Model["orderedGroups"][number], "bales"> & { bales: TestBale[] }>;
  addBaleMutation: Pick<Model["addBaleMutation"], "isPending">;
  removeBaleMutation: Pick<Model["removeBaleMutation"], "isPending">;
  emptyContainerMutation: Pick<Model["emptyContainerMutation"], "isPending" | "mutate">;
};

function buildModel(bales: TestBale[] = BALES): FactoryContainerLoadingScanModel {
  const model: PanelModel = {
    tr: (key: Parameters<typeof translateFactoryContainerLoadingText>[0], params?: Record<string, string | number>) =>
      translateFactoryContainerLoadingText(key, "en", params),
    orderId: 77,
    bales,
    totalWeight: bales.reduce((sum, bale) => sum + Number(bale.weight || 0), 0),
    viewMode: "detailed",
    lastScannedRef: null,
    scanFlash: null,
    scanCode: "",
    scanInputClass: "",
    selectedLocationId: "11",
    ignoreProforma: false,
    baleRemovals: [],
    showRemovalLog: false,
    orderedGroups: [{ articleCode: "A1", baleName: "Shirts", totalWeight: 98, bales }],
    scannerRef: { current: null },
    importFileRef: { current: null },
    addBaleMutation: { isPending: false },
    removeBaleMutation: { isPending: false },
    showEmptyContainerConfirm: false,
    setShowEmptyContainerConfirm: vi.fn(),
    emptyContainerMutation: { isPending: false, mutate: vi.fn() },
    setScanCode: vi.fn(),
    handleScan: vi.fn(),
    handleImportFile: vi.fn(),
    downloadTemplate: vi.fn(),
    toggleIgnoreProforma: vi.fn(),
    toggleGroup: vi.fn(),
    setViewMode: vi.fn(),
    setBaleToDelete: vi.fn(),
    setShowRemovalLog: vi.fn(),
  };
  return model as FactoryContainerLoadingScanModel;
}

function renderPanel(model = buildModel()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["/api/auth/me"], { role: "Admin", currentRole: "Admin" });
  return render(
    <QueryClientProvider client={client}>
      <ScannedBalesPanel model={model} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("loaded bale scan audit", () => {
  it("shows who scanned each bale and when from the existing order payload", () => {
    renderPanel();

    expect(screen.getByTestId("text-bale-scan-audit-10")).toHaveTextContent("Scanned by loader");
    expect(screen.getByTestId("text-bale-scan-audit-11")).toHaveTextContent("Scanned by supervisor");

    const localised = new Date("2026-08-28T10:00:00.000Z").toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    expect(screen.getByTestId("text-bale-scan-audit-10")).toHaveTextContent(localised);
  });

  it("leaves legacy bales without trustworthy audit metadata blank", () => {
    renderPanel(
      buildModel([
        { ...BALES[0], scannedBy: null, scannedAt: null },
        { ...BALES[1], scannedBy: "supervisor", scannedAt: null },
      ])
    );

    expect(screen.queryByTestId("text-bale-scan-audit-10")).not.toBeInTheDocument();
    expect(screen.getByTestId("text-bale-scan-audit-11")).toHaveTextContent("Scanned by supervisor");
    expect(screen.getByTestId("text-bale-scan-audit-11").textContent).not.toContain("•");
  });

  it("does not perform a separate scan-audit fetch", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderPanel();

    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("removed bales log column filters", () => {
  const REMOVALS = [
    {
      id: 201,
      orderId: 77,
      baleId: 10,
      referenceNumber: "REF-A",
      articleCode: "A1",
      productName: "Shirts",
      weightKg: "50.00",
      removedByUsername: "loader",
      removedAt: "2026-08-28T10:00:00.000Z",
    },
    {
      id: 202,
      orderId: 77,
      baleId: 11,
      referenceNumber: "REF-B",
      articleCode: "B2",
      productName: "Jeans",
      weightKg: "48.00",
      removedByUsername: "supervisor",
      removedAt: "2026-08-28T11:30:00.000Z",
    },
  ];

  it("filters the complete read-only log without offering operator names", async () => {
    const user = userEvent.setup();
    const model = { ...buildModel(), baleRemovals: REMOVALS, showRemovalLog: true } as FactoryContainerLoadingScanModel;
    renderPanel(model);

    expect(screen.getByTestId("badge-removal-count")).toHaveTextContent("2");
    expect(screen.queryByTestId("loading-removals-desktop-removedBy")).toBeNull();
    await user.click(screen.getByTestId("loading-removals-desktop-article"));
    const picker = await screen.findByRole("dialog", { name: "Article column filter" });
    await user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await user.click(await within(picker).findByRole("checkbox", { name: "B2" }));
    await user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByTestId("row-removal-201")).toBeNull();
    expect(screen.getByTestId("row-removal-202")).toHaveTextContent("REF-B");
    expect(screen.getByTestId("loading-removals-filtered")).toHaveTextContent("Showing 1 of 2");
    // The audit count keeps the full log scope.
    expect(screen.getByTestId("badge-removal-count")).toHaveTextContent("2");
  });
});
