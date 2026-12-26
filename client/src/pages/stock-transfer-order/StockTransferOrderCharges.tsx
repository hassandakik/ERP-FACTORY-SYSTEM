import { ErrorText } from "@/components/error-help/ErrorText";
import { savedChargesForEditing } from "./useStockTransferOrderDraftEffects";
import { matchesSavedDraft } from "./stockTransferChargeGuards";
import { useStockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import { voidAsync } from "@/lib/voidAsync";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatUsd } from "@/lib/moneyDisplay";
import { API } from "@/lib/api/endpoints";
import { isTransferBaleUnit, previewTransferCharges, type StockTransferCharge } from "./stockTransferCharges";
import { StockTransferChargeCostPreview } from "./StockTransferChargeCostPreview";
import { StockTransferChargeRow } from "./StockTransferChargeRow";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog, stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

type Model = ReturnType<typeof useStockTransferOrderModel>;
type Account = { id: number; code: string; name: string; accountType: string; active?: boolean };
const payableTypes = /^(liability|current liability|loans?|duty agent|transporter agent|accounts payable)$/i;

/** Active ledger accounts for the charge pickers: Inventory for the debit, payables for the credit. */
function useChargeAccounts(companyId: number | undefined, expanded: boolean) {
  const accounts = useQuery<Account[]>({
    queryKey: [API.ledgerAccounts.picker.path, companyId],
    enabled: !!companyId && expanded,
  });
  const available =
    accounts.isError || accounts.isFetching ? [] : (accounts.data ?? []).filter((row) => row.active !== false);
  const options = available.map((account) => ({ value: String(account.id), name: account.name }));
  const stock = available.filter(
    (account) =>
      account.code === "STOCK_IN_HAND" ||
      (account.name.trim().toLowerCase() === "stock in hand" &&
        !["SP-STOCK", "RETAIL-INVENTORY"].includes(account.code))
  );
  const inventory = stock.length ? stock : available.filter((account) => account.code === "INVENTORY");
  const inventoryOptions = inventory.map((row) => ({ value: String(row.id), name: "Stock in Hand" }));
  const payableOptions = options.filter((option) =>
    available.some((row) => String(row.id) === option.value && payableTypes.test(row.accountType.trim()))
  );
  const defaultDebitAccountId = inventory.length === 1 ? String(inventory[0].id) : "";
  return { accounts, inventoryOptions, payableOptions, defaultDebitAccountId };
}

function chargeEditorState(model: Model) {
  const transfer = model.existingTransfer;
  const lifecycle = transfer?.chargeLifecycleStatus;
  const hasHistory = !!(lifecycle || transfer?.chargeVoucherId);
  const lockedEdit =
    !!model.editVoucherId &&
    (!model.editDataLoaded ||
      !transfer ||
      (hasHistory ? !transfer.chargeRevision : transfer.workflowOrigin !== "stock_transfer_order"));
  return {
    lifecycle,
    mayReverse: lifecycle === "posted" && !!transfer?.chargeRevision,
    disabled: model.isProcessing || model.hasDraft || !model.selectedCompany?.id || lockedEdit,
  };
}

function autosaveNote(status: Model["autosaveStatus"]) {
  if (status === "failed") return ` ${stockTransferOrderText("stock-transfer-order.draftSaveFailed2")}`;
  return status === "saved" ? ` ${stockTransferOrderText("stock-transfer-order.draftSaved2")}` : "";
}

function ChargeNotices({
  model,
  accounts,
}: {
  model: Model;
  accounts: ReturnType<typeof useChargeAccounts>["accounts"];
}) {
  const { t: mt } = useModuleTranslation(stockTransferOrderCatalog);
  const t = useStockTransferChargeText();
  const { lifecycle, mayReverse, disabled } = chargeEditorState(model);
  return (
    <>
      {model.editVoucherId &&
        model.editDataLoaded &&
        !lifecycle &&
        disabled &&
        !model.hasDraft &&
        !model.isProcessing && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("readOnly")}
          </p>
        )}
      {lifecycle === "reversed" && !disabled && (
        <p role="status" className="text-sm text-muted-foreground">
          {mt("stock-transfer-order.stockWasAlreadyReturned")}
        </p>
      )}
      {mayReverse && (
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={disabled}
          onClick={voidAsync(model.reverseChargedOrder)}
        >
          {t("reverseOrder")}
        </Button>
      )}
      {lifecycle === "draft" &&
      model.existingTransfer?.charges?.length &&
      !matchesSavedDraft(model.existingTransfer, model.charges) ? (
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => {
            if (model.existingTransfer) model.setCharges(savedChargesForEditing(model.existingTransfer));
          }}
        >
          {mt("stock-transfer-order.restoreSavedCharges")}
        </Button>
      ) : null}
      {lifecycle === "draft" && <p className="text-sm text-muted-foreground">{t("draftTiming")}</p>}
      {lifecycle === "posted" && <p className="text-sm text-muted-foreground">{t("deltaOnly")}</p>}
      {accounts.isError && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("accountsError")}{" "}
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              void accounts.refetch();
            }}
          >
            {t("retry")}
          </Button>
        </ErrorText>
      )}
      {accounts.isFetching && <p className="text-sm text-muted-foreground">{t("accountsLoading")}</p>}
    </>
  );
}

function ChargeSummary({
  model,
  balesOnly,
  totalUsd,
  perBale,
}: {
  model: Model;
  balesOnly: boolean;
  totalUsd: ReturnType<typeof previewTransferCharges>["totalUsd"];
  perBale: ReturnType<typeof previewTransferCharges>["perBale"];
}) {
  const { t: mt } = useModuleTranslation(stockTransferOrderCatalog);
  const t = useStockTransferChargeText();
  return (
    <>
      <dl className="grid gap-2 rounded-md bg-muted/40 p-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">{t("totalBales")}</dt>
          <dd className="font-semibold tabular-nums">{balesOnly ? model.totalBales : "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("totalCharges")}</dt>
          <dd className="font-semibold tabular-nums">{formatUsd(totalUsd)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("extraCost")}</dt>
          <dd className="font-semibold tabular-nums">{formatUsd(perBale, 2, 6)}</dd>
        </div>
      </dl>
      {model.charges.length > 0 && <StockTransferChargeCostPreview model={model} totalUsd={totalUsd} />}
      {model.charges.length > 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {model.existingTransfer?.inventoryApplied
            ? mt("stock-transfer-order.keepTheDateDestination")
            : mt("stock-transfer-order.saveAsOptionalTo")}
          {autosaveNote(model.autosaveStatus)}
        </p>
      )}
    </>
  );
}

function chargeEditing(setCharges: Model["setCharges"], defaultDebitAccountId: string) {
  const add = (description: string) =>
    setCharges((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        description,
        debitAccountId: defaultDebitAccountId,
        creditAccountId: "",
        amount: "",
        currency: "USD",
        fxRateToUsd: "1",
      },
    ]);
  const update = (id: string, patch: Partial<StockTransferCharge>) =>
    setCharges((current) => current.map((charge) => (charge.id === id ? { ...charge, ...patch } : charge)));
  const remove = (id: string) => setCharges((current) => current.filter((row) => row.id !== id));
  return { add, update, remove };
}

export function StockTransferOrderCharges({ model }: { model: Model }) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(stockTransferOrderCatalog);
  const t = useStockTransferChargeText();
  const [expanded, setExpanded] = useState(model.charges.length > 0);
  const { charges, setCharges, totalBales } = model;
  const chargeAccounts = useChargeAccounts(model.selectedCompany?.id, expanded);
  useEffect(() => {
    if (charges.length > 0) setExpanded(true);
  }, [charges.length]);
  const { add, update, remove } = chargeEditing(setCharges, chargeAccounts.defaultDebitAccountId);
  const balesOnly = model.orderItems.every((row) => isTransferBaleUnit(row.uom));
  const preview = previewTransferCharges(charges, balesOnly ? totalBales : 0);
  const { lifecycle, disabled } = chargeEditorState(model);
  const { accounts } = chargeAccounts;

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
          {mtNode("stock-transfer-order.additionalCharges", {
            count: charges.length,
            value: lifecycle ? ` · ${lifecycle}` : "",
          })}
        </span>
        <span className="flex items-center gap-2 tabular-nums">
          {formatUsd(preview.totalUsd)} <ChevronDown className={expanded ? "h-4 w-4 rotate-180" : "h-4 w-4"} />
        </span>
      </Button>
      {expanded && (
        <div id="stock-transfer-charge-fields" className="space-y-3 border-t p-4">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => add("Transportation")}>
              <Plus className="me-1 h-4 w-4" /> {mt("stock-transfer-order.transportation")}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => add("")}>
              <Plus className="me-1 h-4 w-4" /> {t("addCharge")}
            </Button>
          </div>
          <ChargeNotices model={model} accounts={accounts} />
          {charges.map((charge, index) => (
            <StockTransferChargeRow
              key={charge.id}
              charge={charge}
              index={index}
              disabled={disabled}
              accountsUnavailable={accounts.isFetching || accounts.isError}
              inventoryOptions={chargeAccounts.inventoryOptions}
              payableOptions={chargeAccounts.payableOptions}
              update={update}
              remove={remove}
            />
          ))}
          <ChargeSummary model={model} balesOnly={balesOnly} totalUsd={preview.totalUsd} perBale={preview.perBale} />
        </div>
      )}
    </section>
  );
}
