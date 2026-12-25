// Extracted from ./PurchaseOrderEdit.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/formatNumber";
import { FreightAccountPicker } from "./components/FreightAccountPicker";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import type { LinkedFreightContext } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";

export function PurchaseOrderEditCharges({
  linkedMode = false,
  linkedFreightContext,
  chargesTotal,
  discount,
  documentCharges,
  freight,
  freightOwnAccountId,
  freightPaidBy,
  freightParentAccountId,
  fumigation,
  grandTotal,
  isFactory,
  itemsTotal,
  ledgerAccounts,
  otherCharges,
  parentFreightAccounts,
  priceSymbol,
  setDiscount,
  setDocumentCharges,
  setFreight,
  setFreightOwnAccountId,
  setFreightPaidBy,
  setFreightParentAccountId,
  setFumigation,
  setOtherCharges,
  setSurcharge,
  surcharge,
}: Pick<
  ReturnType<typeof usePurchaseOrderEditState>,
  | "chargesTotal"
  | "discount"
  | "documentCharges"
  | "freight"
  | "freightOwnAccountId"
  | "freightPaidBy"
  | "freightParentAccountId"
  | "fumigation"
  | "grandTotal"
  | "isFactory"
  | "itemsTotal"
  | "ledgerAccounts"
  | "otherCharges"
  | "parentFreightAccounts"
  | "priceSymbol"
  | "setDiscount"
  | "setDocumentCharges"
  | "setFreight"
  | "setFreightOwnAccountId"
  | "setFreightPaidBy"
  | "setFreightParentAccountId"
  | "setFumigation"
  | "setOtherCharges"
  | "setSurcharge"
  | "surcharge"
> & { linkedMode?: boolean; linkedFreightContext?: LinkedFreightContext | null }) {
  const { t, tNode } = useModuleTranslation(purchaseordereditCatalog);
  const renderLinkedFreightContext = () => (
    <p className="text-xs text-muted-foreground">
      {linkedFreightContext?.payer === "parent"
        ? linkedFreightContext.freightEditable
          ? "Properties freight — " +
            (linkedFreightContext.accountName ?? "Properties creditor") +
            " (#" +
            linkedFreightContext.successorAccountId +
            ")"
          : "Parent freight — original account #" +
            linkedFreightContext.originalAccountId +
            ". Complete Account Migration before editing freight."
        : linkedFreightContext?.payer === "supplier"
          ? t("purchaseorderedit.supplierEffective")
          : t("purchaseorderedit.linkedFreightPayer")}
    </p>
  );
  return (
    <div className="space-y-4">
      <Label>{t("purchaseorderedit.freightOtherCharges")}</Label>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label htmlFor="freight">{t("purchaseorderedit.freight")}</Label>
          <NumericInput
            id="freight"
            disabled={linkedMode && !linkedFreightContext?.freightEditable}
            step="0.01"
            value={freight}
            onChange={(event) => setFreight(event.target.value)}
            className="text-end"
            data-testid="input-freight"
          />
          {linkedMode && renderLinkedFreightContext()}
          {!linkedMode && parseFloat(freight) > 0 && (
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
            </div>
          )}
        </div>
        <ChargeField
          id="surcharge"
          label={t("purchaseorderedit.surcharge")}
          value={surcharge}
          onChange={setSurcharge}
          testId="input-surcharge"
        />
        <ChargeField
          id="fumigation"
          label={t("purchaseorderedit.fumigation")}
          value={fumigation}
          onChange={setFumigation}
          testId="input-fumigation"
        />
        <ChargeField
          id="documentCharges"
          label={t("purchaseorderedit.documentCharges")}
          value={documentCharges}
          onChange={setDocumentCharges}
          testId="input-document-charges"
        />
        <ChargeField
          id="discount"
          label={t("purchaseorderedit.discount")}
          value={discount}
          onChange={setDiscount}
          testId="input-discount"
        />
        <ChargeField
          id="otherCharges"
          label={t("purchaseorderedit.otherCharges")}
          value={otherCharges}
          onChange={setOtherCharges}
          testId="input-other-charges"
        />
      </div>
      <div className="bg-muted/50 rounded-md p-4">
        <div className="flex justify-between items-center">
          <span className="font-medium">{t("purchaseorderedit.grandTotal")}</span>
          <span className="text-xl font-bold font-mono">
            {priceSymbol}
            {formatCurrency(parseFloat(grandTotal))}
          </span>
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          {tNode("purchaseorderedit.itemsCharges", {
            priceSymbol,
            itemsTotal: formatCurrency(parseFloat(itemsTotal)),
            chargesTotal: formatCurrency(parseFloat(chargesTotal)),
          })}
        </p>
      </div>
    </div>
  );
}

function ChargeField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  testId: string;
}) {
  return (
    <div>
      <Label htmlFor={props.id}>{props.label}</Label>
      <NumericInput
        id={props.id}
        step="0.01"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        className="text-end"
        data-testid={props.testId}
      />
    </div>
  );
}
