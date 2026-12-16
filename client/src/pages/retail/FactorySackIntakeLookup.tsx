import { defined } from "@shared/defined";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { canUseSackFactory } from "./useSackOperatorAccess";
import { useSackReviewGuard } from "./useSackReviewGuard";
import { useCompany } from "@/contexts/CompanyContext";
import { confirmAction } from "@/components/ConfirmHost";
import { getJson, type Location } from "./retailInventoryTypes";
import type { SupplierOption } from "./retailSupplierImportTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";

type Candidate = {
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
const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

type LookupProps = {
  companyId: number;
  suppliers: SupplierOption[];
  locations: Location[];
  disabled: boolean;
  onReserved: (reservationId: number) => void;
};
export function FactorySackIntakeLookup({ suppliers, locations, ...scope }: LookupProps) {
  const { t } = useModuleTranslation(retailCatalog);

  const view = useBaleSearch(scope);
  const { factoryAllowed, chosen, error } = view;
  return (
    <div className="space-y-3 rounded-md border p-3">
      <h4 className="text-sm font-semibold">{t("retail.factorySackIntakeLookup.findDispatchedFactoryBale")}</h4>
      <BaleSearch view={view} />
      <Candidates view={view} />
      {factoryAllowed && chosen && (
        <ReservationForm view={view} chosen={chosen} suppliers={suppliers} locations={locations} />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

async function reserveFactoryBale(chosen: Candidate, supplier: string, location: string) {
  return (
    await apiRequest("POST", "/api/retail/sack-intake/factory-link", {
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

function useBaleSearch({ companyId, disabled, onReserved }: Omit<LookupProps, "suppliers" | "locations">) {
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
        "/api/retail/sack-intake/factory-candidates?" +
          new URLSearchParams({ factoryCompanyId: String(lookup.factoryCompanyId), reference: lookup.reference })
      );
    },
    enabled: active && factoryAllowed && search !== null,
  });
  const link = useMutation<{ destinationReservationId: number }>({
    mutationFn: async () => {
      if (!active || !factoryAllowed || !chosen || !supplier || !location)
        throw new Error("Choose a Factory bale, supplier and receiving location");
      return reserveFactoryBale(chosen, supplier, location);
    },
    onSuccess: (result) => {
      setError("");
      setSearch(null);
      setChosen(null);
      setReference("");
      void queryClient.invalidateQueries({ queryKey: ["retail-sack-reservations", companyId] });
      onReserved(result.destinationReservationId);
    },
    onError: (e) => setError(e.message),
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
type BaleSearchView = ReturnType<typeof useBaleSearch>;

function BaleSearch({ view }: { view: BaleSearchView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const {
    companies,
    factory,
    locked,
    setFactory,
    setChosen,
    setSearch,
    reference,
    setReference,
    factoryAllowed,
    candidates,
    setError,
    search,
  } = view;
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          {t("retail.factorySackIntakeLookup.factoryCompany")}
          <select
            className={fieldClass}
            value={factory}
            disabled={locked}
            onChange={(e) => {
              setFactory(e.target.value);
              setSearch(null);
              setChosen(null);
            }}
          >
            <option value="">{t("retail.factorySackIntakeLookup.selectFactory")}</option>
            {companies
              .filter((c) => canUseSackFactory(c))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <label className="text-sm">
          {t("retail.factorySackIntakeLookup.exactBaleReference")}
          <Input
            value={reference}
            disabled={locked}
            onChange={(e) => {
              setReference(e.target.value);
              setSearch(null);
              setChosen(null);
            }}
            maxLength={191}
          />
        </label>
      </div>
      <Button
        variant="outline"
        disabled={locked || !factoryAllowed || !reference.trim() || candidates.isFetching}
        onClick={() => {
          setError("");
          setChosen(null);
          setSearch({ factoryCompanyId: Number(factory), reference: reference.trim() });
          if (search?.factoryCompanyId === Number(factory) && search.reference === reference.trim())
            void candidates.refetch();
        }}
      >
        {candidates.isFetching ? "Searching…" : "Find bale"}
      </Button>
    </>
  );
}

function Candidates({ view }: { view: BaleSearchView }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { factoryAllowed, search, candidates, chosen, locked, setChosen } = view;
  return (
    <>
      {candidates.isError && (
        <p role="alert" className="text-sm text-destructive">
          {candidates.error.message}
        </p>
      )}
      {factoryAllowed && search && candidates.isSuccess && !candidates.data.length && (
        <p className="text-sm text-muted-foreground">
          {t("retail.factorySackIntakeLookup.noUnreservedFinanciallyPostedDispatchMatches")}
        </p>
      )}
      {factoryAllowed &&
        search &&
        candidates.data?.map((c) => (
          <Button
            key={c.financialId + ":" + c.baleId}
            variant={chosen?.financialId === c.financialId && chosen.baleId === c.baleId ? "default" : "outline"}
            disabled={locked}
            className="me-2 h-auto whitespace-normal text-start"
            onClick={() => setChosen(c)}
          >
            {tNode("retail.factorySackIntakeLookup.usdPayableDispatch", {
              baleReference: c.baleReference,
              productName: c.productName,
              payableCost: c.payableCost,
              dispatchId: c.dispatchId,
            })}
          </Button>
        ))}
    </>
  );
}

function ReservationForm({
  view,
  chosen,
  suppliers,
  locations,
}: Pick<LookupProps, "suppliers" | "locations"> & { view: BaleSearchView; chosen: Candidate }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { supplier, setSupplier, location, setLocation, locked, reviewed, link } = view;
  return (
    <div className="space-y-2">
      <p className="text-sm">
        {tNode("retail.factorySackIntakeLookup.factoryCustomerSelectItsCorrespondingRetail", {
          customerName: chosen.customerName,
        })}
      </p>
      <p className="text-sm">
        {tNode("retail.factorySackIntakeLookup.goodsBillableChargesDiscount", {
          goodsCost: chosen.goodsCost,
          billableChargeCost: chosen.billableChargeCost,
          discountCost: chosen.discountCost,
        })}{" "}
        <strong>{tNode("retail.factorySackIntakeLookup.payable", { payableCost: chosen.payableCost })}</strong>.{" "}
        {chosen.orderChargeFingerprint && (
          <>
            {" "}
            {tNode("retail.factorySackIntakeLookup.includesInOrderCharges", {
              orderChargeCost: chosen.orderChargeCost,
            })}
          </>
        )}{" "}
        {t("retail.factorySackIntakeLookup.internalFactoryExpensesExcluded")}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          {t("retail.factorySackIntakeLookup.retailSupplier")}
          <select
            className={fieldClass}
            value={supplier}
            disabled={locked}
            onChange={(e) => setSupplier(e.target.value)}
          >
            <option value="">{t("retail.factorySackIntakeLookup.selectSupplier")}</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.legalName || s.name || s.code || s.id}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {t("retail.factorySackIntakeLookup.receivingLocation")}
          <select
            className={fieldClass}
            value={location}
            disabled={locked}
            onChange={(e) => setLocation(e.target.value)}
          >
            <option value="">{t("retail.factorySackIntakeLookup.selectLocation")}</option>
            {locations
              .filter((l) => l.active !== false)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      <Button
        disabled={locked || !supplier || !location}
        onClick={voidAsync(async () => {
          if (
            (await confirmAction({
              title: "Reserve this dispatched bale?",
              description: `Confirm the corresponding counterparty and allocated USD ${chosen.payableCost} (goods ${chosen.goodsCost}, charges ${chosen.billableChargeCost}, discount ${chosen.discountCost}). No stock or payable is posted yet.`,
              confirmText: "Reserve bale",
              tone: "warning",
            })) &&
            reviewed()
          )
            link.mutate();
        })}
      >
        {link.isPending ? "Reserving…" : "Reserve for Retail"}
      </Button>
    </div>
  );
}
