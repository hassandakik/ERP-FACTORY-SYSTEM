import { useStockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import { Trash2 } from "lucide-react";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatUsd } from "@/lib/moneyDisplay";
import { chargeAmountUsd, TRANSFER_CHARGE_CURRENCIES, type StockTransferCharge } from "./stockTransferCharges";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

export type ChargeAccountOption = { value: string; name: string };

export interface ChargeRowProps {
  charge: StockTransferCharge;
  index: number;
  disabled: boolean;
  accountsUnavailable: boolean;
  inventoryOptions: ChargeAccountOption[];
  payableOptions: ChargeAccountOption[];
  update: (id: string, patch: Partial<StockTransferCharge>) => void;
  remove: (id: string) => void;
}

const ACCOUNT_FIELDS = {
  debitAccountId: { labelKey: "debitAccount", opposite: "creditAccountId" },
  creditAccountId: { labelKey: "creditPayableAccount", opposite: "debitAccountId" },
} as const;

function ChargeAccountField({ field, ...props }: ChargeRowProps & { field: keyof typeof ACCOUNT_FIELDS }) {
  const { t: mt } = useModuleTranslation(stockTransferOrderCatalog);
  const t = useStockTransferChargeText();
  const { charge, update } = props;
  const { labelKey, opposite } = ACCOUNT_FIELDS[field];
  const label = t(labelKey);
  const options = field === "debitAccountId" ? props.inventoryOptions : props.payableOptions;
  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={`${charge.id}-${field}`}>{label}</Label>
      <UnifiedAccountPicker
        id={`${charge.id}-${field}`}
        ariaLabel={label}
        options={options.filter((option) => option.value !== charge[opposite])}
        value={charge[field]}
        onChange={(value) => update(charge.id, { [field]: value })}
        placeholder={label}
        allowClear
        disabled={props.disabled || props.accountsUnavailable}
        selectedFallbackName={charge[field] ? mt("stock-transfer-order.accountUnavailable") : undefined}
      />
    </div>
  );
}

function ChargeAmountFields({ charge, disabled, update }: ChargeRowProps) {
  const { tNode: mtNode } = useModuleTranslation(stockTransferOrderCatalog);
  const t = useStockTransferChargeText();
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-1">
        <Label htmlFor={`${charge.id}-amount`}>{t("amount")}</Label>
        <NumericInput
          id={`${charge.id}-amount`}
          min="0"
          step="0.01"
          value={charge.amount}
          onChange={(event) => update(charge.id, { amount: event.target.value })}
          placeholder="0.00"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${charge.id}-currency`}>{t("currency")}</Label>
        <Select
          value={charge.currency}
          disabled={disabled}
          onValueChange={(currency) => update(charge.id, { currency, fxRateToUsd: currency === "USD" ? "1" : "" })}
        >
          <SelectTrigger id={`${charge.id}-currency`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TRANSFER_CHARGE_CURRENCIES.map((code) => (
              <SelectItem key={code} value={code}>
                {code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {charge.currency !== "USD" && (
        <div className="space-y-1">
          <Label htmlFor={`${charge.id}-fx`}>
            {mtNode("stock-transfer-order.usdPer1", { currency: charge.currency })}
          </Label>
          <NumericInput
            id={`${charge.id}-fx`}
            min="0"
            step="any"
            placeholder={t("exchangeRate")}
            value={charge.fxRateToUsd}
            onChange={(event) => update(charge.id, { fxRateToUsd: event.target.value })}
          />
        </div>
      )}
    </div>
  );
}

function isChargeComplete({ charge, inventoryOptions, payableOptions }: ChargeRowProps) {
  return (
    charge.description.trim() !== "" &&
    inventoryOptions.some((a) => a.value === charge.debitAccountId) &&
    payableOptions.some((a) => a.value === charge.creditAccountId) &&
    charge.debitAccountId !== charge.creditAccountId &&
    chargeAmountUsd(charge) !== null
  );
}

export function StockTransferChargeRow(props: ChargeRowProps) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(stockTransferOrderCatalog);
  const t = useStockTransferChargeText();
  const { charge, index, disabled, update, remove } = props;
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2 rounded-md border p-3">
      <div className="flex items-center gap-2">
        <Input
          aria-label={mt("stock-transfer-order.chargeDescription", { value: String(index + 1) })}
          placeholder={t("chargeDescription")}
          value={charge.description}
          onChange={(event) => update(charge.id, { description: event.target.value })}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={mt("stock-transfer-order.removeCharge", { value: String(index + 1) })}
          onClick={() => remove(charge.id)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <ChargeAccountField {...props} field="debitAccountId" />
        <ChargeAccountField {...props} field="creditAccountId" />
      </div>
      <ChargeAmountFields {...props} />
      <p className="text-sm text-muted-foreground">
        {mtNode("stock-transfer-order.convertedCharge", { chargeAmountUsd: formatUsd(chargeAmountUsd(charge)) })}
      </p>
      {!isChargeComplete(props) && <p className="text-xs text-muted-foreground">{t("completeFields")}</p>}
    </fieldset>
  );
}
