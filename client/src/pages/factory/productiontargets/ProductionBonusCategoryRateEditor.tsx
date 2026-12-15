// Editor state and dialog for adding a new Production Bonus category-rate version.
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectTrigger, SelectContent, SelectValue, SelectItem } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import type { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { bonusText } from "@/i18n/factoryProductionBonusCheckoutTranslations";
import { queryClient } from "@/lib/queryClient";
import { localDateStr } from "../factoryProductionTargetsModel";
import { isBonusCategoryDate, parseBonusCategoryRate } from "@shared/productionTargetBonusCategoryRates";
import {
  categoryRatesApi as api,
  categoryRatesEndpoint as endpoint,
  type CategoryRate,
  type CategoryResponse,
} from "./productionBonusCategoryRatesApi";

type Language = Parameters<typeof bonusText>[1];

export function useCategoryRateEditor({
  data,
  recordChanges,
  language,
}: {
  data: CategoryResponse | undefined;
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  language: Language;
}) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [category, setCategory] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(() => localDateStr(new Date()));
  const [rate, setRate] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [note, setNote] = useState("");
  const [requestKey, setRequestKey] = useState("");
  function openEditor(label = "", current: CategoryRate | null = null) {
    setCategory(label);
    setEffectiveFrom(localDateStr(new Date()));
    setRate(current?.ratePerExtraBale ?? "");
    setEnabled(current?.enabled ?? true);
    setNote("");
    setRequestKey(crypto.randomUUID());
    setEditing(true);
  }
  const save = useMutation({
    mutationFn: () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return api("POST", endpoint, {
        category,
        effectiveFrom,
        enabled,
        ratePerExtraBale: rate,
        note,
        requestKey,
      });
    },
    onSuccess: () => {
      setEditing(false);
      toast({ title: "Category rate saved", description: bonusText("categorySavedToast", language) });
      void queryClient.invalidateQueries({ queryKey: [endpoint] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-target-bonuses/category-preview"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-target-bonuses/checkout"] });
    },
    onError: (cause: Error) =>
      toast({ title: "Category rate not saved", description: cause.message, variant: "destructive" }),
  });
  const validRate = parseBonusCategoryRate(rate);
  const canSave =
    Boolean(data?.categories.some((item) => item.categoryLabel === category)) &&
    isBonusCategoryDate(effectiveFrom) &&
    validRate !== null &&
    (!enabled || Number(validRate) > 0) &&
    !save.isPending;
  return {
    editing,
    setEditing,
    category,
    setCategory,
    rate,
    setRate,
    enabled,
    setEnabled,
    note,
    setNote,
    openEditor,
    save,
    canSave,
  };
}

export function CategoryRateEditorDialog({
  editor,
  data,
  language,
}: {
  editor: ReturnType<typeof useCategoryRateEditor>;
  data: CategoryResponse | undefined;
  language: Language;
}) {
  const {
    editing,
    setEditing,
    category,
    setCategory,
    rate,
    setRate,
    enabled,
    setEnabled,
    note,
    setNote,
    save,
    canSave,
  } = editor;
  return (
    <Dialog
      open={editing}
      onOpenChange={(open) => {
        if (!open) setEditing(false);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Category bonus rate</DialogTitle>
          <DialogDescription>{bonusText("categoryEditHelp", language)}</DialogDescription>
        </DialogHeader>
        <CategorySelectField category={category} setCategory={setCategory} data={data} />
        <label className="space-y-1 text-sm">
          Amount per extra bale (USD)
          <NumericInput
            aria-label="Category rate USD per extra bale"
            min="0"
            max="10000"
            step="0.0001"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={enabled} onCheckedChange={(value) => setEnabled(value === true)} />
          Enabled
        </label>
        <label className="space-y-1 text-sm">
          Reason / note (optional)
          <Input
            aria-label="Category rate note"
            value={note}
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setEditing(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!canSave} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            Save rate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CategorySelectField({
  category,
  setCategory,
  data,
}: {
  category: string;
  setCategory: (value: string) => void;
  data: CategoryResponse | undefined;
}) {
  return (
    <label className="space-y-1 text-sm">
      Category
      <Select value={category} onValueChange={setCategory}>
        <SelectTrigger aria-label="Production Targets category">
          <SelectValue placeholder="Choose a Production Targets category" />
        </SelectTrigger>
        <SelectContent>
          {(data?.categories ?? []).map((item) => (
            <SelectItem key={item.categoryKey} value={item.categoryLabel}>
              {item.categoryLabel}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}
