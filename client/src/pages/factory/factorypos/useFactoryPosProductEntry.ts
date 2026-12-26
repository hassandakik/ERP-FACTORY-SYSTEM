// Extracted from ./useFactoryPosModel.ts to keep that module under the source-size cap.
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
  type RefObject,
} from "react";
import type { InventoryItem } from "./types";
import { useFactoryPosFormState } from "./useFactoryPosFormState";
import { isRefSacScan } from "@shared/factoryRefSacPos";
import { useRefSacPosScan } from "./useRefSacPosScan";
import { RefSacCheckoutGate } from "./refSacCheckoutGate";
import { buildAddOrIncrementProduct } from "./buildAddOrIncrementProduct";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

const normSearch = (s: string) => (s || "").toLowerCase().replace(/[\s.\-_]/g, "");

function matchesSearch(item: InventoryItem, query: string): boolean {
  if (!query) return true;
  const s = normSearch(query);
  return (
    normSearch(item.productName).includes(s) ||
    normSearch(item.articleCode).includes(s) ||
    (item.referenceNumbers || []).some((r) => normSearch(r).includes(s))
  );
}

/** Barcode scanners send the full code then Enter — prefer an exact code hit. */
function findExactCodeMatch(items: InventoryItem[], query: string): InventoryItem | undefined {
  const searchNorm = normSearch(query);
  return items.find(
    (item) =>
      normSearch(item.articleCode) === searchNorm ||
      (item.referenceNumbers || []).some((r) => normSearch(r) === searchNorm)
  );
}

export function useFactoryPosProductEntry() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const factoryPosFormState = useFactoryPosFormState();
  const {
    selectedCompany,
    toast,
    navigate,
    printRef,
    inputRefs,
    editSaleId,
    locationId,
    setLocationId,
    customerName,
    setCustomerName,
    paymentType,
    setPaymentType,
    selectedCustomerId,
    setSelectedCustomerId,
    notes,
    setNotes,
    txDate,
    setTxDate,
    currencyCode,
    setCurrencyCode,
    cashAccountId,
    setCashAccountId,
    rows,
    setRows,
    expenseRows,
    setExpenseRows,
    search,
    setSearch,
    highlightedIndex,
    setHighlightedIndex,
    searchRef,
    itemListRef,
    savedSale,
    setSavedSale,
    showPrintDialog,
    setShowPrintDialog,
    voidId,
    setVoidId,
    showHistory,
    setShowHistory,
    mobileRowEditOpen,
    setMobileRowEditOpen,
    mobileRowEditIdx,
    setMobileRowEditIdx,
    mobileBrowseOpen,
    setMobileBrowseOpen,
    mobileBrowseSearch,
    setMobileBrowseSearch,
    locations,
    allCustomers,
    inventory,
    invLoading,
    ledgerAccounts,
    accountOptionsLoading,
    accountOptionsError,
    cashAccounts,
    sales,
    salesComplete,
    salesLoading,
    printUserName,
    editSaleData,
  } = factoryPosFormState;

  const [refSacCheckoutGate] = useState(() => new RefSacCheckoutGate());
  const { scan: scanRefSac, pending: refSacScanning } = useRefSacPosScan({
    ...factoryPosFormState,
    checkoutGate: refSacCheckoutGate,
  });
  const filteredInventory = (inventory || []).filter((item) => matchesSearch(item, search));
  const mobileFilteredInventory = (inventory || []).filter((item) => matchesSearch(item, mobileBrowseSearch));

  // Scroll the highlighted item into view when navigating with arrow keys
  useEffect(() => {
    const list = itemListRef.current;
    if (!list) return;
    const child = list.children[highlightedIndex] as HTMLElement | undefined;
    if (child) child.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [highlightedIndex, itemListRef]);

  // ---- Row helpers ----
  const addOrIncrementProduct = buildAddOrIncrementProduct(setRows, toast);

  /** Adds the item and returns focus to the search box for rapid scanning. */
  const addProductFromSearch = createAddProductFromSearch({
    addOrIncrementProduct,
    setSearch,
    setHighlightedIndex,
    searchRef,
  });

  const scanProductFromCamera = (barcode: string, mobile = false) => {
    if (isRefSacScan(barcode)) {
      void scanRefSac(barcode, mobile);
      return;
    }
    const item = findExactCodeMatch(inventory || [], barcode.trim());
    if (!item) {
      toast({ title: t("factory-sales.barcodeNotFound"), description: barcode, variant: "destructive" });
      return;
    }
    if (mobile) addProductFromMobile(item);
    else addProductFromSearch(item);
  };

  // Keyboard handler for the search input
  const handleSearchKeyDown = createHandleSearchKeyDown({
    setHighlightedIndex,
    filteredInventory,
    search,
    scanRefSac,
    highlightedIndex,
    addProductFromSearch,
    setSearch,
  });

  const handleMobileSearchKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && isRefSacScan(mobileBrowseSearch)) {
      e.preventDefault();
      void scanRefSac(mobileBrowseSearch, true);
      return;
    }
    if (e.key === "Enter" && mobileFilteredInventory.length > 0) {
      e.preventDefault();
      const exactMatch = findExactCodeMatch(mobileFilteredInventory, mobileBrowseSearch);
      addProductFromMobile(exactMatch ?? mobileFilteredInventory[0]);
    }
  };

  /** Same stock check as the desktop search, then opens the line for its quantity and price. */
  const addProductFromMobile = (item: InventoryItem) => {
    const existingIdx = rows.findIndex((r) => !r.refSacReference && r.productId === item.productId);
    const newIdx = rows.length > 0 && !rows[rows.length - 1].productId ? rows.length - 1 : rows.length;
    addOrIncrementProduct(item);
    setMobileBrowseOpen(false);
    setMobileBrowseSearch("");
    setMobileRowEditIdx(existingIdx !== -1 ? existingIdx : newIdx);
    setMobileRowEditOpen(true);
  };
  const accountStatus = { accountOptionsError, accountOptionsLoading, cashAccounts, ledgerAccounts };
  return {
    refSacCheckoutGate,
    refSacScanning,
    ...accountStatus,
    addProductFromMobile,
    addProductFromSearch,
    allCustomers,
    cashAccountId,
    currencyCode,
    customerName,
    editSaleData,
    editSaleId,
    expenseRows,
    filteredInventory,
    handleMobileSearchKeyDown,
    handleSearchKeyDown,
    highlightedIndex,
    inputRefs,
    invLoading,
    itemListRef,
    locationId,
    locations,
    mobileBrowseOpen,
    mobileBrowseSearch,
    mobileFilteredInventory,
    mobileRowEditIdx,
    mobileRowEditOpen,
    navigate,
    notes,
    paymentType,
    printRef,
    printUserName,
    rows,
    sales,
    salesComplete,
    salesLoading,
    savedSale,
    scanProductFromCamera,
    search,
    searchRef,
    selectedCompany,
    selectedCustomerId,
    setCashAccountId,
    setCurrencyCode,
    setCustomerName,
    setExpenseRows,
    setHighlightedIndex,
    setLocationId,
    setMobileBrowseOpen,
    setMobileBrowseSearch,
    setMobileRowEditIdx,
    setMobileRowEditOpen,
    setNotes,
    setPaymentType,
    setRows,
    setSavedSale,
    setSearch,
    setSelectedCustomerId,
    setShowHistory,
    setShowPrintDialog,
    setTxDate,
    setVoidId,
    showHistory,
    showPrintDialog,
    toast,
    txDate,
    voidId,
  };
}

function createAddProductFromSearch({
  addOrIncrementProduct,
  setSearch,
  setHighlightedIndex,
  searchRef,
}: {
  addOrIncrementProduct: (item: InventoryItem) => void;
  setSearch: Dispatch<SetStateAction<string>>;
  setHighlightedIndex: Dispatch<SetStateAction<number>>;
  searchRef: RefObject<HTMLInputElement | null>;
}) {
  return (item: InventoryItem) => {
    addOrIncrementProduct(item);
    setSearch("");
    setHighlightedIndex(0);
    searchRef.current?.focus();
  };
}

function createHandleSearchKeyDown({
  setHighlightedIndex,
  filteredInventory,
  search,
  scanRefSac,
  highlightedIndex,
  addProductFromSearch,
  setSearch,
}: {
  setHighlightedIndex: Dispatch<SetStateAction<number>>;
  filteredInventory: InventoryItem[];
  search: string;
  scanRefSac: ReturnType<typeof useRefSacPosScan>["scan"];
  highlightedIndex: number;
  addProductFromSearch: (item: InventoryItem) => void;
  setSearch: Dispatch<SetStateAction<string>>;
}) {
  return (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.min(prev + 1, filteredInventory.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (isRefSacScan(search)) {
        void scanRefSac(search);
        return;
      }
      // Prefer an exact articleCode or reference-number match (barcode scanner sends full code + Enter)
      const exactMatch = findExactCodeMatch(filteredInventory, search);
      const item = exactMatch ?? filteredInventory[highlightedIndex] ?? filteredInventory[0];
      if (item) addProductFromSearch(item);
    } else if (e.key === "Escape") {
      setSearch("");
      setHighlightedIndex(0);
    }
  };
}
