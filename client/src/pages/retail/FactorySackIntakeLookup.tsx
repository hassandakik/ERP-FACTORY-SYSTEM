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
  const view = useBaleSearch(scope);
  const { factoryAllowed, chosen, error } = view;
  return (
    <div className="space-y-3 rounded-md border p-3">
      <h4 className="text-sm font-semibold">Find dispatched Factory bale</h4>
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
    queryFn: () =>
      getJson(
        "/api/retail/sack-intake/factory-candidates?" +
          new URLSearchParams({
            factoryCompanyId: String(search!.factoryCompanyId),
            reference: search!.reference,
          })
      ),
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
          Factory company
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
            <option value="">Select Factory</option>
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
          Exact bale reference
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
          No unreserved, financially posted dispatch matches this bale reference.
        </p>
      )}
      {factoryAllowed &&
        search &&
        candidates.data?.map((c) => (
          <Button
            key={c.financialId + ":" + c.baleId}
            variant={chosen?.financialId === c.financialId && chosen.baleId === c.baleId ? "default" : "outline"}
            disabled={locked}
            className="mr-2 h-auto whitespace-normal text-left"
            onClick={() => setChosen(c)}
          >
            {c.baleReference} — {c.productName} — USD {c.payableCost} payable — Dispatch #{c.dispatchId}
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
  const { supplier, setSupplier, location, setLocation, locked, reviewed, link } = view;
  return (
    <div className="space-y-2">
      <p className="text-sm">Factory customer: {chosen.customerName}. Select its corresponding Retail supplier.</p>
      <p className="text-sm">
        Goods ${chosen.goodsCost} + billable charges ${chosen.billableChargeCost} − discount ${chosen.discountCost} ={" "}
        <strong>${chosen.payableCost} payable</strong>.{" "}
        {chosen.orderChargeFingerprint && <> Includes ${chosen.orderChargeCost} in order charges.</>} Internal Factory
        expenses excluded.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          Retail supplier
          <select
            className={fieldClass}
            value={supplier}
            disabled={locked}
            onChange={(e) => setSupplier(e.target.value)}
          >
            <option value="">Select supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.legalName || s.name || s.code || s.id}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Receiving location
          <select
            className={fieldClass}
            value={location}
            disabled={locked}
            onChange={(e) => setLocation(e.target.value)}
          >
            <option value="">Select location</option>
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
        onClick={async () => {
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
        }}
      >
        {link.isPending ? "Reserving…" : "Reserve for Retail"}
      </Button>
    </div>
  );
}
