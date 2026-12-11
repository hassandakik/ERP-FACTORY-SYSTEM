/**
 * The pending-invoice verification page offers lost-bale recovery only for a
 * submitted loading with no bale records. An empty loading that is still in
 * Loading or Draft (a new continuation that has not scanned yet) is normal and
 * shows no warning. The page state hook and the surrounding panels are stubbed;
 * the banner decision is the page's own.
 */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const none = () => null;

vi.mock("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerifyPageHeaderSection", () => ({
  FactoryPendingInvoiceVerifyPageHeaderSection: () => null,
  useFactoryPendingInvoiceVerifyState: () => state.current,
}));
vi.mock("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerifyCardSection", () => ({
  FactoryPendingInvoiceVerifyCardSection: () => null,
  FactoryPendingInvoiceContainerForm: () => null,
  FactoryPendingInvoiceVerifySection: () => null,
}));
vi.mock("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceOrderLinesFallback", () => ({
  FactoryPendingInvoiceOrderLinesFallback: none,
}));
vi.mock("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerifyActions", () => ({ FactoryPendingInvoiceVerifyActions: none }));
vi.mock("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceProformaDialog", () => ({ FactoryPendingInvoiceProformaDialog: none }));
vi.mock("@/pages/factory/factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDetailCard", () => ({
  FactoryPendingInvoiceVerifyDetailCard: none,
}));
for (const n of [1, 2, 3, 4, 5, 6, 7]) {
  vi.doMock(`@/pages/factory/factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog${n}`, () => ({
    [`FactoryPendingInvoiceVerifyDialog${n}`]: none,
  }));
}

function page(status: string, extra: Record<string, unknown> = {}) {
  state.current = {
    isLoading: false,
    verificationLoading: false,
    verification: { order: { status }, totalLoadedBales: 0, dataSource: "bales" },
    isAdminOrOwner: true,
    canChange: true,
    currentUser: { role: "Admin" },
    setShowRecoverDialog: vi.fn(),
    setShowFixBalesDialog: vi.fn(),
    proformas: [],
    charges: [],
    ...extra,
  };
}

async function render_() {
  const { default: FactoryPendingInvoiceVerify } = await import("@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerify");
  render(<FactoryPendingInvoiceVerify />);
}

afterEach(cleanup);

describe("pending invoice verification: zero-bales recovery banner", () => {
  it("warns about a submitted loading that has no bale records", async () => {
    for (const status of ["PENDING_VERIFICATION", "VERIFIED"]) {
      page(status);
      await render_();
      expect(screen.getByTestId("panel-zero-bales-warning"), status).toBeInTheDocument();
      cleanup();
    }
  });

  it("stays quiet for an empty loading still in Loading or Draft", async () => {
    for (const status of ["LOADING", "DRAFT"]) {
      page(status);
      await render_();
      expect(screen.queryByTestId("panel-zero-bales-warning"), status).not.toBeInTheDocument();
      cleanup();
    }
  });

  it("stays quiet when bales were loaded or for users who cannot recover them", async () => {
    page("PENDING_VERIFICATION", {
      verification: { order: { status: "PENDING_VERIFICATION" }, totalLoadedBales: 3, dataSource: "bales" },
    });
    await render_();
    expect(screen.queryByTestId("panel-zero-bales-warning")).not.toBeInTheDocument();
    cleanup();

    page("PENDING_VERIFICATION", { isAdminOrOwner: false });
    await render_();
    expect(screen.queryByTestId("panel-zero-bales-warning")).not.toBeInTheDocument();
  });
});
