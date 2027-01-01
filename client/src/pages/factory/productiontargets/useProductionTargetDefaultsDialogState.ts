// Extracted from ./ProductionTargetDefaultsDialog.tsx
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import {
  translateFactoryStaffTrackingText,
  type FactoryStaffTrackingTranslationKey,
} from "@/i18n/factoryStaffTrackingTranslations";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";

const PATH_DEFAULTS = "/api/factory/staff-tracking/production-target-defaults";
import type { ProductionRow } from "../factoryProductionTargetsModel";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";

export interface ProductionTargetDefaultsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: ProductionRow[];
  effectiveFrom: string;
}

interface TargetDefaultsResponse {
  asOf: string;
  targets: Array<{ workerId: number; category: string | null; targetBales: number | null }>;
}

interface TargetDefaultDraft {
  category: string;
  targetBales: number | null;
}

/** Drafts by worker id. */
const defaultsSchema = z.object({ drafts: z.custom<Record<string, TargetDefaultDraft>>() });

/** What is saved for each worker, else what the sheet shows today. */
function savedDrafts(
  rows: ProductionTargetDefaultsDialogProps["rows"],
  defaultsById: Map<number, TargetDefaultsResponse["targets"][number]>
): Record<string, TargetDefaultDraft> {
  return Object.fromEntries(
    rows.map((row) => {
      const savedDefault = defaultsById.get(row.personId);
      return [
        row.personId,
        {
          category: savedDefault?.category ?? row.defaultCategory ?? row.category ?? "",
          targetBales: savedDefault?.targetBales ?? row.defaultTargetBales ?? null,
        },
      ];
    })
  );
}

export function useProductionTargetDefaultsDialogState({
  open,
  onOpenChange,
  rows,
  effectiveFrom,
}: Pick<ProductionTargetDefaultsDialogProps, "open" | "onOpenChange" | "rows" | "effectiveFrom">) {
  const { language } = useApplicationLanguage();
  const tr = (key: FactoryStaffTrackingTranslationKey) => translateFactoryStaffTrackingText(key, language);
  const form = useFormDialogForm(defaultsSchema, { drafts: {} });
  const [draftDefaults, setDraftDefaults] = useFormDialogValue(form, "drafts");
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery<TargetDefaultsResponse>({
    queryKey: companyQueryKey(PATH_DEFAULTS, useCompany().selectedCompany?.id, effectiveFrom),
    queryFn: async () => {
      const params = new URLSearchParams({ asOf: effectiveFrom });
      const response = await factoryApiRequest(
        "GET",
        `/api/factory/staff-tracking/production-target-defaults?${params.toString()}`
      );
      return response.json();
    },
    enabled: open && Boolean(effectiveFrom),
  });

  const defaultsById = useMemo(() => new Map((data?.targets ?? []).map((entry) => [entry.workerId, entry])), [data]);

  useEffect(() => {
    if (!open || !data) return;
    form.reset({ drafts: savedDrafts(rows, defaultsById) });
    setSearch("");
  }, [open, data, defaultsById, rows, form]);

  const changedRecords = useMemo(
    () =>
      rows
        .filter((row) => {
          const draft = draftDefaults[row.personId];
          if (!draft) return false;
          const savedDefault = defaultsById.get(row.personId);
          const originalCategory = savedDefault?.category ?? row.defaultCategory ?? row.category ?? "";
          const originalTarget = savedDefault?.targetBales ?? row.defaultTargetBales ?? null;
          return draft.category.trim() !== originalCategory.trim() || draft.targetBales !== originalTarget;
        })
        .map((row) => ({
          workerId: row.personId,
          category: (draftDefaults[row.personId]?.category ?? "").trim(),
          targetBales: draftDefaults[row.personId]?.targetBales ?? null,
        })),
    [rows, draftDefaults, defaultsById]
  );

  const visibleRows = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return [...rows]
      .filter(
        (row) =>
          !needle ||
          row.name.toLocaleLowerCase().includes(needle) ||
          (row.code || "").toLocaleLowerCase().includes(needle) ||
          (draftDefaults[row.personId]?.category ?? row.defaultCategory ?? row.category)
            .toLocaleLowerCase()
            .includes(needle)
      )
      .sort((left, right) => {
        // Keep the list visually stable while category text is being edited.
        // The new category grouping takes effect after Save + refetch.
        const leftCategory = defaultsById.get(left.personId)?.category ?? left.defaultCategory ?? left.category;
        const rightCategory = defaultsById.get(right.personId)?.category ?? right.defaultCategory ?? right.category;
        const categoryCompare = leftCategory.localeCompare(rightCategory, undefined, {
          sensitivity: "base",
          numeric: true,
        });
        if (categoryCompare !== 0) return categoryCompare;
        return left.name.localeCompare(right.name, undefined, { sensitivity: "base", numeric: true });
      });
  }, [rows, search, draftDefaults, defaultsById]);

  const updateTargetDefault = (row: ProductionRow, targetBales: number | null) => {
    // Linking workers combines the table, not their saved individual targets.
    setDraftDefaults((current) => ({
      ...current,
      [row.personId]: {
        category: current[row.personId]?.category ?? row.defaultCategory ?? row.category ?? "",
        targetBales,
      },
    }));
  };

  const saveMutation = useSaveAction({
    mutationFn: async () => {
      const response = await factoryApiRequest("POST", "/api/factory/staff-tracking/production-target-defaults", {
        effectiveFrom,
        records: changedRecords,
      });
      return response.json();
    },
    invalidate: [
      { queryKey: ["/api/factory/staff-tracking"], refetchType: "active" },
      { queryKey: ["/api/factory/staff-tracking/production-target-defaults"], refetchType: "active" },
    ],
    success: tr("defaultTargetsSaved"),
    onSaved: () => {
      onOpenChange(false);
    },
    errorTitle: tr("saveFailed"),
  });
  return {
    tr,
    form,
    draftDefaults,
    setDraftDefaults,
    search,
    setSearch,
    isLoading,
    changedRecords,
    visibleRows,
    updateTargetDefault,
    saveMutation,
  };
}
