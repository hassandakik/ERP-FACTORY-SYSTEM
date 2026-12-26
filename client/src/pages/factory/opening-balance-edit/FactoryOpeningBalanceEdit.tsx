import { ErrorState } from "@/components/ui/page-state";
import { ArrowLeft, Save, Trash2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/formatNumber";
import { useFactoryOpeningBalanceEditState } from "./useFactoryOpeningBalanceEditState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

const CURRENCIES = ["USD", "EUR", "GBP", "AED", "KWD", "SAR", "OMR", "BHD", "QAR", "JOD"];

export default function FactoryOpeningBalanceEdit() {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const {
    navigate,
    form,
    setDeleteDialogOpen,
    deleteDialogOpen,
    isLoading,
    record,
    suppliers,
    updateMutation,
    deleteMutation,
    handleFieldChange,
    loadFailed,
    refetch,
  } = useFactoryOpeningBalanceEditState();

  if (isLoading) {
    return (
      <div className="space-y-4 max-w-2xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!record) {
    return <OpeningBalanceMissing loadFailed={loadFailed} refetch={refetch} navigate={navigate} />;
  }

  const usedKg = parseFloat(record.usedKg) || 0;
  const receivedKg = parseFloat(form.receivedKg) || 0;
  const remainingKg = receivedKg - usedKg;

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div className="flex items-center gap-3">
        <BackToRawStockButton navigate={navigate} />
        <div>
          <PageHeader title={t("factory-containers.factoryOpeningBalance")} />
          <p className="text-sm text-muted-foreground">{record.containerNumber}</p>
        </div>
        <Badge variant="secondary" className="ms-auto">
          {t("factory-containers.openingBalance")}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("factory-containers.editRecord")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t("factory-containers.supplier")}</Label>
            <Select
              value={form.supplierId}
              onValueChange={(val) => {
                if (val === "__manual__") {
                  handleFieldChange("supplierId", "");
                } else {
                  const sup = suppliers?.find((s) => s.id.toString() === val);
                  handleFieldChange("supplierId", val);
                  if (sup) handleFieldChange("supplierName", sup.name);
                }
              }}
            >
              <SelectTrigger aria-label={t("factory-containers.supplier")} data-testid="select-supplier">
                <SelectValue placeholder={t("factory-containers.selectSupplier2")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__manual__">{t("factory-containers.enterManuallyBelow")}</SelectItem>
                {suppliers?.map((s) => (
                  <SelectItem key={s.id} value={s.id.toString()}>
                    {s.name}
                    {s.parentId ? ` ${t("factory-containers.sub")}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!form.supplierId && (
              <Input
                aria-label={t("factory-containers.supplierName")}
                placeholder={t("factory-containers.customSupplierNameE")}
                value={form.supplierName}
                onChange={(e) => handleFieldChange("supplierName", e.target.value)}
                data-testid="input-supplier-name"
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="opening-received-kg">{t("factory-containers.receivedKg2")}</Label>
              <NumericInput
                id="opening-received-kg"
                step="0.001"
                value={form.receivedKg}
                onChange={(e) => handleFieldChange("receivedKg", e.target.value)}
                data-testid="input-received-kg"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="opening-used-kg">{t("factory-containers.usedKg2")}</Label>
              <Input
                id="opening-used-kg"
                value={formatNumber(parseFloat(record.usedKg))}
                readOnly
                className="bg-muted"
                data-testid="text-used-kg"
              />
            </div>
          </div>

          <div className="p-3 rounded-md bg-muted">
            <p className="text-sm text-muted-foreground">{t("factory-containers.remainingKg")}</p>
            <p className="text-lg font-bold font-mono" data-testid="text-remaining-kg">
              {formatNumber(remainingKg < 0 ? 0 : remainingKg)}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>{t("factory-containers.currency")}</Label>
              <Select value={form.currencyCode} onValueChange={(v) => handleFieldChange("currencyCode", v)}>
                <SelectTrigger aria-label={t("factory-containers.currency")} data-testid="select-currency">
                  <SelectValue />
                </SelectTrigger>
                <CurrencyOptions />
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="opening-cost-per-kg">
                {tNode("factory-containers.costKg", { currencyCode: form.currencyCode })}
              </Label>
              <NumericInput
                id="opening-cost-per-kg"
                step="0.0001"
                value={form.costPerKg}
                onChange={(e) => handleFieldChange("costPerKg", e.target.value)}
                data-testid="input-cost-per-kg"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="opening-fx-rate">{t("factory-containers.fxRateToUsd")}</Label>
              <NumericInput
                id="opening-fx-rate"
                step="0.0001"
                value={form.fxRateToUsd}
                onChange={(e) => handleFieldChange("fxRateToUsd", e.target.value)}
                disabled={form.currencyCode === "USD"}
                data-testid="input-fx-rate"
              />
            </div>
          </div>

          {form.currencyCode !== "USD" && (
            <p className="text-sm text-muted-foreground">
              {tNode("factory-containers.costInUsd", {
                value: (
                  <span className="font-mono">
                    ${(parseFloat(form.costPerKg || "0") * parseFloat(form.fxRateToUsd || "1")).toFixed(4)}/kg
                  </span>
                ),
              })}
            </p>
          )}

          <div className="space-y-2">
            <Label htmlFor="opening-notes">{t("factory-containers.notes")}</Label>
            <Textarea
              id="opening-notes"
              value={form.notes}
              onChange={(e) => handleFieldChange("notes", e.target.value)}
              placeholder={t("factory-containers.optionalNotes")}
              data-testid="input-notes"
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-2">
        <Button variant="destructive" onClick={() => setDeleteDialogOpen(true)} data-testid="button-delete">
          <Trash2 className="h-4 w-4 me-2" />
          {t("factory-containers.delete")}
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate("/factory/raw-materials")} data-testid="button-cancel">
            {t("factory-containers.cancel")}
          </Button>
          <Button onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending} data-testid="button-save">
            <Save className="h-4 w-4 me-2" />
            {updateMutation.isPending ? t("factory-containers.saving2") : t("factory-containers.saveChanges")}
          </Button>
        </div>
      </div>

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              {t("factory-containers.deleteOpeningBalance")}
            </DialogTitle>
            <DialogDescription>
              {tNode("factory-containers.thisWillPermanentlyRemove", {
                containerNumber: <span className="font-semibold">{record.containerNumber}</span>,
              })}
            </DialogDescription>
          </DialogHeader>
          <DeletionConsequences />
          <DialogFooter className="gap-2 flex-wrap">
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)} data-testid="button-delete-cancel">
              {t("factory-containers.cancel")}
            </Button>
            <DeletingButton deleteMutation={deleteMutation} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeletingButton({
  deleteMutation,
}: {
  deleteMutation: ReturnType<typeof useFactoryOpeningBalanceEditState>["deleteMutation"];
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Button
      variant="destructive"
      onClick={() => deleteMutation.mutate()}
      disabled={deleteMutation.isPending}
      data-testid="button-delete-confirm"
    >
      {deleteMutation.isPending ? t("factory-containers.deleting") : t("factory-containers.yesDelete")}
    </Button>
  );
}

function CurrencyOptions() {
  return (
    <SelectContent>
      {CURRENCIES.map((c) => (
        <SelectItem key={c} value={c}>
          {c}
        </SelectItem>
      ))}
    </SelectContent>
  );
}

function DeletionConsequences() {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="rounded-md bg-muted p-3 text-sm space-y-1">
      <p className="font-medium">{t("factory-containers.whatHappens")}</p>
      <p>{t("factory-containers.theOpeningBalanceEntry")}</p>
      <p>{t("factory-containers.anyBalesLinkedThrough")}</p>
      <p>{t("factory-containers.rawStockLinkageWill")}</p>
    </div>
  );
}

function BackToRawStockButton({ navigate }: { navigate: (path: string) => void }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Button
      aria-label={t("factory-containers.back")}
      variant="ghost"
      size="icon"
      onClick={() => navigate("/factory/raw-materials")}
      data-testid="button-back"
    >
      <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
    </Button>
  );
}

function OpeningBalanceMissing({
  loadFailed,
  refetch,
  navigate,
}: {
  loadFailed: boolean;
  refetch: () => unknown;
  navigate: (path: string) => void;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="max-w-2xl mx-auto text-center py-12">
      <AlertTriangle className="mx-auto h-10 w-10 text-muted-foreground mb-4" />
      {loadFailed ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-containers.tryAgain")} />
      ) : (
        <p className="text-lg font-semibold">{t("factory-containers.recordNotFound")}</p>
      )}
      <Button className="mt-4" variant="outline" onClick={() => navigate("/factory/raw-materials")}>
        <ArrowLeft className="h-4 w-4 me-2 rtl:-scale-x-100" />
        {t("factory-containers.backToRawMaterials")}
      </Button>
    </div>
  );
}
