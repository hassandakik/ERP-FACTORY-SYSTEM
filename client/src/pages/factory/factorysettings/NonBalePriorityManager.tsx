import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { factoryApiRequest } from "@/lib/factoryApi";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";
import { DoubleStickerColorSelection, type LabelColorOption } from "./DoubleStickerColorSelection";
import type { DoubleStickerColor } from "@shared/doubleStickerSelection";
import {
  MaxWeightField,
  MinWeightField,
  SelectionBulkActions,
  SelectionItemsList,
  SelectionModeButtons,
  type SelectionMode,
  type SelectionProduct,
} from "./NonBaleSelectionParts";
import { useSelectionView } from "./useNonBaleSelectionView";

type Selection = {
  selectedIds: number[];
  doubleStickerIds?: number[];
  doubleStickerColorSlugs?: DoubleStickerColor[];
  labelColors?: LabelColorOption[];
  products: SelectionProduct[];
  canEdit: boolean;
};
const URL = "/api/factory/non-bale-priority-items";

export function NonBalePriorityManager() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id ?? null;
  return <CompanySelectionManager key={companyId ?? "none"} companyId={companyId} />;
}

function CompanySelectionManager({ companyId }: { companyId: number | null }) {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const { toast } = useToast();
  const [mode, setMode] = useState<SelectionMode>("priority");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [minKg, setMinKg] = useState("");
  const [maxKg, setMaxKg] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [selectedColors, setSelectedColors] = useState<DoubleStickerColor[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const { data, isPending, isError, refetch } = useQuery<Selection>({
    queryKey: companyQueryKey(URL, companyId),
    queryFn: async () => {
      const response = await factoryApiRequest("GET", URL);
      return response.json();
    },
    enabled: open && companyId !== null,
    refetchOnWindowFocus: false,
  });
  const isDouble = mode === "doubleSticker";
  useEffect(() => {
    if (!data || dirty) return;
    const ids = isDouble ? (data.doubleStickerIds ?? []) : data.selectedIds;
    const available = new Set(data.products.map((product) => product.id));
    setSelected(isDouble ? ids.filter((id) => available.has(id)) : ids);
    const colors = new Set(data.labelColors?.map((color) => color.slug) ?? []);
    setSelectedColors(
      isDouble ? (data.doubleStickerColorSlugs ?? []).filter((slug) => slug === null || colors.has(slug)) : []
    );
  }, [data, dirty, isDouble]);
  const { products, colorCounts, rules, qualifyingCount, filtered } = useSelectionView(data, {
    selected,
    selectedColors,
    search,
    minKg,
    maxKg,
  });
  const change = (ids: number[]) => {
    setSelected([...new Set(ids)]);
    setDirty(true);
  };

  const canEdit = Boolean(data?.canEdit && !isError && !isPending && !saving);
  const onOpenChange = (nextOpen: boolean) => {
    if (saving) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      setDirty(false);
      setMode("priority");
      setSearch("");
      setMinKg("");
      setMaxKg("");
    }
  };

  return (
    <>
      <ManageNonBalePriorityButton setOpen={setOpen} />
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <PriorityDialogHeader isDouble={isDouble} />
          <SelectionModeButtons isDouble={isDouble} disabled={dirty || saving} setMode={setMode} />
          {isDouble && data && !isError && (
            <>
              <DoubleStickerColorSelection
                colors={data.labelColors ?? []}
                selected={selectedColors}
                counts={colorCounts}
                canEdit={canEdit}
                onChange={(colors) => {
                  setSelectedColors(colors);
                  setDirty(true);
                }}
              />
              <p className="text-sm font-medium">
                {tNode("factory-setup.doubleStickerEligibleCount", { count: qualifyingCount })}
              </p>
              <h3 className="text-sm font-medium">{t("factory-setup.doubleStickerByItem")}</h3>
            </>
          )}
          <div className="grid gap-2 sm:grid-cols-3">
            <Input
              aria-label={t("factory-setup.searchNameOrCode")}
              placeholder={t("factory-setup.searchNameOrCode")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <MinWeightField minKg={minKg} setMinKg={setMinKg} />
            <MaxWeightField maxKg={maxKg} setMaxKg={setMaxKg} />
          </div>
          <SelectionBulkActions
            isDouble={isDouble}
            canEdit={canEdit}
            selected={selected}
            products={products}
            filtered={filtered}
            onChange={change}
          />
          {isPending ? (
            <p>{t("factory-setup.loadingItems")}</p>
          ) : isError ? (
            <Button onClick={() => void refetch()}>{t("factory-setup.retry")}</Button>
          ) : (
            <SelectionItemsList
              isDouble={isDouble}
              canEdit={canEdit}
              selected={selected}
              filtered={filtered}
              rules={rules}
              labelColors={data?.labelColors}
              onChange={change}
            />
          )}
          <DialogFooter>
            <Button
              disabled={!dirty || !canEdit}
              onClick={voidAsync(async () => {
                setSaving(true);
                try {
                  await factoryApiRequest(
                    "PUT",
                    URL,
                    isDouble
                      ? { doubleStickerIds: selected, doubleStickerColorSlugs: selectedColors }
                      : { selectedIds: selected }
                  );
                  await refetch();
                  setDirty(false);
                  toast({
                    title: t(isDouble ? "factory-setup.doubleStickerItemsSaved" : "factory-setup.nonBaleItemsSaved"),
                  });
                } catch (error) {
                  saveErrorToast(toast, {
                    title: t(isDouble ? "factory-setup.unableToSaveDoubleSticker" : "factory-setup.unableToSaveNon"),
                  })(error instanceof Error ? error : new Error(String(error)));
                } finally {
                  setSaving(false);
                }
              })}
            >
              {saving ? t("factory-setup.saving") : t("factory-setup.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PriorityDialogHeader({ isDouble }: { isDouble: boolean }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <DialogHeader>
      <DialogTitle>
        {t(isDouble ? "factory-setup.doubleStickerPrinting" : "factory-setup.nonBalePriorityItems")}
      </DialogTitle>
      <DialogDescription>
        {t(isDouble ? "factory-setup.doubleStickerSelectionDescription" : "factory-setup.permanentSavedExclusionsFrom")}
      </DialogDescription>
    </DialogHeader>
  );
}

function ManageNonBalePriorityButton({ setOpen }: { setOpen: Dispatch<SetStateAction<boolean>> }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      className="h-auto max-w-full whitespace-normal text-center"
      onClick={() => setOpen(true)}
    >
      {t("factory-setup.manageNonBalePriority")}
    </Button>
  );
}
