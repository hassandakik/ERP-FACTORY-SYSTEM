import { useEffect, useState, type ComponentProps, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { factoryApiRequest } from "@/lib/factoryApi";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveErrorToast } from "@/lib/saveErrorToast";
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
import { useSelectionView, updateItemSelection } from "./useNonBaleSelectionView";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

type Selection = {
  selectedIds: number[];
  doubleStickerExcludedIds?: number[];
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

function useSavedSelection(companyId: number | null, open: boolean) {
  return useQuery<Selection>({
    queryKey: companyQueryKey(URL, companyId),
    queryFn: async () => {
      const response = await factoryApiRequest("GET", URL);
      return response.json();
    },
    enabled: open && companyId !== null,
    refetchOnWindowFocus: false,
  });
}

function savedChoices(data: Selection, isDouble: boolean) {
  if (!isDouble) return { selected: data.selectedIds, excluded: [], colors: [] };
  const available = new Set(data.products.map((product) => product.id));
  const active = (id: number) => available.has(id);
  const colors = new Set(data.labelColors?.map((color) => color.slug));
  return {
    selected: (data.doubleStickerIds ?? []).filter(active),
    excluded: (data.doubleStickerExcludedIds ?? []).filter(active),
    colors: (data.doubleStickerColorSlugs ?? []).filter((slug) => slug === null || colors.has(slug)),
  };
}

function useItemChoices(data: Selection | undefined, dirty: boolean, isDouble: boolean) {
  const [selected, setSelected] = useState<number[]>([]);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [selectedColors, setSelectedColors] = useState<DoubleStickerColor[]>([]);
  useEffect(() => {
    if (!data || dirty) return;
    const choices = savedChoices(data, isDouble);
    setSelected(choices.selected);
    setExcluded(choices.excluded);
    setSelectedColors(choices.colors);
  }, [data, dirty, isDouble]);
  return { selected, setSelected, excluded, setExcluded, selectedColors, setSelectedColors };
}

function CompanySelectionManager({ companyId }: { companyId: number | null }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const { toast } = useToast();
  const [mode, setMode] = useState<SelectionMode>("priority");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [minKg, setMinKg] = useState("");
  const [maxKg, setMaxKg] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const { data, isPending, isError, refetch } = useSavedSelection(companyId, open);
  const isDouble = mode === "doubleSticker";
  const { selected, setSelected, excluded, setExcluded, selectedColors, setSelectedColors } = useItemChoices(
    data,
    dirty,
    isDouble
  );
  const { products, colorCounts, rules, checked, filtered } = useSelectionView(data, {
    selected,
    excluded,
    selectedColors,
    search,
    minKg,
    maxKg,
  });
  const change = (ids: number[]) => {
    const next = updateItemSelection(products, rules, ids);
    setSelected(next.selected);
    setExcluded(next.excluded);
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

  const form = useLinkedDialogForm({ minKg, maxKg });
  const save = async () => {
    setSaving(true);
    try {
      await factoryApiRequest(
        "PUT",
        URL,
        isDouble
          ? { doubleStickerIds: selected, doubleStickerExcludedIds: excluded, doubleStickerColorSlugs: selectedColors }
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
  };

  return (
    <>
      <ManageNonBalePriorityButton setOpen={setOpen} />
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        form={form}
        title={t(isDouble ? "factory-setup.doubleStickerPrinting" : "factory-setup.nonBalePriorityItems")}
        description={t(
          isDouble ? "factory-setup.doubleStickerSelectionDescription" : "factory-setup.permanentSavedExclusionsFrom"
        )}
        onSubmit={save}
        submitKey="none"
        submit={{
          disabled: !dirty || !canEdit,
          label: t("factory-setup.save"),
          pendingLabel: t("factory-setup.saving"),
        }}
        pending={saving}
        cancel={{ hidden: true }}
        contentClassName="max-w-3xl max-h-[90vh] overflow-y-auto"
      >
        <SelectionModeButtons isDouble={isDouble} disabled={dirty || saving} setMode={setMode} />
        {isDouble && !isError && (
          <DoubleStickerColors
            data={data}
            selected={selectedColors}
            counts={colorCounts}
            canEdit={canEdit}
            qualifyingCount={checked.length}
            onChange={(colors) => {
              setSelectedColors(colors);
              setDirty(true);
            }}
          />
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
          selected={checked}
          products={products}
          filtered={filtered}
          onChange={change}
        />
        {isPending ? (
          <p>{t("factory-setup.loadingItems")}</p>
        ) : isError ? (
          <Button type="button" onClick={() => void refetch()}>
            {t("factory-setup.retry")}
          </Button>
        ) : (
          <SelectionItemsList
            isDouble={isDouble}
            canEdit={canEdit}
            selected={checked}
            filtered={filtered}
            rules={rules}
            labelColors={data?.labelColors}
            onChange={change}
          />
        )}
      </FormDialog>
    </>
  );
}

function DoubleStickerColors({
  data,
  qualifyingCount,
  ...choice
}: { data: Selection | undefined; qualifyingCount: number } & Omit<
  ComponentProps<typeof DoubleStickerColorSelection>,
  "colors"
>) {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  if (!data) return null;
  return (
    <>
      <DoubleStickerColorSelection colors={data.labelColors ?? []} {...choice} />
      <p className="text-sm font-medium">
        {tNode("factory-setup.doubleStickerEligibleCount", { count: qualifyingCount })}
      </p>
      <h3 className="text-sm font-medium">{t("factory-setup.doubleStickerByItem")}</h3>
    </>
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
