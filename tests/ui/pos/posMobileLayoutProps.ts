/**
 * Builds the grouped props of the phone sale screen (PosMobileLayout) from the
 * few values a test cares about. Everything else gets an inert default: one
 * "Main" shop, a cash sale, an empty cart and no-op callbacks.
 */
import { createRef } from "react";
import { vi } from "vitest";
import type { PosMobileLayoutProps } from "@/pages/pos/pos-components/PosMobileLayout";
import type { InventoryItem, Location, SaleRow } from "@/pages/pos/pos-components/posTypes";
import type { PosLineEditing } from "@/pages/pos/sale/posSaleContracts";

export interface PosMobileLayoutFixture {
  inventory?: InventoryItem[];
  rows?: SaleRow[];
  setRows?: PosMobileLayoutProps["cart"]["setRows"];
  searchTerm?: string;
  setSearchTerm?: (value: string) => void;
  selectItem?: PosLineEditing["selectItem"];
  ensureItemSellable?: PosLineEditing["ensureItemSellable"];
  resolveItemRate?: PosLineEditing["resolveItemRate"];
  updateRow?: PosLineEditing["updateRow"];
  onSave?: () => void;
  hasValidItems?: boolean;
  cashLedgerAccounts?: PosMobileLayoutProps["settlement"]["cashLedgerAccounts"];
  paymentAccountId?: string | null;
  formatDisplayAmount?: (value: number) => string;
}

export function posMobileLayoutProps(fixture: PosMobileLayoutFixture = {}): PosMobileLayoutProps {
  // The phone layout reads only the shop's id and name.
  const shop = { id: 1, name: "Main" } as Location;
  return {
    sale: { posUser: null, isSpCompany: false },
    location: {
      active: shop,
      all: [shop],
      assigned: [],
      posSelected: null,
      selectForPos: vi.fn(),
      selectForAdmin: vi.fn(),
    },
    settlement: {
      saleDate: "2026-09-23",
      setSaleDate: vi.fn(),
      paymentAccountType: "cash",
      setPaymentAccountType: vi.fn(),
      paymentAccountId: fixture.paymentAccountId ?? null,
      setPaymentAccountId: vi.fn(),
      isCreditSale: false,
      setIsCreditSale: vi.fn(),
      selectedCustomerId: "",
      setSelectedCustomerId: vi.fn(),
      bankAccounts: [],
      cashLedgerAccounts: fixture.cashLedgerAccounts ?? [],
      customerAccounts: [],
    },
    lines: {
      inventory: fixture.inventory ?? [],
      selectItem: fixture.selectItem ?? vi.fn(),
      ensureItemSellable: fixture.ensureItemSellable ?? (() => true),
      resolveItemRate:
        fixture.resolveItemRate ??
        ((picked) => ({ displayRate: picked.price, normalDisplayRate: picked.price, lastSoldDisplayRate: null })),
      updateRow: fixture.updateRow ?? vi.fn(),
      searchTerm: fixture.searchTerm ?? "",
      setSearchTerm: fixture.setSearchTerm ?? vi.fn(),
    },
    cart: { rows: fixture.rows ?? [], setRows: fixture.setRows ?? vi.fn(), notes: "", setNotes: vi.fn() },
    mobileSearchInputRef: createRef<HTMLInputElement>(),
    save: {
      onSave: fixture.onSave ?? vi.fn(),
      pending: false,
      blocked: false,
      hasValidItems: fixture.hasValidItems ?? false,
    },
    formatDisplayAmount: fixture.formatDisplayAmount ?? ((value: number) => value.toFixed(2)),
  } as PosMobileLayoutProps;
}
