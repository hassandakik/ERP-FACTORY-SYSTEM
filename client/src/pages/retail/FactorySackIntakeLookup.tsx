import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canUseSackFactory } from "./useSackOperatorAccess";
import { confirmAction } from "@/components/ConfirmHost";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
import { type Candidate, type LookupProps, useBaleSearch } from "./useBaleSearch";
import { formatUsd } from "@/lib/moneyDisplay";

const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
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
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
    </div>
  );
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
        {candidates.isFetching ? t("retail.searching") : t("retail.findBale")}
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
        <ErrorText role="alert" className="text-sm text-destructive">
          {candidates.error.message}
        </ErrorText>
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
      <InternalFactoryExpensesExcludedSection chosen={chosen} />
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
              title: t("retail.reserveThisDispatchedBale"),
              description: t("retail.confirmTheCorrespondingCounter", {
                payableCost: chosen.payableCost,
                goodsCost: chosen.goodsCost,
                billableChargeCost: chosen.billableChargeCost,
                discountCost: chosen.discountCost,
              }),
              confirmText: t("retail.reserveBale"),
              tone: "warning",
            })) &&
            reviewed()
          )
            link.mutate();
        })}
      >
        {link.isPending ? t("retail.reserving") : t("retail.reserveForRetail")}
      </Button>
    </div>
  );
}

function InternalFactoryExpensesExcludedSection({ chosen }: { chosen: Candidate }) {
  const { tNode, t } = useModuleTranslation(retailCatalog);
  return (
    <p className="text-sm">
      {tNode("retail.factorySackIntakeLookup.goodsBillableChargesDiscount", {
        goodsCost: formatUsd(chosen.goodsCost),
        billableChargeCost: formatUsd(chosen.billableChargeCost),
        discountCost: formatUsd(chosen.discountCost),
      })}{" "}
      <strong>{tNode("retail.factorySackIntakeLookup.payable", { payableCost: formatUsd(chosen.payableCost) })}</strong>
      .{" "}
      {chosen.orderChargeFingerprint && (
        <>
          {" "}
          {tNode("retail.factorySackIntakeLookup.includesInOrderCharges", {
            orderChargeCost: formatUsd(chosen.orderChargeCost),
          })}
        </>
      )}{" "}
      {t("retail.factorySackIntakeLookup.internalFactoryExpensesExcluded")}
    </p>
  );
}
