import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
// Extracted from ./FactoryInvoiceDetail.tsx
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useEscapeBack } from "@/hooks/use-escape-back";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";
import { FactoryInvoiceAddChargeSection } from "./FactoryInvoiceAddChargeSection";
import { FactoryInvoiceChargeRow, type PostingAccount } from "./FactoryInvoiceChargeRow";
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

/** Posting accounts for linking charges; Escape also closes an open charge-amount editor instead of only blurring it. */
function useChargesCardData(m: FactoryInvoiceDetailPageModel) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const cancel = () => {
    m.setEditingChargeAmount(null);
    m.setChargeAmountInput("");
  };
  useEscapeBack(m.editingChargeAmount !== null ? cancel : null, { priority: "layer" });
  const { selectedCompany } = useCompany();
  return useQuery<PostingAccount[]>({
    queryKey: [API.ledgerAccounts.pickerWithHidden.path, selectedCompany?.id],
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const response = await fetch(API.ledgerAccounts.pickerWithHidden.path, {
        credentials: "include",
      });
      if (!response.ok) throw new Error(t("factory-sales.unableToLoadPosting"));
      return response.json();
    },
  });
}

export function FactoryInvoiceChargesCard({ m, v }: { m: FactoryInvoiceDetailPageModel; v: FactoryInvoiceView }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { data: postingAccounts = [] } = useChargesCardData(m);
  return (
    <>
      {m.isAdmin &&
        !m.viewWithoutCharges &&
        (v.freightCharges.length > 0 || v.otherCharges.length > 0 || v.isFinalized) && (
          <Card className={`p-4 mb-6${m.hideExportSelling ? " print:hidden" : ""}`}>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
              <h3 className="font-semibold" data-testid="text-charges-header">
                {t("factory-sales.freightCharges")}
              </h3>
              {v.isFinalized && m.canChange && [...v.freightCharges, ...v.otherCharges].some((c) => !c.voucherId) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => m.relinkVouchersMutation.mutate()}
                  disabled={m.relinkVouchersMutation.isPending}
                  data-testid="button-relink-charge-vouchers"
                >
                  {m.relinkVouchersMutation.isPending
                    ? t("factory-sales.linking2")
                    : t("factory-sales.fixLedgerEntries")}
                </Button>
              )}
            </div>
            <div className="space-y-3">
              {[...v.freightCharges, ...v.otherCharges].map((charge, idx) => (
                <FactoryInvoiceChargeRow
                  key={charge.id}
                  m={m}
                  v={v}
                  charge={charge}
                  idx={idx}
                  postingAccounts={postingAccounts}
                />
              ))}
            </div>

            {v.postedDispatchCharges.length > 0 && (
              <div className="mt-3 space-y-2 border-t pt-3" data-testid="posted-dispatch-charges">
                <p className="text-sm font-medium">{t("factory-sales.postedDispatchCharges")}</p>
                {v.postedDispatchCharges.map((charge) => (
                  <div key={charge.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {charge.name}{" "}
                      <span className="text-muted-foreground">
                        {tNode("factory-sales.trip", { dispatchNumber: charge.dispatchNumber })}
                      </span>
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
