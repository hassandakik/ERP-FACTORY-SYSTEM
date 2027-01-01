import { ErrorText } from "@/components/error-help/ErrorText";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { ViewUsd } from "@/components/ViewUsd";
import type { MaterialRow, OptimizeSuggestion, BaleProduct, Supplier } from "./FactoryMixOptimizerTypes";
import { labelled } from "../shared/factoryA11yProps";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

export default function FactoryMixOptimizer() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  // The server refuses this POST for read-only roles, so the button explains why instead of failing.
  const recordChanges = useExistingRecordChangeAccess();
  const [targetProduct, setTargetProduct] = useState("");
  const [desiredMargin, setDesiredMargin] = useState(20);
  const [materials, setMaterials] = useState<MaterialRow[]>([{ supplierId: "", kgAvailable: 0, costPerKg: 0 }]);
  useEffect(() => {
    setTargetProduct("");
    setMaterials([{ supplierId: "", kgAvailable: 0, costPerKg: 0 }]);
  }, [selectedCompany?.id]);

  const productsQuery = useQuery<BaleProduct[]>({
    queryKey: companyQueryKey("/api/factory/bale-products?profile=picker", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const suppliersQuery = useQuery<Supplier[]>({
    queryKey: companyQueryKey(API.factory.suppliers.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const optimizeMutation = useSaveAction<OptimizeSuggestion[]>({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const request = { targetProduct, desiredMargin, materials };
      const res = await factoryApiRequest("POST", "/api/factory/mix/optimize", request);
      const data = await res.json();
      return data.suggestions || [];
    },
    // The page shows the reason in place of the results.
    errorTitle: shownOnScreen,
  });

  function addMaterial() {
    setMaterials((prev) => [...prev, { supplierId: "", kgAvailable: 0, costPerKg: 0 }]);
  }

  function removeMaterial(index: number) {
    setMaterials((prev) => prev.filter((_, i) => i !== index));
  }

  function updateMaterial(index: number, field: keyof MaterialRow, value: string | number) {
    setMaterials((prev) => prev.map((m, i) => (i === index ? { ...m, [field]: value } : m)));
  }

  function handleOptimize() {
    optimizeMutation.mutate();
  }

  return (
    <div className="space-y-6">
      <div>
        <PageHeader
          title={t("factory-production.mixOptimizer")}
          subtitle={t("factory-production.whatIfCalculatorFor")}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("factory-production.optimizationParameters")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="target-product">{t("factory-production.targetProduct")}</Label>
              {productsQuery.isLoading ? (
                <div className="flex items-center gap-2" data-testid="loading-products">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">{t("factory-production.loadingProducts")}</span>
                </div>
              ) : (
                <Select value={targetProduct} onValueChange={setTargetProduct} data-testid="select-target-product">
                  <SelectTrigger {...labelled(t("factory-production.targetProduct"), "select-trigger-target-product")}>
                    <SelectValue placeholder={t("factory-production.selectAProduct")} />
                  </SelectTrigger>
                  <SelectContent>
                    {(productsQuery.data || []).map((product) => (
                      <SelectItem
                        key={product.id}
                        value={String(product.id)}
                        data-testid={`select-item-product-${product.id}`}
                      >
                        {product.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="desired-margin">{t("factory-production.desiredMargin")}</Label>
              <NumericInput
                id="desired-margin"
                value={desiredMargin}
                onChange={(e) => setDesiredMargin(Number(e.target.value))}
                data-testid="input-desired-margin"
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <Label className="text-base font-semibold">{t("factory-production.availableMaterials")}</Label>
              <Button onClick={addMaterial} size="sm" data-testid="button-add-material">
                <Plus className="me-1 h-4 w-4" />
                {t("factory-production.addMaterial")}
              </Button>
            </div>

            {suppliersQuery.isLoading ? (
              <div className="flex items-center justify-center py-8" data-testid="loading-suppliers">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                <span className="ms-2 text-muted-foreground">{t("factory-production.loadingSuppliers")}</span>
              </div>
            ) : (
              <div className="space-y-3">
                {materials.map((mat, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end"
                    data-testid={`row-material-${idx}`}
                  >
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{t("factory-production.supplier")}</Label>
                      <Select value={mat.supplierId} onValueChange={(val) => updateMaterial(idx, "supplierId", val)}>
                        <SelectTrigger
                          {...labelled(t("factory-production.supplier"), `select-trigger-supplier-${idx}`)}
                        >
                          <SelectValue placeholder={t("factory-production.selectSupplier")} />
                        </SelectTrigger>
                        <SelectContent>
                          {(suppliersQuery.data || []).map((supplier) => (
                            <SelectItem
                              key={supplier.id}
                              value={String(supplier.id)}
                              data-testid={`select-item-supplier-${supplier.id}`}
                            >
                              {supplier.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{t("factory-production.kgAvailable")}</Label>
                      <NumericInput
                        value={mat.kgAvailable}
                        onChange={(e) => updateMaterial(idx, "kgAvailable", Number(e.target.value))}
                        {...labelled(t("factory-production.kgAvailable"), `input-kg-available-${idx}`)}
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{t("factory-production.costPerKg")}</Label>
                      <NumericInput
                        value={mat.costPerKg}
                        onChange={(e) => updateMaterial(idx, "costPerKg", Number(e.target.value))}
                        {...labelled(t("factory-production.costPerKg"), `input-cost-per-kg-${idx}`)}
                      />
                    </div>

                    <Button
                      variant="destructive"
                      size="icon"
                      onClick={() => removeMaterial(idx)}
                      disabled={materials.length <= 1}
                      {...labelled(t("factory-production.remove"), `button-remove-material-${idx}`)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Button
            onClick={handleOptimize}
            disabled={!targetProduct || !recordChanges.allowed}
            isLoading={optimizeMutation.isPending && t("factory-production.optimize")}
            title={recordChanges.reason ?? undefined}
            data-testid="button-optimize"
          >
            {t("factory-production.optimize")}
          </Button>
        </CardContent>
      </Card>

      {optimizeMutation.isPending && (
        <div className="flex items-center justify-center py-12" data-testid="loading-spinner">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          <span className="ms-2 text-muted-foreground">{t("factory-production.calculatingOptimalMix")}</span>
        </div>
      )}

      {optimizeMutation.isSuccess && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold" data-testid="text-results-title">
            {t("factory-production.optimizationResults")}
          </h2>

          {!Array.isArray(optimizeMutation.data) || optimizeMutation.data.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center">
                <p className="text-muted-foreground" data-testid="text-no-suggestions">
                  {t("factory-production.noHistoricalDataAvailable")}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(Array.isArray(optimizeMutation.data) ? optimizeMutation.data : []).map((suggestion, idx) => (
                <Card key={idx} data-testid={`card-suggestion-${idx}`}>
                  <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                    <CardTitle className="text-base">
                      {tNode("factory-production.suggestion", { value: idx + 1 })}
                    </CardTitle>
                    <Badge variant="outline" data-testid={`badge-waste-${idx}`}>
                      {tNode("factory-production.waste", {
                        historicalWastePercent: suggestion.historicalWastePercent?.toFixed(1) ?? "—",
                      })}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div>
                      <Label className="text-xs text-muted-foreground">{t("factory-production.sources")}</Label>
                      <SourceSection suggestion={suggestion} idx={idx} />
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2 border-t">
                      <div>
                        <p className="text-xs text-muted-foreground">{t("factory-production.expectedCostBale")}</p>
                        <p className="font-mono font-medium" data-testid={`text-cost-${idx}`}>
                          <ViewUsd value={suggestion.expectedCostPerBale} />
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">{t("factory-production.expectedProfit")}</p>
                        <p
                          className="font-mono font-medium text-success-soft-foreground"
                          data-testid={`text-profit-${idx}`}
                        >
                          <ViewUsd value={suggestion.expectedProfit} />
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {optimizeMutation.isError && (
        <Card>
          <CardContent className="py-8 text-center">
            <ErrorText className="text-destructive-soft-foreground" data-testid="text-error">
              {optimizeMutation.error?.message || t("factory-production.failedToOptimizeMix")}
            </ErrorText>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function SourceSection({ suggestion, idx }: { suggestion: OptimizeSuggestion; idx: number }) {
  return (
    <ul className="mt-1 space-y-1">
      {suggestion.sources.map((source, sIdx) => (
        <li
          key={sIdx}
          className="flex items-center justify-between gap-2 text-sm"
          data-testid={`text-source-${idx}-${sIdx}`}
        >
          <span>{source.supplier}</span>
          <Badge variant="secondary" className="font-mono">
            {(source.kgPerBale ?? source.kgRatio).toFixed(1)} KG
          </Badge>
        </li>
      ))}
    </ul>
  );
}
