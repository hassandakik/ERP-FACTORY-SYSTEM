import { voidAsync } from "@/lib/voidAsync";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { API } from "@/lib/api/endpoints";
import {
  chargeAmountUsd,
  isTransferBaleUnit,
  previewTransferCharges,
  TRANSFER_CHARGE_CURRENCIES,
  type StockTransferCharge,
} from "./stockTransferCharges";
import { StockTransferChargeCostPreview } from "./StockTransferChargeCostPreview";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";

type Model = ReturnType<typeof useStockTransferOrderModel>;
type Account = { id: number; code: string; name: string; accountType: string; active?: boolean };
const payableTypes = /^(liability|current liability|loans?|duty agent|transporter agent|accounts payable)$/i;
const usd = (value: number | null, digits = 2) =>
  value === null
    ? "—"
    : value.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: digits,
      });

export function StockTransferOrderCharges({ model }: { model: Model }) {
  const [expanded, setExpanded] = useState(model.charges.length > 0);
  const { charges, setCharges, totalBales, isProcessing, hasDraft, selectedCompany } = model;
  const accounts = useQuery<Account[]>({
    queryKey: [API.ledgerAccounts.picker.path, selectedCompany?.id],
    enabled: !!selectedCompany?.id && expanded,
  });
  useEffect(() => {
    if (charges.length > 0) setExpanded(true);
  }, [charges.length]);
  const available =
    accounts.isError || accounts.isFetching ? [] : (accounts.data ?? []).filter((row) => row.active !== false);
  const options = available.map((account) => ({ value: String(account.id), name: account.name }));
  const inventory = available.filter((account) => account.code === "INVENTORY");
  const inventoryOptions = options.filter((option) => inventory.some((row) => String(row.id) === option.value));
  const payableOptions = options.filter((option) =>
    available.some((row) => String(row.id) === option.value && payableTypes.test(row.accountType.trim()))
  );

  const add = (description: string) =>
    setCharges((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        description,
        debitAccountId: inventory.length === 1 ? String(inventory[0].id) : "",
        creditAccountId: "",
        amount: "",
        currency: "USD",
        fxRateToUsd: "1",
      },
    ]);
  const update = (id: string, patch: Partial<StockTransferCharge>) =>
    setCharges((current) => current.map((charge) => (charge.id === id ? { ...charge, ...patch } : charge)));
  const balesOnly = model.orderItems.every((row) => isTransferBaleUnit(row.uom));
  const preview = previewTransferCharges(charges, balesOnly ? totalBales : 0);
  const lifecycle = model.existingTransfer?.chargeLifecycleStatus;
  const mayReverse = lifecycle === "posted" && !!model.existingTransfer?.chargeRevision;
  const disabled =
    isProcessing ||
    hasDraft ||
    !selectedCompany?.id ||
    (!!model.editVoucherId && (!model.existingTransfer?.chargeRevision || lifecycle === "reversed"));

  return (
    <section className="min-w-0 rounded-lg border bg-card" data-testid="stock-transfer-additional-charges">
      <Button
        type="button"
        variant="ghost"
        className="w-full justify-between px-4 py-3 h-auto"
        aria-expanded={expanded}
        aria-controls="stock-transfer-charge-fields"
        onClick={() => setExpanded((value) => !value)}
      >
        <span className="text-start">
          Additional Charges ({charges.length}){lifecycle ? ` · ${lifecycle}` : ""}
        </span>
        <span className="flex items-center gap-2 tabular-nums">
          {usd(preview.totalUsd)} <ChevronDown className={expanded ? "h-4 w-4 rotate-180" : "h-4 w-4"} />
        </span>
      </Button>
      {expanded && (
        <div id="stock-transfer-charge-fields" className="space-y-3 border-t p-4">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => add("Transportation")}>
              <Plus className="me-1 h-4 w-4" /> Transportation
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => add("")}>
              <Plus className="me-1 h-4 w-4" /> Add Charge
            </Button>
          </div>
          {mayReverse && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={disabled}
              onClick={voidAsync(model.reverseChargedOrder)}
            >
              Reverse charged order
            </Button>
          )}
          {lifecycle === "draft" && (
            <p className="text-sm text-muted-foreground">
              Leave Optional on to save without posting. Turn it off and save to post stock and charges on the original
              order date. If that accounting period is closed, the order stays a draft.
            </p>
          )}
          {lifecycle === "posted" && (
            <p className="text-sm text-muted-foreground">
              Saving posts only the charge difference. The original items, locations and voucher date stay unchanged.
            </p>
          )}
          {accounts.isError && (
            <p role="alert" className="text-sm text-destructive">
              Unable to load accounts.{" "}
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  void accounts.refetch();
                }}
              >
                Retry
              </Button>
            </p>
          )}
          {accounts.isFetching && <p className="text-sm text-muted-foreground">Loading accounts…</p>}
          {charges.map((charge, index) => (
            <fieldset key={charge.id} disabled={disabled} className="min-w-0 space-y-2 rounded-md border p-3">
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Charge ${index + 1} description`}
                  placeholder="Description"
                  value={charge.description}
                  onChange={(event) => update(charge.id, { description: event.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove charge ${index + 1}`}
                  onClick={() => setCharges((current) => current.filter((row) => row.id !== charge.id))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                {(["debitAccountId", "creditAccountId"] as const).map((field) => {
                  const label = field === "debitAccountId" ? "Debit account" : "Credit / payable account";
                  const opposite = field === "debitAccountId" ? charge.creditAccountId : charge.debitAccountId;
                  return (
                    <div key={field} className="min-w-0 space-y-1">
                      <Label htmlFor={`${charge.id}-${field}`}>{label}</Label>
                      <UnifiedAccountPicker
                        id={`${charge.id}-${field}`}
                        ariaLabel={label}
                        options={(field === "debitAccountId" ? inventoryOptions : payableOptions).filter(
                          (option) => option.value !== opposite
                        )}
                        value={charge[field]}
                        onChange={(value) => update(charge.id, { [field]: value })}
                        placeholder={label}
                        allowClear
                        disabled={disabled || accounts.isFetching || accounts.isError}
                        selectedFallbackName={charge[field] ? "Account unavailable" : undefined}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor={`${charge.id}-amount`}>Amount</Label>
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
                  <Label htmlFor={`${charge.id}-currency`}>Currency</Label>
                  <Select
                    value={charge.currency}
                    disabled={disabled}
                    onValueChange={(currency) =>
                      update(charge.id, { currency, fxRateToUsd: currency === "USD" ? "1" : "" })
                    }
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
                    <Label htmlFor={`${charge.id}-fx`}>USD per 1 {charge.currency}</Label>
                    <NumericInput
                      id={`${charge.id}-fx`}
                      min="0"
                      step="any"
                      placeholder="Enter exchange rate"
                      value={charge.fxRateToUsd}
                      onChange={(event) => update(charge.id, { fxRateToUsd: event.target.value })}
                    />
                  </div>
                )}
              </div>
              <p className="text-sm text-muted-foreground">Converted charge: {usd(chargeAmountUsd(charge))}</p>
              {(!charge.description.trim() ||
                !inventoryOptions.some((a) => a.value === charge.debitAccountId) ||
                !payableOptions.some((a) => a.value === charge.creditAccountId) ||
                charge.debitAccountId === charge.creditAccountId ||
                chargeAmountUsd(charge) === null) && (
                <p className="text-xs text-muted-foreground">
                  Complete the description, two different accounts and a positive amount and exchange rate.
                </p>
              )}
            </fieldset>
          ))}
          <dl className="grid gap-2 rounded-md bg-muted/40 p-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Total bales</dt>
              <dd className="font-semibold tabular-nums">{balesOnly ? totalBales : "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Total charges (USD)</dt>
              <dd className="font-semibold tabular-nums">{usd(preview.totalUsd)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Extra cost per bale</dt>
              <dd className="font-semibold tabular-nums">{usd(preview.perBale, 6)}</dd>
            </div>
          </dl>
          {charges.length > 0 && <StockTransferChargeCostPreview model={model} totalUsd={preview.totalUsd} />}
          {charges.length > 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              Save as Optional to keep a charged draft without posting. Finalizing posts inventory and the amount owed
              together.
              {model.autosaveStatus === "failed"
                ? " Draft save failed."
                : model.autosaveStatus === "saved"
                  ? " Draft saved."
                  : ""}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
