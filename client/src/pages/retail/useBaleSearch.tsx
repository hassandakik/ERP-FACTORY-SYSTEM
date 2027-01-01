import { erpEndpoints } from "@/lib/api/erpEndpoints";
// Extracted from ./FactorySackIntakeLookup.tsx
import { defined } from "@shared/defined";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { canUseSackFactory } from "./useSackOperatorAccess";
import { useSackReviewGuard } from "./useSackReviewGuard";
import { useCompany } from "@/contexts/CompanyContext";
import { getJson, type Location } from "./retailInventoryTypes";
import type { SupplierOption } from "./retailSupplierImportTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

export type Candidate = {
  factoryCompanyId: number;
  baleId: number;
  baleReference: string;
  productName: string;
  orderChargeCost?: string;
  orderChargeFingerprint?: string | null;
  goodsCost: string;
  billableChargeCost: string;
  discountCost: string;
  payableCost: string;
  orderId: number;
  dispatchId: number;
  financialId: number;
  revision: number;
  sourceFingerprint: string;
  customerId: number;
  customerName: string;
};

export type LookupProps = {
  companyId: number;
  suppliers: SupplierOption[];
  locations: Location[];
  disabled: boolean;
  onReserved: (reservationId: number) => void;
};

async function reserveFactoryBale(chosen: Candidate, supplier: string, location: string) {
  return (
    await apiRequest("POST", erpEndpoints.linkFactoryBale, {
      factoryCompanyId: chosen.factoryCompanyId,
      customerId: chosen.customerId,
      supplierId: Number(supplier),
      receivingLocationId: Number(location),
      orderId: chosen.orderId,
      dispatchId: chosen.dispatchId,
      baleId: chosen.baleId,
      expectedRevision: chosen.revision,
      expectedSourceFingerprint: chosen.sourceFingerprint,
      expectedPayableCost: chosen.payableCost,
      ...(chosen.orderChargeFingerprint ? { expectedOrderChargeFingerprint: chosen.orderChargeFingerprint } : {}),
      confirmCounterparty: true,
    })
  ).json();
}

export function useBaleSearch({ companyId, disabled, onReserved }: Omit<LookupProps, "suppliers" | "locations">) {
  const { t } = useModuleTranslation(retailCatalog);
  const { companies, selectedCompany } = useCompany();
  const [factory, setFactory] = useState("");
  const [reference, setReference] = useState("");
  const [search, setSearch] = useState<{ factoryCompanyId: number; reference: string } | null>(null);
  const [chosen, setChosen] = useState<Candidate | null>(null);
  const [supplier, setSupplier] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState("");
  const active = selectedCompany?.id === companyId;
  const factoryAllowed = canUseSackFactory(companies.find((c) => String(c.id) === factory));
  const reviewed = useSackReviewGuard(
    companyId,
    active && factoryAllowed && !disabled,
    [factory, chosen?.baleId, chosen?.sourceFingerprint, supplier, location].join(":")
  );
  const candidates = useQuery<Candidate[]>({
    queryKey: ["retail-sack-factory-candidates", companyId, search],
    queryFn: () => {
      const lookup = defined(search, "factory sack search");
      return getJson(
        erpEndpoints.sackCandidates +
          new URLSearchParams({ factoryCompanyId: String(lookup.factoryCompanyId), reference: lookup.reference })
      );
    },
    enabled: active && factoryAllowed && search !== null,
  });
  const link = useSaveAction<{ destinationReservationId: number }>({
    mutationFn: async () => {
      if (!active || !factoryAllowed || !chosen || !supplier || !location)
        throw new Error(t("retail.chooseAFactoryBale"));
      return reserveFactoryBale(chosen, supplier, location);
    },
    invalidate: [["retail-sack-reservations", companyId]],
    onSaved: (result) => {
      setError("");
      setSearch(null);
      setChosen(null);
      setReference("");
      onReserved(result.destinationReservationId);
    },
    errorTitle: shownOnScreen,
    onFailed: (e) => setError(e.message ?? ""),
  });
  const locked = disabled || link.isPending || !active;

  return {
    companies,
    factory,
    reference,
    search,
    chosen,
    supplier,
    location,
    error,
    factoryAllowed,
    reviewed,
    link,
    locked,
    candidates,
    setFactory,
    setReference,
    setSearch,
    setChosen,
    setSupplier,
    setLocation,
    setError,
  };
}
