import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DollarSign, HandCoins, Calendar, User } from "lucide-react";
import type { ContainerDetailErpViewModel, ContainerErpView } from "./ContainerDetailErpViewModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

// Extracted from ./ContainerDetailErpView.tsx: sold-container card and linked receipt
// cost breakdown.
export function ContainerSoldCard({
  m,
  containerSale,
}: {
  m: ContainerDetailErpViewModel;
  containerSale: NonNullable<ContainerDetailErpViewModel["containerSale"]>;
}) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <Card className="border-success">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HandCoins className="h-5 w-5 text-success-soft-foreground" />
          {t("containers.containerSold")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm text-muted-foreground">{t("containers.sold")}</p>
            <p className="font-semibold" data-testid="text-sale-customer">
              {m.saleCustomer?.legalName || t("containers.unknownCustomer")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm text-muted-foreground">{t("containers.saleDate")}</p>
            <p className="font-semibold" data-testid="text-sale-date">
              {m.formatDisplayDate(containerSale.saleDate)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm text-muted-foreground">{t("containers.salePrice")}</p>
            <p className="font-semibold" data-testid="text-sale-price">
              {m.formatAmount(containerSale.containerCost)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm text-muted-foreground">{t("containers.commission")}</p>
            <p className="font-semibold" data-testid="text-sale-commission">
              {m.formatAmount(containerSale.commission)}
            </p>
          </div>
        </div>
        <div className="pt-2 border-t">
          <p className="text-sm text-muted-foreground">{t("containers.totalAmount")}</p>
          <p className="text-xl font-bold" data-testid="text-sale-total">
            {m.formatAmount(containerSale.totalAmount)}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function LinkedReceivedCostCard({
  m,
  v,
  received,
}: {
  m: ContainerDetailErpViewModel;
  v: ContainerErpView;
  received: NonNullable<NonNullable<ContainerDetailErpViewModel["linkedTrade"]>["received"]>;
}) {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  return (
    <div className="rounded-lg border p-3 space-y-1 text-sm">
      <div className="flex justify-between">
        <span>{t("containers.confirmedProperties")}</span>
        <span>{m.formatAmount(Number(received.landedCost ?? v.grandTotal))}</span>
      </div>
      <div className="flex justify-between">
        <span>{t("containers.localOffloadCharges")}</span>
        <span>{m.formatAmount(Number(received.localChargeTotal))}</span>
      </div>
      <div className="flex justify-between font-semibold">
        <span>{t("containers.receivedInventory")}</span>
        <span>{m.formatAmount(Number(received.landedCost ?? v.grandTotal) + Number(received.localChargeTotal))}</span>
      </div>
      {received.localChargeVoucherId && (
        <p className="text-muted-foreground">
          {tNode("containers.localChargesPosted", { localChargeVoucherId: received.localChargeVoucherId })}
        </p>
      )}
    </div>
  );
}
