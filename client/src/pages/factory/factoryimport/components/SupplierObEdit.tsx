import type { Dispatch, SetStateAction } from "react";
/**
 * SupplierObEdit — extracted sub-component.
 *
 * Extracted from FactoryImport.tsx during the Phase 4 god-file split.
 */
import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { factoryApiRequest } from "@/lib/factoryApi";
import { labelled } from "../../shared/factoryA11yProps";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

export function SupplierObEdit() {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [obValue, setObValue] = useState("");

  const { data: suppliers } = useQuery<{ id: number; name: string; openingBalance: string; parentId: number | null }[]>(
    {
      queryKey: ["/api/factory/suppliers/with-balances"],
      select: (data) =>
        data.map((s) => ({
          id: s.id,
          name: s.name,
          openingBalance: s.openingBalance || "0",
          parentId: s.parentId ?? null,
        })),
    }
  );

  const selectedSupplier = suppliers?.find((s) => s.id.toString() === selectedSupplierId);

  const updateMutation = useSaveAction({
    mutationFn: async () => {
      const res = await factoryApiRequest("PATCH", `/api/factory/suppliers/${selectedSupplierId}/opening-balance`, {
        openingBalance: obValue,
      });
      return res.json();
    },
    invalidate: [["/api/factory/suppliers/with-balances"]],
    success: {
      title: t("factory-containers.saved"),
      description: t("factory-containers.openingBalanceForUpdated", {
        name: String(selectedSupplier?.name),
        obValue: String(obValue),
      }),
    },
    onSaved: () => {
      setSelectedSupplierId("");
      setObValue("");
    },
    errorTitle: t("factory-containers.saveFailed"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t("factory-containers.editSupplierOpeningBalance")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("factory-containers.directlyOverwriteTheOpening")}</p>
      </CardHeader>
      <CardContent className="space-y-4 max-w-md">
        <div className="space-y-2">
          <Label>{t("factory-containers.supplier")}</Label>
          <Select
            value={selectedSupplierId}
            onValueChange={(val) => {
              setSelectedSupplierId(val);
              const sup = suppliers?.find((s) => s.id.toString() === val);
              if (sup) setObValue(sup.openingBalance);
            }}
          >
            <SelectTrigger {...labelled(t("factory-containers.supplier"), "select-ob-supplier")}>
              <SelectValue placeholder={t("factory-containers.selectSupplier")} />
            </SelectTrigger>
            <SelectContent>
              {suppliers?.map((s) => (
                <SelectItem key={s.id} value={s.id.toString()}>
                  {s.parentId ? "  └ " : ""}
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {selectedSupplier && (
          <>
            <div className="p-3 rounded-md bg-muted text-sm">
              {tNode("factory-containers.currentOpeningBalance", {
                openingBalance: <span className="font-mono font-medium">{selectedSupplier.openingBalance}</span>,
              })}
            </div>
            <div className="space-y-2">
              <Label>{t("factory-containers.newOpeningBalanceUsd")}</Label>
              <NewOpeningBalanceUsdSection obValue={obValue} setObValue={setObValue} />
            </div>
            <Button
              onClick={() => updateMutation.mutate()}
              disabled={updateMutation.isPending || !obValue}
              data-testid="button-ob-save"
            >
              {updateMutation.isPending ? t("factory-containers.saving2") : t("factory-containers.saveOpeningBalance")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function NewOpeningBalanceUsdSection({
  obValue,
  setObValue,
}: {
  obValue: string;
  setObValue: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <NumericInput
      step="0.01"
      value={obValue}
      onChange={(e) => setObValue(e.target.value)}
      {...labelled(t("factory-containers.newOpeningBalanceUsd"), "input-ob-new-value")}
    />
  );
}
