// Extracted from ./StockEntryTab.tsx to keep that module under the source-size cap.
import { apiRequest } from "@/lib/queryClient";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { type ApplicationTranslationKey, translateApplicationText } from "@/i18n/applicationTranslations";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import { useOfflineReviewDraft } from "@/components/useOfflineReviewDraft";
import { parseFactoryStockEntryReviewDraft } from "./factoryStockEntryReviewDraft";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import type { FactoryBaleProduct, FactoryCategory, Location } from "@shared/schema";
import type { WorkerCategoryRow, WorkerOption } from "./types";
import { eligibleProductionPositions, type StockEntryProductionPosition } from "./StockEntryProductionPositions";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
export interface CartItem {
  productId: number;
  product: FactoryBaleProduct;
  qty: number;
  weightPerBaleKg: number;
  finalizedBy: number | null;
  overrideLogoId: number | null;
  pending?: boolean;
}

export const MAX_ITEMS_PER_ENTRY = 2;

export function capCartToItemLimit(items: CartItem[]): CartItem[] {
  return items.filter((item) => item.qty > 0).slice(0, MAX_ITEMS_PER_ENTRY);
}

export interface StockEntryTabProps {
  showHistory?: boolean;
  onOpenHistory?: () => void;
}

async function fetchProductionPositions(entryDate: string): Promise<StockEntryProductionPosition[]> {
  const response = await fetch(`/api/factory/production-positions?asOf=${encodeURIComponent(entryDate)}`, {
    credentials: "include",
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(payload?.message || factoryProductionText("factory-production.failedToLoadProduction"));
  return payload as StockEntryProductionPosition[];
}

/** Active workers of the chosen category; everyone active when it is "all" or no longer exists. */
function workersInCategory(workers: WorkerOption[], categories: WorkerCategoryRow[], chosen: string) {
  const active = workers.filter((w) => w.active !== false);
  const category = categories.find((c) => String(c.id) === chosen);
  if (!category) return active;
  const ids = Array.isArray(category.workerIds) ? category.workerIds : [];
  return active.filter((w) => ids.includes(w.id));
}

export function useStockEntryTabFormState() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [scanInput, setScanInput] = useState("");
  const [scanError, setScanError] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [entryDate, setEntryDate] = useState<string>(toIsoLocalDate(new Date()));
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("none");
  const [selectedLogoId, setSelectedLogoId] = useState<number | null>(null);
  const [productionPositionByProduct, setProductionPositionByProduct] = useState<Record<number, number | null>>({});
  const scanRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { language } = useApplicationLanguage();
  const tr = (key: ApplicationTranslationKey) => translateApplicationText(key, language);
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const { selectedCompany } = useCompany();
  // Loading the designs also tells the label printer which banner images were uploaded.
  useLabelDesignColors(true);

  const { data: baleProducts } = useQuery<FactoryBaleProduct[]>({
    queryKey: ["/api/factory/bale-products?profile=picker"],
  });
  useQuery({ queryKey: [API.auth.me.path] });
  const { data: locations } = useQuery<Location[]>({ queryKey: [API.locations.list.path] });
  const { data: categories } = useQuery<FactoryCategory[]>({ queryKey: [API.factory.categories.path] });

  const { data: workers = [] } = useQuery<WorkerOption[]>({
    queryKey: ["/api/factory/workers?profile=picker"],
    enabled: cart.length > 0,
  });
  const { data: workerCategoryGroups = [] } = useQuery<WorkerCategoryRow[]>({
    queryKey: ["/api/factory/worker-categories"],
    queryFn: () => apiRequest("GET", "/api/factory/worker-categories").then((r) => r.json()),
    enabled: cart.length > 0,
  });
  const { data: productionPositions = [], isLoading: productionPositionsLoading } = useQuery<
    StockEntryProductionPosition[]
  >({
    queryKey: ["/api/factory/production-positions", entryDate],
    queryFn: () => fetchProductionPositions(entryDate),
    enabled: cart.length > 0,
    staleTime: 30000,
  });
  const { data: allCustomers = [] } = useQuery({
    queryKey: [API.factory.customers.path],
    queryFn: () => apiRequest("GET", API.factory.customers.path).then((r) => r.json()),
  });

  const [workerCategoryFilter, setWorkerCategoryFilter] = useState("all");
  const [workerCategoryFilterManual, setWorkerCategoryFilterManual] = useState(false);

  useEffect(() => {
    if (workerCategoryGroups.length > 0 && !workerCategoryFilterManual) {
      const pressing = workerCategoryGroups.find((c) => c.name?.toLowerCase().includes("pressing"));
      if (pressing) {
        setWorkerCategoryFilter(String(pressing.id));
      }
    }
  }, [workerCategoryGroups, workerCategoryFilterManual]);

  const filteredWorkers = workersInCategory(workers, workerCategoryGroups, workerCategoryFilter);

  // Keep attribution valid when the entry date, membership configuration, cart,
  // or selected worker changes. While a new date is loading we preserve the
  // current choice; once its memberships arrive, invalid choices are cleared and
  // a single eligible position is selected automatically.
  useEffect(() => {
    if (productionPositionsLoading) return;
    setProductionPositionByProduct((current) => {
      const next = { ...current };
      let changed = false;
      const productIds = new Set(cart.map((item) => item.productId));

      for (const key of Object.keys(next)) {
        const productId = Number(key);
        if (!productIds.has(productId)) {
          delete next[productId];
          changed = true;
        }
      }

      for (const item of cart) {
        const eligible = eligibleProductionPositions(productionPositions, item.finalizedBy);
        const existing = next[item.productId] ?? null;
        const existingIsValid = existing != null && eligible.some((position) => position.id === existing);
        const desired = !item.finalizedBy ? null : chooseProductionPosition(existingIsValid, existing, eligible);
        if (existing !== desired) {
          next[item.productId] = desired;
          changed = true;
        }
      }

      return changed ? next : current;
    });
  }, [cart, productionPositions, productionPositionsLoading]);

  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateName, setQuickCreateName] = useState("");
  const [quickCreateCategoryId, setQuickCreateCategoryId] = useState("");
  const [quickCreateWeight, setQuickCreateWeight] = useState("");
  const [quickCreateGrade, setQuickCreateGrade] = useState("");
  const [adminAuthOpen, setAdminAuthOpen] = useState(false);
  const [pendingAdminAuth, setPendingAdminAuth] = useState<{ username: string; password: string } | null>(null);
  const [pendingCreateName, setPendingCreateName] = useState("");

  // Replace the old company-only plaintext cart store with an explicit,
  // authenticated, encrypted review draft. Never silently resume a posting.
  const reviewDraft = useOfflineReviewDraft({
    kind: "factory-stock-entry",
    target: "cart",
    enabled: !!selectedCompany?.id,
    canSave: cart.length > 0,
    toast,
    snapshot: () => ({
      cart: snapshotStockEntryCart(cart, productionPositionByProduct),
      selectedLocationId,
      entryDate,
      selectedCustomerId,
      selectedLogoId,
    }),
    parse: parseFactoryStockEntryReviewDraft,
    restore: (draft) => {
      const restored = draft.cart.map(({ productName, productionPositionId: _position, ...item }) => {
        const product = baleProducts?.find((candidate) => candidate.id === item.productId);
        if (!product || product.name !== productName) throw new Error(t("factory-production.aSavedProductIs"));
        return { ...item, product };
      });
      if (
        draft.selectedLocationId &&
        !locations?.some((location) => String(location.id) === draft.selectedLocationId)
      ) {
        throw new Error(t("factory-production.theSavedLocationIs"));
      }
      setCart(restored);
      setProductionPositionByProduct(
        Object.fromEntries(draft.cart.map((item) => [item.productId, item.productionPositionId]))
      );
      setEntryDate(draft.entryDate);
      setSelectedLocationId(draft.selectedLocationId);
      setSelectedCustomerId(draft.selectedCustomerId);
      setSelectedLogoId(draft.selectedLogoId);
      setConfirmDialogOpen(false);
    },
  });

  const activeCategories = (categories || []).filter((c) => c.isActive);
  return {
    activeCategories,
    adminAuthOpen,
    allCustomers,
    baleProducts,
    cart,
    confirmDialogOpen,
    entryDate,
    filteredWorkers,
    locations,
    modeApiRequest,
    pendingAdminAuth,
    pendingCreateName,
    productionPositionByProduct,
    productionPositions,
    productionPositionsLoading,
    reviewDraft,
    quickCreateCategoryId,
    quickCreateGrade,
    quickCreateName,
    quickCreateOpen,
    quickCreateWeight,
    scanError,
    scanInput,
    scanRef,
    selectedCustomerId,
    selectedLocationId,
    selectedLogoId,
    setAdminAuthOpen,
    setCart,
    setConfirmDialogOpen,
    setEntryDate,
    setPendingAdminAuth,
    setPendingCreateName,
    setProductionPositionByProduct,
    setQuickCreateCategoryId,
    setQuickCreateGrade,
    setQuickCreateName,
    setQuickCreateOpen,
    setQuickCreateWeight,
    setScanError,
    setScanInput,
    setSelectedCustomerId,
    setSelectedLocationId,
    setSelectedLogoId,
    setShowDropdown,
    setWorkerCategoryFilter,
    setWorkerCategoryFilterManual,
    showDropdown,
    toast,
    tr,
    workerCategoryFilter,
    workerCategoryGroups,
    workers,
  };
}

function chooseProductionPosition(
  existingIsValid: boolean,
  existing: number | null,
  eligible: StockEntryProductionPosition[]
) {
  return existingIsValid ? existing : eligible.length === 1 ? eligible[0].id : null;
}

function snapshotStockEntryCart(cart: CartItem[], positions: Record<number, number | null>) {
  return cart.map(({ productId, product, qty, weightPerBaleKg, finalizedBy, overrideLogoId, pending }) => ({
    productId,
    productName: product.name,
    qty,
    weightPerBaleKg,
    finalizedBy,
    overrideLogoId,
    ...(pending ? { pending: true } : {}),
    productionPositionId: positions[productId] ?? null,
  }));
}
