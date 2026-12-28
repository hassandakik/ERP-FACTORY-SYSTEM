import { Button } from "@/components/ui/button";
import { FreightAccountPicker } from "./components/FreightAccountPicker";
import type { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";
type FreightPayerModel = Pick<
  ReturnType<typeof usePurchaseOrderEditState>,
  | "freightPaidBy"
  | "freightOwnAccountId"
  | "freightParentAccountId"
  | "ledgerAccounts"
  | "parentFreightAccounts"
  | "isFactory"
  | "setFreightPaidBy"
  | "setFreightOwnAccountId"
  | "setFreightParentAccountId"
>;
export function FreightPayerControl({
  freightPaidBy,
  freightOwnAccountId,
  freightParentAccountId,
  ledgerAccounts,
  parentFreightAccounts,
  isFactory,
  setFreightPaidBy,
  setFreightOwnAccountId,
  setFreightParentAccountId,
}: FreightPayerModel) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1 flex-wrap">
        <Button
          type="button"
          size="sm"
          variant={freightPaidBy === "supplier" ? "default" : "outline"}
          onClick={() => {
            setFreightPaidBy("supplier");
            setFreightOwnAccountId(null);
            setFreightParentAccountId(null);
          }}
          data-testid="button-freight-by-supplier"
        >
          {t("purchaseorderedit.supplier")}
        </Button>
        {isFactory && (
          <Button
            type="button"
            size="sm"
            variant={freightPaidBy === "own" ? "default" : "outline"}
            onClick={() => {
              setFreightPaidBy("own");
              setFreightParentAccountId(null);
            }}
            data-testid="button-freight-by-own"
          >
            {t("purchaseorderedit.ownAccount")}
          </Button>
        )}
        {!isFactory && (
          <Button
            type="button"
            size="sm"
            variant={freightPaidBy === "parent" ? "default" : "outline"}
            onClick={() => {
              setFreightPaidBy("parent");
              setFreightOwnAccountId(null);
            }}
            data-testid="button-freight-by-parent"
          >
            {t("purchaseorderedit.parentCo")}
          </Button>
        )}
      </div>
      <FreightPayerAccounts
        {...{
          freightPaidBy,
          freightOwnAccountId,
          freightParentAccountId,
          ledgerAccounts,
          parentFreightAccounts,
          setFreightOwnAccountId,
          setFreightParentAccountId,
        }}
      />
    </div>
  );
}

function FreightPayerAccounts({
  freightPaidBy,
  freightOwnAccountId,
  freightParentAccountId,
  ledgerAccounts,
  parentFreightAccounts,
  setFreightOwnAccountId,
  setFreightParentAccountId,
}: Omit<FreightPayerModel, "isFactory" | "setFreightPaidBy">) {
  return (
    <>
      {" "}
      {freightPaidBy === "own" && (
        <FreightAccountPicker
          value={freightOwnAccountId?.toString() ?? ""}
          onValueChange={(value) => setFreightOwnAccountId(value ? parseInt(value) : null)}
          accounts={ledgerAccounts ?? []}
        />
      )}
      {freightPaidBy === "parent" && (
        <FreightAccountPicker
          value={freightParentAccountId?.toString() ?? ""}
          onValueChange={(value) => setFreightParentAccountId(value ? parseInt(value) : null)}
          accounts={parentFreightAccounts ?? []}
        />
      )}
    </>
  );
}
