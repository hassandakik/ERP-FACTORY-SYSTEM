// Typed boundaries between the ERP POS sale features (client/src/pages/pos/POS.tsx).
// Each feature hook owns its own state and hands other features only these
// narrow shapes, never the whole page state.
import type { Dispatch, SetStateAction } from "react";
import type { AuthMe } from "@shared/apiTypes";
import type { Currency } from "@/contexts/CurrencyContext";
import type {
  BankAccountRow,
  InventoryItem,
  LedgerPickerAccount,
  Location,
  PosDraftSummary,
  SaleRow,
} from "../pos-components/posTypes";
import type { PosItemSelectionOverrides } from "../hooks/usePosRowCalculations";
import type { PosItemRateInfo } from "../pos-components/PosMobileItemSheet";

export type PosPaymentAccountType = "bank" | "cash" | "credit";
export type PosInvoiceWaStatus = "idle" | "sending" | "sent" | "failed";
export type PosStockWaStatus = PosInvoiceWaStatus | "not_configured";

/** Which shop the sale is rung up in, and how the user may change it. */
export interface PosLocationChoice {
  /** The shop the sale is for: the cashier's chosen shop, else the app-wide location. */
  active: Location | null;
  /** Every location (admin users choose from these). */
  all: Location[];
  /** The cashier's assigned shops. */
  assigned: Location[];
  /** The cashier's chosen shop. */
  posSelected: Location | null;
  selectForPos: (location: Location) => void;
  selectForAdmin: (location: Location) => void;
}

/** Sale date, settlement account and credit customer, with the accounts to choose from. */
export interface PosSettlementController {
  saleDate: string;
  setSaleDate: (date: string) => void;
  paymentAccountType: PosPaymentAccountType;
  setPaymentAccountType: Dispatch<SetStateAction<PosPaymentAccountType>>;
  paymentAccountId: string | null;
  setPaymentAccountId: Dispatch<SetStateAction<string | null>>;
  isCreditSale: boolean;
  setIsCreditSale: Dispatch<SetStateAction<boolean>>;
  selectedCustomerId: string;
  setSelectedCustomerId: Dispatch<SetStateAction<string>>;
  bankAccounts: BankAccountRow[];
  cashLedgerAccounts: LedgerPickerAccount[];
  customerAccounts: LedgerPickerAccount[];
}

/** The currency the grid shows and the rate that converts it to USD. */
export interface PosSaleCurrency {
  activeCurrency: Currency;
  exchangeRate: number | null;
  /** An edited ZMW/CFA sale viewed in its own currency (follows the header switch). */
  editingLocalSale: boolean;
  /** A USD-origin edit has a convertible view but keeps its USD posting. */
  editingUsdSale?: boolean;
}

/** The sale lines and the cashier's note. */
export interface PosCart {
  rows: SaleRow[];
  setRows: Dispatch<SetStateAction<SaleRow[]>>;
  notes: string;
  setNotes: Dispatch<SetStateAction<string>>;
  hasValidItems: boolean;
  /** Back to one empty line and no note. */
  reset: () => void;
}

/** Item search and line edits shared by the desktop grid and the phone layout. */
export interface PosLineEditing {
  inventory: InventoryItem[];
  selectItem: (
    item: InventoryItem,
    targetRowOverride?: number,
    overrides?: PosItemSelectionOverrides
  ) => boolean | void;
  ensureItemSellable: (item: InventoryItem) => boolean;
  resolveItemRate: (item: InventoryItem) => PosItemRateInfo;
  updateRow: (index: number, field: keyof SaleRow, value: string | number) => void;
  searchTerm: string;
  setSearchTerm: Dispatch<SetStateAction<string>>;
}

/** The Save / Update / Checkout button. */
export interface PosSaveAction {
  onSave: () => void;
  pending: boolean;
  /** Disabled for reasons other than an empty cart (view-only, readiness, edit not loaded). */
  blocked: boolean;
  hasValidItems: boolean;
}

/** What the header shows about drafts. */
export interface PosDraftsHeader {
  drafts: PosDraftSummary[];
  lastAutosaved: Date | null;
  onOpenDialog: () => void;
  /** Absent for view-only accounts. */
  onUpdateDraft?: () => void;
}

export interface PosSaleUser {
  posUser?: AuthMe | null;
  editVoucherId?: string;
  isSpCompany: boolean;
}
