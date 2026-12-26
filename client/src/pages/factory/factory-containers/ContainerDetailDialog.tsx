import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useQuery } from "@tanstack/react-query";
import { Container, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { factoryApiRequest } from "@/lib/factoryApi";
import { formatNumber } from "@/lib/formatNumber";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getContainerStatusLabel } from "./otwHelpers";
import type { ContainerWithSupplier } from "./otwHelpers";
import type { ApiListRow } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

interface ContainerOtherChargeRow {
  id: number;
  amount: string | null;
  currencyCode: string | null;
  ledgerAccountId: number | null;
  description: string | null;
}

interface ContainerDetailDialogProps {
  container: ContainerWithSupplier | null;
  suppliers:
    | NoInfer<
        {
          address: string | null;
          id: number;
          name: string;
          email: string | null;
          createdAt: Date;
          companyId: number;
          phone: string | null;
          notes: string | null;
          updatedAt: Date;
          parentId: number | null;
          openingBalance: string;
          isActive: boolean;
          contactPerson: string | null;
          linkedSupplierId: number | null;
          supplierCategoryId: number | null;
          isBroker: boolean;
          currentRawMaterialCostPerKgUsd: string | null;
        }[]
      >
    | undefined;
  ledgerAccounts: ApiListRow[];
  onClose: () => void;
  onEdit: (c: ContainerWithSupplier) => void;
}

export function ContainerDetailDialog({
  container,
  suppliers,
  ledgerAccounts,
  onClose,
  onEdit,
}: ContainerDetailDialogProps) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const recordChanges = useExistingRecordChangeAccess();
  const { data: viewContainerCharges = [] } = useQuery<ContainerOtherChargeRow[]>({
    queryKey: [API.factory.containers.path, container?.id, "other-charges"],
    queryFn: async () => {
      if (!container) return [];
      const res = await factoryApiRequest("GET", `/api/factory/containers/${container.id}/other-charges`);
      return res.ok ? res.json() : [];
    },
    enabled: !!container,
  });

  if (!container) return null;

  const vc = container;
  const { ccy, totalKg, ratePerKg, baseValue, freightAmt, freightCcy, commAmt, commCcy } = chargeAmounts();
  function chargeAmounts() {
    const ccy = vc.currencyCode || "USD";
    const totalKg = parseFloat(vc.totalKg || "0");
    const ratePerKg = parseFloat(vc.ratePerKg || "0");
    const baseValue = totalKg * ratePerKg;
    const freightAmt = parseFloat(vc.freight || "0");
    const freightCcy = vc.freightCurrencyCode || ccy;
    const commAmt = parseFloat(vc.commissionAmount || "0");
    const commCcy = vc.commissionCurrencyCode || "USD";
    return { ccy, totalKg, ratePerKg, baseValue, freightAmt, freightCcy, commAmt, commCcy };
  }
  const brokerSupId = vc.commissionSupplierId;
  const brokerName = brokerSupId ? (suppliers?.find((s) => s.id === brokerSupId)?.name ?? null) : null;
  function accountName(id: number | null | undefined) {
    return id
      ? (ledgerAccounts.find((account) => account.id === id)?.name ??
          factoryContainersText("factory-containers.account3", { id }))
      : null;
  }
  const freightAccName = accountName(vc.freightAccountId);
  const commAccName = accountName(vc.commissionAccountId);
  const legacyOtherAmt = parseFloat(vc.otherCharges || "0");
  const legacyOtherAccName = accountName(vc.otherChargesAccountId);
  const fxRate = parseFloat(vc.fxRateToUsd || "1");

  function renderOtherCharges() {
    return (
      (legacyOtherAmt > 0 || viewContainerCharges.length > 0) && (
        <>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {t("factory-containers.otherCharges")}
            </p>
            <div className="space-y-2">
              {legacyOtherAmt > 0 && (
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">{t("factory-containers.otherChargesLegacy")}</span>
                  <span className="font-mono text-end">
                    {ccy} {formatNumber(legacyOtherAmt)}
                  </span>
                  {legacyOtherAccName && (
                    <>
                      <span className="text-muted-foreground">{uiLabel("account")}</span>
                      <span className="text-end truncate">{legacyOtherAccName}</span>
                    </>
                  )}
                </div>
              )}
              {viewContainerCharges.map((ch) => {
                const accName = accountName(ch.ledgerAccountId);
                return (
                  <div key={ch.id} className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <span className="text-muted-foreground">{ch.description || t("factory-containers.charge")}</span>
                    <span className="font-mono text-end">
                      {ch.currencyCode || ccy} {formatNumber(parseFloat(ch.amount || "0"))}
                    </span>
                    {accName && (
                      <>
                        <span className="text-muted-foreground ps-3">{t("factory-containers.account")}</span>
                        <span className="text-end truncate text-xs text-muted-foreground">{accName}</span>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <Separator />
        </>
      )
    );
  }
  return (
    <Dialog
      open={!!container}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <ArrivedDialogHeader container={container} />

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {t("factory-containers.goods")}
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <span className="text-muted-foreground">{t("factory-containers.weight")}</span>
              <span className="font-mono text-end">
                {tNode("factory-containers.kg", { totalKg: formatNumber(totalKg) })}
              </span>
              <span className="text-muted-foreground">{uiLabel("rate")}</span>
              <span className="font-mono text-end">
                {tNode("factory-containers.kg2", { ccy, ratePerKg: formatNumber(ratePerKg) })}
              </span>
              {ccy !== "USD" && fxRate !== 1 && (
                <>
                  <span className="text-muted-foreground">{t("factory-containers.fxRate")}</span>
                  <span className="font-mono text-end">
                    1 {ccy} = {fxRate} USD
                  </span>
                </>
              )}
              <span className="text-muted-foreground font-medium">{t("factory-containers.baseValue")}</span>
              <span className="font-mono font-semibold text-end">
                {ccy} {formatNumber(baseValue)}
              </span>
            </div>
          </div>
          <Separator />
          {freightAmt > 0 && (
            <>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {t("factory-containers.freight")}
                </p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">{uiLabel("amount")}</span>
                  <span className="font-mono text-end">
                    {freightCcy} {formatNumber(freightAmt)}
                  </span>
                  {freightAccName && (
                    <>
                      <span className="text-muted-foreground">{uiLabel("account")}</span>
                      <span className="text-end truncate">{freightAccName}</span>
                    </>
                  )}
                </div>
              </div>
              <Separator />
            </>
          )}
          {renderOtherCharges()}
          {commAmt > 0 && (
            <ContainerCommissionDetails
              commAmt={commAmt}
              commCcy={commCcy}
              brokerName={brokerName}
              commAccName={commAccName}
              notes={vc.commissionNotes}
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {uiLabel("close")}
          </Button>
          <Button
            variant="ghost"
            disabled={!recordChanges.allowed}
            title={recordChanges.reason ?? undefined}
            onClick={() => {
              onClose();
              onEdit(container);
            }}
          >
            <Pencil className="h-4 w-4 me-2" />
            {t("factory-containers.edit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ContainerCommissionDetails({
  commAmt,
  commCcy,
  brokerName,
  commAccName,
  notes,
}: {
  commAmt: number;
  commCcy: string;
  brokerName: string | null;
  commAccName: string | null;
  notes: ContainerWithSupplier["commissionNotes"];
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{uiLabel("commission")}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <span className="text-muted-foreground">{uiLabel("amount")}</span>
        <span className="font-mono text-end">
          {commCcy} {formatNumber(commAmt)}
        </span>
        {brokerName && (
          <>
            <span className="text-muted-foreground">{t("factory-containers.broker")}</span>
            <span className="text-end">{brokerName}</span>
          </>
        )}
        {commAccName && (
          <>
            <span className="text-muted-foreground">{uiLabel("account")}</span>
            <span className="text-end truncate">{commAccName}</span>
          </>
        )}
        {notes && (
          <>
            <span className="text-muted-foreground">{uiLabel("notes")}</span>
            <span className="text-end">{notes}</span>
          </>
        )}
      </div>
    </div>
  );
}

function ArrivedDialogHeader({ container }: { container: NonNullable<ContainerDetailDialogProps["container"]> }) {
  const { tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2 font-mono">
        <Container className="h-5 w-5" />
        {container.containerNumber}
      </DialogTitle>
      <DialogDescription className="flex items-center gap-2 pt-1">
        <Badge variant={container.status === "OFFLOADED" ? "default" : "secondary"}>
          {getContainerStatusLabel(container.status)}
        </Badge>
        {container.supplierName && <span className="text-muted-foreground">{container.supplierName}</span>}
        {container.arrivalDate && (
          <span className="text-muted-foreground">
            {tNode("factory-containers.arrived", { arrivalDate: container.arrivalDate })}
          </span>
        )}
      </DialogDescription>
    </DialogHeader>
  );
}
