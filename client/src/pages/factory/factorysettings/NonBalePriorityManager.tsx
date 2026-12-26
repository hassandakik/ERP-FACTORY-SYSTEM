import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { factoryApiRequest } from "@/lib/factoryApi";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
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

type Product = { id: number; code: string; articleCode: string | null; name: string; weightKg: string | null };
type Selection = { selectedIds: number[]; doubleStickerIds?: number[]; products: Product[]; canEdit: boolean };
type SelectionMode = "priority" | "doubleSticker";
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
  }, [data, dirty, isDouble]);
  const products = useMemo(() => data?.products ?? [], [data]);
  const filtered = useMemo(
    () =>
      products.filter((item) => {
        const q = search.trim().toLowerCase();
        const weight = Number(item.weightKg);
        return (
          (!q || [item.name, item.code, item.articleCode ?? ""].some((v) => v.toLowerCase().includes(q))) &&
          (!minKg || (item.weightKg !== null && weight >= Number(minKg))) &&
          (!maxKg || (item.weightKg !== null && weight <= Number(maxKg)))
        );
      }),
    [products, search, minKg, maxKg]
  );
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
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={isDouble ? "outline" : "default"}
              aria-pressed={!isDouble}
              disabled={dirty || saving}
              onClick={() => setMode("priority")}
            >
              {t("factory-setup.nonBalePriorityItems")}
            </Button>
            <Button
              type="button"
              variant={isDouble ? "default" : "outline"}
              aria-pressed={isDouble}
              disabled={dirty || saving}
              onClick={() => setMode("doubleSticker")}
            >
              {t("factory-setup.doubleStickerPrinting")}
            </Button>
          </div>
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => change(products.map((i) => i.id))}
            >
              {t("factory-setup.selectAll")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => change([...selected, ...filtered.map((i) => i.id)])}
            >
              {tNode("factory-setup.selectAllFiltered", { count: filtered.length })}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => change(selected.filter((id) => !filtered.some((i) => i.id === id)))}
            >
              {t("factory-setup.deselectFiltered")}
            </Button>
            {isDouble && (
              <Button size="sm" variant="outline" disabled={!canEdit} onClick={() => change([])}>
                {t("factory-setup.deselectAllDoubleSticker")}
              </Button>
            )}
            <span className="text-sm text-muted-foreground">
              {tNode("factory-setup.selected", { count: selected.length })}
            </span>
          </div>
          {isPending ? (
            <p>{t("factory-setup.loadingItems")}</p>
          ) : isError ? (
            <Button onClick={() => void refetch()}>{t("factory-setup.retry")}</Button>
          ) : (
            <div className="border rounded-md max-h-[45vh] overflow-y-auto divide-y max-sm:max-h-none max-sm:overflow-visible">
              {filtered.map((item) => (
                <label key={item.id} className="flex items-center gap-3 p-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={selected.includes(item.id)}
                    onChange={(e) =>
                      change(e.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))
                    }
                  />
                  <span className="flex-1 text-sm">
                    {item.name} <span className="text-muted-foreground">({item.articleCode || item.code})</span>
                  </span>
                  <span className="text-sm">{item.weightKg ?? "—"} KG</span>
                </label>
              ))}
            </div>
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
                    isDouble ? { doubleStickerIds: selected } : { selectedIds: selected }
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

function MinWeightField({ minKg, setMinKg }: { minKg: string; setMinKg: (value: string) => void }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <NumericInput
      min="0"
      aria-label={t("factory-setup.minimumKg")}
      placeholder={t("factory-setup.minimumKg")}
      value={minKg}
      onChange={(e) => setMinKg(e.target.value)}
    />
  );
}

function MaxWeightField({ maxKg, setMaxKg }: { maxKg: string; setMaxKg: (value: string) => void }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <NumericInput
      min="0"
      aria-label={t("factory-setup.maximumKg")}
      placeholder={t("factory-setup.maximumKg")}
      value={maxKg}
      onChange={(e) => setMaxKg(e.target.value)}
    />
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
