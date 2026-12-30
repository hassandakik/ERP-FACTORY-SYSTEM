// Extracted from ./PurchaseOrderEdit.tsx to keep that module under the source-size cap.
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { formatNumber } from "@/lib/format";
import { FreightPayerControl } from "./FreightPayerControl";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import type { LinkedFreightContext } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";

type ChargeEditorModel = Pick<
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
>;
export function PurchaseOrderEditCharges({
  linkedMode = false,
  documentOnly = false,
  linkedFreightContext,
  model,
}: { model: ChargeEditorModel } & {
  linkedMode?: boolean;
  linkedFreightContext?: LinkedFreightContext | null;
  documentOnly?: boolean;
}) {
  const {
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
  } = model;
  const { t, tNode } = useModuleTranslation(purchaseordereditCatalog);
  const renderLinkedFreightContext = () => (
    <p className="text-xs text-muted-foreground">
      {linkedFreightContext?.payer === "parent"
        ? linkedFreightContext.freightEditable
          ? t("purchaseorderedit.propertiesFreight", {
              account: linkedFreightContext.accountName ?? t("purchaseorderedit.propertiesCreditor"),
              id: String(linkedFreightContext.successorAccountId),
            })
          : t("purchaseorderedit.parentFreight", { id: String(linkedFreightContext.originalAccountId) })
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
            disabled={documentOnly || (linkedFreightContext !== undefined && !linkedFreightContext?.freightEditable)}
            step="0.01"
            value={freight}
            onChange={(event) => setFreight(event.target.value)}
            className="text-end"
            data-testid="input-freight"
          />
          {linkedMode && renderLinkedFreightContext()}
          {!linkedMode && parseFloat(freight) > 0 && (
            <FreightPayerControl
              {...{
                freightPaidBy,
                freightOwnAccountId,
                freightParentAccountId,
                ledgerAccounts,
                parentFreightAccounts,
                isFactory,
                setFreightPaidBy,
                setFreightOwnAccountId,
                setFreightParentAccountId,
              }}
            />
          )}
        </div>
        <OtherChargeFields
          {...{
            documentOnly,
            surcharge,
            fumigation,
            documentCharges,
            discount,
            otherCharges,
            setSurcharge,
            setFumigation,
            setDocumentCharges,
            setDiscount,
            setOtherCharges,
          }}
        />
      </div>
      <div className="bg-muted/50 rounded-md p-4">
        <div className="flex justify-between items-center">
          <span className="font-medium">{t("purchaseorderedit.grandTotal")}</span>
          <span className="text-xl font-bold font-mono">
            {priceSymbol}
            {formatNumber(parseFloat(grandTotal))}
          </span>
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          {tNode("purchaseorderedit.itemsCharges", {
            priceSymbol,
            itemsTotal: formatNumber(parseFloat(itemsTotal)),
            chargesTotal: formatNumber(parseFloat(chargesTotal)),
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
  disabled?: boolean;
}) {
  return (
    <div>
      <Label htmlFor={props.id}>{props.label}</Label>
      <NumericInput
        id={props.id}
        disabled={props.disabled}
        step="0.01"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        className="text-end"
        data-testid={props.testId}
      />
    </div>
  );
}

type OtherChargeModel = Pick<
  ReturnType<typeof usePurchaseOrderEditState>,
  | "surcharge"
  | "fumigation"
  | "documentCharges"
  | "discount"
  | "otherCharges"
  | "setSurcharge"
  | "setFumigation"
  | "setDocumentCharges"
  | "setDiscount"
  | "setOtherCharges"
> & { documentOnly: boolean };
function OtherChargeFields({
  documentOnly,
  surcharge,
  fumigation,
  documentCharges,
  discount,
  otherCharges,
  setSurcharge,
  setFumigation,
  setDocumentCharges,
  setDiscount,
  setOtherCharges,
}: OtherChargeModel) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <>
      {" "}
      <ChargeField
        id="surcharge"
        disabled={documentOnly}
        label={t("purchaseorderedit.surcharge")}
        value={surcharge}
        onChange={setSurcharge}
        testId="input-surcharge"
      />
      <ChargeField
        id="fumigation"
        disabled={documentOnly}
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
        disabled={documentOnly}
        label={t("purchaseorderedit.discount")}
        value={discount}
        onChange={setDiscount}
        testId="input-discount"
      />
      <ChargeField
        id="otherCharges"
        disabled={documentOnly}
        label={t("purchaseorderedit.otherCharges")}
        value={otherCharges}
        onChange={setOtherCharges}
        testId="input-other-charges"
      />
    </>
  );
}
