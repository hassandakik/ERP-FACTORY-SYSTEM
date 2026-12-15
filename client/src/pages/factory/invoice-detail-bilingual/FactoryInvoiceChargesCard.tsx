import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
// Extracted from ./FactoryInvoiceDetail.tsx
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { Pencil, Trash2 } from "lucide-react";
import { confirmAction } from "@/components/ConfirmHost";
import { useEscapeBack } from "@/hooks/use-escape-back";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";
import { FactoryInvoiceAddChargeSection } from "./FactoryInvoiceAddChargeSection";
import { labelled } from "../shared/factoryA11yProps";
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";

/** Posting accounts for linking charges; Escape also closes an open charge-amount editor instead of only blurring it. */
function useChargesCardData(m: FactoryInvoiceDetailPageModel) {
  const cancel = () => {
    m.setEditingChargeAmount(null);
    m.setChargeAmountInput("");
  };
  useEscapeBack(m.editingChargeAmount !== null ? cancel : null, { priority: "layer" });
  const { selectedCompany } = useCompany();
  return useQuery<Array<{ id: number; name: string }>>({
    queryKey: [API.ledgerAccounts.pickerWithHidden.path, selectedCompany?.id],
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const response = await fetch(API.ledgerAccounts.pickerWithHidden.path, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Unable to load posting accounts");
      return response.json();
    },
  });
}

export function FactoryInvoiceChargesCard({ m, v }: { m: FactoryInvoiceDetailPageModel; v: FactoryInvoiceView }) {
  const { data: postingAccounts = [] } = useChargesCardData(m);
  return (
    <>
      {m.isAdmin &&
        !m.viewWithoutCharges &&
        (v.freightCharges.length > 0 || v.otherCharges.length > 0 || v.isFinalized) && (
          <Card className={`p-4 mb-6${m.hideExportSelling ? " print:hidden" : ""}`}>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
              <h3 className="font-semibold" data-testid="text-charges-header">
                Freight &amp; Charges
              </h3>
              {v.isFinalized && m.canChange && [...v.freightCharges, ...v.otherCharges].some((c) => !c.voucherId) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => m.relinkVouchersMutation.mutate()}
                  disabled={m.relinkVouchersMutation.isPending}
                  data-testid="button-relink-charge-vouchers"
                >
                  {m.relinkVouchersMutation.isPending ? "Linking..." : "Fix Ledger Entries"}
                </Button>
              )}
            </div>
            <div className="space-y-3">
              {[...v.freightCharges, ...v.otherCharges].map((charge, idx) => {
                const linkedAccount = m.ledgerAccounts.find((a) => a.id === charge.ledgerAccountId);
                const isEditingLedger = m.editingChargeLedger === charge.id;
                const isEditingAmount = m.editingChargeAmount === charge.id;
                const canEditAmount = m.canChange && v.isFinalized && !!charge.voucherId;
                return (
                  <div key={charge.id} className="space-y-1" data-testid={`row-charge-${idx}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm">{charge.name}</span>
                      {isEditingAmount ? (
                        <div className="flex items-center gap-1 print:hidden">
                          <NumericInput
                            className="h-7 w-28 text-xs text-end font-mono"
                            value={m.chargeAmountInput}
                            onChange={(e) => m.setChargeAmountInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                const val = parseFloat(m.chargeAmountInput);
                                if (!isNaN(val) && val >= 0)
                                  m.updateChargeAmountMutation.mutate({ chargeId: charge.id, amount: val });
                              }
                              if (e.key === "Escape") {
                                m.setEditingChargeAmount(null);
                                m.setChargeAmountInput("");
                              }
                            }}
                            autoFocus
                            {...labelled("Amount", `input-charge-amount-${charge.id}`)}
                          />
                          <Button
                            size="sm"
                            variant="default"
                            className="h-7 text-xs px-2"
                            disabled={m.updateChargeAmountMutation.isPending}
                            onClick={() => {
                              const val = parseFloat(m.chargeAmountInput);
                              if (!isNaN(val) && val >= 0)
                                m.updateChargeAmountMutation.mutate({ chargeId: charge.id, amount: val });
                            }}
                            data-testid={`button-save-charge-amount-${charge.id}`}
                          >
                            Save
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs px-2"
                            onClick={() => {
                              m.setEditingChargeAmount(null);
                              m.setChargeAmountInput("");
                            }}
                            data-testid={`button-cancel-charge-amount-${charge.id}`}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-sm" data-testid={`text-charge-amount-${charge.id}`}>
                            {formatNumber(Number(charge.amount || 0), {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                          {canEditAmount && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 print:hidden"
                              onClick={() => {
                                m.setEditingChargeAmount(charge.id);
                                m.setChargeAmountInput(charge.amount);
                              }}
                              {...labelled("Edit", `button-edit-charge-amount-${charge.id}`)}
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                          )}
                          {v.isFinalized && m.canChange && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 print:hidden text-destructive"
                              aria-label={`Delete charge: ${charge.name}`}
                              title="Delete charge"
                              disabled={m.deleteChargeMutation.isPending}
                              onClick={voidAsync(async () => {
                                if (
                                  await confirmAction({
                                    title: "Delete charge?",
                                    description:
                                      "This removes the charge and adjusts the linked accounting entries. The invoice stays finalized.",
                                    confirmText: "Delete charge",
                                    tone: "destructive",
                                    details: [
                                      { label: "Charge", value: charge.name },
                                      { label: "Amount", value: charge.amount },
                                    ],
                                  })
                                )
                                  m.deleteChargeMutation.mutate(charge.id);
                              })}
                              data-testid={`button-delete-charge-${charge.id}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                    {isEditingLedger ? (
                      <div className="flex items-center gap-2 print:hidden">
                        <UnifiedAccountPicker
                          options={postingAccounts.map((account) => ({
                            value: String(account.id),
                            name: account.name,
                          }))}
                          value={String(charge.ledgerAccountId ?? "")}
                          selectedFallbackName={
                            m.ledgerAccounts.find((account) => account.id === charge.ledgerAccountId)?.name
                          }
                          onChange={(val) =>
                            m.updateChargeLedgerMutation.mutate({
                              chargeId: charge.id,
                              ledgerAccountId: val ? parseInt(val) : null,
                            })
                          }
                          placeholder={"Select ledger account..."}
                          testId={`select-charge-ledger-${charge.id}`}
                          className={"h-8 text-xs flex-1"}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => m.setEditingChargeLedger(null)}
                          data-testid={`button-cancel-charge-ledger-${charge.id}`}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 print:hidden">
                        {linkedAccount ? (
                          <Badge variant="secondary" className="text-xs">
                            {linkedAccount.name}
                          </Badge>
                        ) : (
                          <span className="text-xs text-warning-soft-foreground font-medium">
                            No ledger account — not posted
                          </span>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 text-xs px-2"
                          onClick={() => m.setEditingChargeLedger(charge.id)}
                          disabled={!m.canChange}
                          title={m.recordChanges.reason ?? undefined}
                          data-testid={`button-edit-charge-ledger-${charge.id}`}
                        >
                          <Pencil className="h-3 w-3 me-1" />
                          Link
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {v.postedDispatchCharges.length > 0 && (
              <div className="mt-3 space-y-2 border-t pt-3" data-testid="posted-dispatch-charges">
                <p className="text-sm font-medium">Posted dispatch charges</p>
                {v.postedDispatchCharges.map((charge) => (
                  <div key={charge.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {charge.name} <span className="text-muted-foreground">(Trip {charge.dispatchNumber})</span>
                    </span>
                    <span className="font-mono">
                      {formatNumber(Number(charge.amount), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {v.isFinalized && m.canChange && <FactoryInvoiceAddChargeSection m={m} postingAccounts={postingAccounts} />}
          </Card>
        )}
    </>
  );
}
