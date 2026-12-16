// Extracted from ./RetailExchangeDialog.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Minus, Plus, ScanLine, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { RetailItemImage } from "./RetailScanFeedback";
import { RetailPaymentPanel } from "./RetailPaymentPanel";
import { type RetailPaymentAccounts } from "./RetailPaymentAccountSelect";
import { money, type RetailPaymentDraft, type RetailPosItem, type RetailSale } from "./retailPosTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { RetailCartPreview } from "@/pages/pos/retailTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function RetailExchangeDialogContent({
  sale,
  onOpenChange,
  returnQty,
  setReturnQty,
  canOverride,
  noRestock,
  setNoRestock,
  scan,
  scanText,
  setScanText,
  locationId,
  newItems,
  setNewItems,
  newTotal,
  payments,
  setPayments,
  accounts,
  tenderRefund,
  refundAccount,
  setRefundAccount,
  reason,
  setReason,
  refundValue,
  receivableReversed,
  onAccount,
  previewQuery,
  balance,
  submit,
  busy,
}: {
  sale: RetailSale;
  onOpenChange: (open: boolean) => void;
  returnQty: Record<number, number>;
  setReturnQty: Dispatch<SetStateAction<Record<number, number>>>;
  canOverride: boolean;
  noRestock: Record<number, boolean>;
  setNoRestock: Dispatch<SetStateAction<Record<number, boolean>>>;
  scan: (code?: string) => Promise<void>;
  scanText: string;
  setScanText: Dispatch<SetStateAction<string>>;
  locationId: number | null;
  newItems: (RetailPosItem & { exchangeQuantity: number })[];
  setNewItems: Dispatch<SetStateAction<(RetailPosItem & { exchangeQuantity: number })[]>>;
  newTotal: number;
  payments: RetailPaymentDraft[];
  setPayments: Dispatch<SetStateAction<RetailPaymentDraft[]>>;
  accounts: RetailPaymentAccounts | undefined;
  tenderRefund: number;
  refundAccount: string;
  setRefundAccount: Dispatch<SetStateAction<string>>;
  reason: string;
  setReason: Dispatch<SetStateAction<string>>;
  refundValue: number;
  receivableReversed: number;
  onAccount: number;
  previewQuery: UseQueryResult<RetailCartPreview, Error>;
  balance: number;
  submit: () => Promise<void>;
  busy: boolean;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  return (
    <Dialog open={Boolean(sale)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tNode("pos.retailExchangeDialogContent.exchangeSale", { id: sale.id })}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t("pos.retailExchangeDialogContent.customerReturns")}</h3>
            {sale.items.map((item) => {
              const remaining = Math.max(0, item.quantity - item.returnedQuantity);
              const value = returnQty[item.id] ?? 0;
              return (
                <div key={item.id} className="flex items-center gap-3 rounded-md border p-2">
                  <RetailItemImage item={item} className="h-10 w-10" />
                  <div className="min-w-0 flex-1 text-sm" data-no-translate>
                    <div className="truncate font-medium">{item.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.color} · {item.size} · {money(item.grossUnitPrice ?? item.unitPrice)} · {remaining}/
                      {item.quantity}
                    </div>
                  </div>
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8"
                    aria-label={t("pos.retailExchangeDialogContent.decreaseExchangeReturnQuantityFor", {
                      name: String(item.name),
                    })}
                    disabled={value <= 0}
                    onClick={() => setReturnQty((current) => ({ ...current, [item.id]: Math.max(0, value - 1) }))}
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </Button>
                  <span className="w-6 text-center text-sm font-semibold">{value}</span>
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8"
                    aria-label={t("pos.retailExchangeDialogContent.increaseExchangeReturnQuantityFor", {
                      name: String(item.name),
                    })}
                    disabled={value >= remaining}
                    onClick={() =>
                      setReturnQty((current) => ({ ...current, [item.id]: Math.min(remaining, value + 1) }))
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                  {canOverride && (
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={!noRestock[item.id]}
                        onChange={(event) =>
                          setNoRestock((current) => ({ ...current, [item.id]: !event.target.checked }))
                        }
                      />
                      {t("pos.retailExchangeDialogContent.restock")}
                    </label>
                  )}
                </div>
              );
            })}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t("pos.retailExchangeDialogContent.customerTakes")}</h3>
            <div className="flex items-center gap-2">
              <form
                className="relative min-w-0 flex-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  void scan();
                }}
              >
                <ScanLine className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  autoFocus
                  keepAutoFocusOnPhone
                  className="ps-9"
                  placeholder={t("pos.retailExchangeDialogContent.scanTheReplacementItem")}
                  value={scanText}
                  onChange={(event) => setScanText(event.target.value)}
                />
              </form>
              <MobileBarcodeScanner onScan={(code) => void scan(code)} disabled={!locationId} />
            </div>
            {newItems.map((item) => (
              <div key={item.variantId} className="flex items-center gap-3 rounded-md border p-2">
                <RetailItemImage item={item} className="h-10 w-10" />
                <div className="min-w-0 flex-1 text-sm" data-no-translate>
                  <div className="truncate font-medium">{item.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {item.color} · {item.size} · {money(item.price)} · Qty {item.quantity}
                  </div>
                </div>
                <span className="w-6 text-center text-sm font-semibold">{item.exchangeQuantity}</span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label={t("pos.retailExchangeDialogContent.removeFromTheExchange", { name: String(item.name) })}
                  onClick={() =>
                    setNewItems((current) => current.filter((entry) => entry.variantId !== item.variantId))
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </section>

          {newItems.length > 0 ? (
            <RetailPaymentPanel
              total={newTotal}
              value={payments}
              onChange={setPayments}
              canUseCredit={Boolean(sale.customerId)}
              accounts={accounts}
              customerName={sale.customerName}
            />
          ) : null}

          {canOverride && tenderRefund > 0.005 && (
            <label className="block space-y-1 text-sm">
              <span>{t("pos.retailExchangeDialogContent.refundFromAccount")}</span>
              <UnifiedAccountPicker
                options={[
                  { value: "__original__", name: "Original payment accounts" },
                  ...(accounts?.ledgers ?? []).map((a) => ({ value: `ledger:${a.id}`, name: a.name })),
                  ...(accounts?.banks ?? []).map((a) => ({ value: `bank:${a.id}`, name: a.name })),
                ]}
                value={refundAccount || "__original__"}
                onChange={(v) => setRefundAccount(v === "__original__" ? "" : v)}
                placeholder={t("pos.retailExchangeDialogContent.originalPaymentAccounts")}
                ariaLabel="Exchange refund account"
              />
            </label>
          )}
          <Input
            placeholder={t("pos.retailExchangeDialogContent.exchangeDamagedItemReasonOptionalExcept")}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={2000}
          />
          <div className="space-y-1 rounded-md bg-muted/40 p-3 text-sm">
            <div className="flex justify-between">
              <span>{t("pos.retailExchangeDialogContent.returnedValue")}</span>
              <span>-{money(refundValue)}</span>
            </div>
            {receivableReversed > 0.005 && (
              <div
                className="flex justify-between text-xs text-muted-foreground"
                data-testid="exchange-receivable-reversed"
              >
                <span>{t("pos.retailExchangeDialogContent.reducesUnpaidAccountBalance")}</span>
                <span>-{money(receivableReversed)}</span>
              </div>
            )}
            {receivableReversed > 0.005 && (
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{t("pos.retailExchangeDialogContent.paidBackToOriginalPayments")}</span>
                <span>-{money(tenderRefund)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>{t("pos.retailExchangeDialogContent.newItemsIncludingPromotionsTax")}</span>
              <span>{money(newTotal)}</span>
            </div>
            {newItems.length > 0 && onAccount > 0.005 && (
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{t("pos.retailExchangeDialogContent.chargedToCustomerAccount")}</span>
                <span>{money(onAccount)}</span>
              </div>
            )}
            {getReversedReceivable(receivableReversed, newItems, onAccount, sale) && (
              <div className="text-xs text-warning-soft-foreground">
                {t("pos.retailExchangeDialogContent.theReturnReducedTheCustomerS")}
              </div>
            )}
            {previewQuery.isError && (
              <div className="text-xs text-destructive">
                {t("pos.retailExchangeDialogContent.couldNotLoadReplacementPricing")}
              </div>
            )}
            {previewQuery.isFetching && (
              <div className="text-xs text-muted-foreground">
                {t("pos.retailExchangeDialogContent.updatingReplacementPricing")}
              </div>
            )}
            <div className="flex justify-between border-t pt-1 font-semibold">
              <span>{balance >= 0 ? "Customer pays" : "Refund to customer"}</span>
              <span data-testid="exchange-balance">{money(Math.abs(balance))}</span>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("pos.retailExchangeDialogContent.cancel")}
            </Button>
            <Button onClick={() => void submit()} disabled={busy || previewQuery.isFetching || !previewQuery.data}>
              {busy ? "Saving…" : "Complete exchange"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function getReversedReceivable(
  receivableReversed: number,
  newItems: (RetailPosItem & { exchangeQuantity: number })[],
  onAccount: number,
  sale: RetailSale
) {
  return receivableReversed > 0.005 && newItems.length > 0 && onAccount <= 0.005 && sale.customerId;
}
