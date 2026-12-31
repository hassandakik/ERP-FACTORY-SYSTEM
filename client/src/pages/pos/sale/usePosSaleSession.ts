// Who is selling, where, and under which company rules: the read-only context
// every POS sale feature builds on.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { AuthMe } from "@shared/apiTypes";
import { useLocation as useLocationContext } from "@/contexts/LocationContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import type { CompanySettingsRow, Location, PosEditVoucher, PosToast, PosViewEntry } from "../pos-components/posTypes";
import type { PosLocationChoice } from "./posSaleContracts";
import { hasCompanyRule } from "@shared/companyRules";
import { useGoldenCoastPosReadiness, type GoldenCoastPosGate } from "./useGoldenCoastPosReadiness";

export interface PosSaleSession {
  posUser?: AuthMe | null;
  editVoucherId?: string;
  /** The signed-in user refreshed for the active company (wins over the route prop). */
  authUser?: AuthMe;
  companyId?: number;
  companyName?: string | null;
  /** Supplier Partner companies sell from SP stock through the SP endpoints. */
  isSpCompany: boolean;
  locations: PosLocationChoice;
  locationsLoading: boolean;
  /** The receipt being edited, once loaded. */
  editVoucher?: PosEditVoucher;
  editVoucherViewEntries: PosViewEntry[];
  /** View-only POS accounts never write (sales, drafts, autosave). */
  writesDisabled: boolean;
  canSellNegativeStock: boolean;
  goldenCoast: GoldenCoastPosGate;
  companySettings?: CompanySettingsRow;
  toast: PosToast;
  navigate: (path: string) => void;
}

export function usePosSaleSession(props: { posUser?: AuthMe; editVoucherId?: string }): PosSaleSession {
  const { posUser, editVoucherId } = props;
  const { selectedLocation, setSelectedLocation } = useLocationContext();
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [posSelectedLocation, setPosSelectedLocation] = useState<Location | null>(null);
  const isSpCompany = selectedCompany?.companyType === "supplier_partner";
  const goldenCoast = useGoldenCoastPosReadiness(
    selectedCompany?.id,
    isSpCompany && hasCompanyRule(selectedCompany, "golden_coast")
  );

  const { data: posAssignedLocations = [], isLoading: locationsLoading } = useQuery<Location[]>({
    queryKey: posUser ? [API.locations.mine.path] : [],
    enabled: !!posUser,
  });
  const { data: allLocations = [] } = useQuery<Location[]>({
    queryKey: [API.locations.list.path],
    enabled: !posUser,
  });
  const { data: companySettings } = useQuery<CompanySettingsRow>({
    queryKey: [API.companySettings.current.path],
    enabled: !!posUser,
  });
  const { data: authUser } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const { editVoucher, editVoucherViewEntries } = usePosEditVoucherQueries(editVoucherId);

  // On edit, wait for the receipt's assigned location instead of defaulting
  // to the cashier's first shop (which could be a different shop).
  useEffect(() => {
    if (editVoucherId) return;
    if (posUser && posAssignedLocations.length > 0 && !posSelectedLocation) {
      setPosSelectedLocation(posAssignedLocations[0]);
    }
  }, [editVoucherId, posUser, posAssignedLocations, posSelectedLocation, setPosSelectedLocation]);

  return {
    posUser,
    editVoucherId,
    authUser,
    companyId: selectedCompany?.id,
    companyName: selectedCompany?.name,
    isSpCompany,
    locations: {
      active: posUser ? posSelectedLocation : (selectedLocation as Location | null),
      all: allLocations,
      assigned: posAssignedLocations,
      posSelected: posSelectedLocation,
      selectForPos: setPosSelectedLocation,
      selectForAdmin: setSelectedLocation,
    },
    locationsLoading,
    editVoucher,
    editVoucherViewEntries,
    // POS view-only is a real write boundary, not just a server-side fallback.
    // Keep every client mutation path quiet so expected denials do not become
    // repeated production ERROR logs.
    writesDisabled: posUser?.posViewOnly === true || authUser?.posViewOnly === true,
    canSellNegativeStock: authUser?.canSellNegativeStock ?? posUser?.canSellNegativeStock ?? false,
    goldenCoast,
    companySettings,
    toast,
    navigate,
  };
}

function usePosEditVoucherQueries(editVoucherId: string | undefined) {
  const { data: editVoucher } = useQuery<PosEditVoucher>({
    queryKey: editVoucherId ? [`${API.vouchers.root.path}/${editVoucherId}`] : [],
    enabled: !!editVoucherId,
  });
  // Fallback: if the voucher loaded but has no salesItems (e.g. items were stored separately),
  // fetch from view-entries which always includes stock items for Sales type.
  const editVoucherHasSalesItems =
    editVoucher && Array.isArray(editVoucher.salesItems) && editVoucher.salesItems.length > 0;
  const { data: editVoucherViewEntries = [] } = useQuery<PosViewEntry[]>({
    queryKey:
      editVoucherId && editVoucher && !editVoucherHasSalesItems
        ? [`${API.vouchers.root.path}/${editVoucherId}/view-entries`]
        : [],
    enabled: !!editVoucherId && !!editVoucher && !editVoucherHasSalesItems,
    staleTime: 60_000,
  });
  return { editVoucher, editVoucherViewEntries };
}
