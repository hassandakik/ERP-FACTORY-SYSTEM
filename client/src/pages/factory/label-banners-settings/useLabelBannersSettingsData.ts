import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import { useAddLabelColor } from "./useAddLabelColor";
// Extracted from ./useLabelBannersSettingsState.tsx
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { refreshLists } from "@/lib/refreshGroups";
import { companyQueryKey } from "@/lib/companyQueryScope";

export interface ColorRow {
  id: number;
  slug: string;
  label: string;
  colorHex: string;
  sortOrder: number;
  isDefault: boolean;
  hasCustom: boolean;
  lastModified: number | null;
}

async function fetchColors(): Promise<ColorRow[]> {
  const response = await fetch("/api/factory/label-design-colors", { credentials: "include" });
  await throwIfResNotOk(response);
  return response.json();
}

/** The slot colours and the uploaded pictures show in the same table. */
const BANNER_LISTS = [["/api/factory/label-design-colors"], ["/api/factory/label-banners"]];

export function useLabelBannersSettingsData() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [revertingSlot, setRevertingSlot] = useState<string | null>(null);

  // Inline edit state
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editColorHex, setEditColorHex] = useState("");

  const {
    data: rawColors,
    isLoading,
    isError,
    refetch,
  } = useQuery<ColorRow[]>({
    queryKey: [...companyQueryKey("/api/factory/label-design-colors", selectedCompany?.id), "settings"],
    enabled: Boolean(selectedCompany?.id),
    queryFn: fetchColors,
  });
  const colors: ColorRow[] = Array.isArray(rawColors) ? rawColors : [];

  // ── Upload banner image ─────────────────────────────────────────────────────
  const uploadMutation = useSaveAction({
    mutationFn: async ({ slug, file }: { slug: string; file: File }) => {
      setUploadingSlot(slug);
      const form = new FormData();
      form.append("image", file);
      const res = await fetch(`/api/factory/label-banners/${slug}`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      if (!res.ok) throw new Error((await res.json()).message ?? t("factory-stock.uploadFailed"));
      return res.json();
    },
    invalidate: BANNER_LISTS,
    success: t("factory-stock.bannerImageUpdated"),
    onSaved: () => setUploadingSlot(null),
    errorTitle: t("factory-stock.uploadFailed"),
    onFailed: () => setUploadingSlot(null),
  });

  // ── Remove uploaded image ───────────────────────────────────────────────────────
  const revertMutation = useSaveAction({
    mutationFn: async (slug: string) => {
      setRevertingSlot(slug);
      const res = await fetch(`/api/factory/label-banners/${slug}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message ?? t("factory-stock.removeImageFailed"));
      return res.json();
    },
    invalidate: BANNER_LISTS,
    success: t("factory-stock.bannerImageRemoved"),
    onSaved: () => setRevertingSlot(null),
    errorTitle: t("factory-stock.removeImageFailed"),
    onFailed: () => setRevertingSlot(null),
  });

  // ── Inline edit save ────────────────────────────────────────────────────────
  const editMutation = useSaveAction({
    mutationFn: async ({ slug, label, colorHex }: { slug: string; label: string; colorHex: string }) => {
      const res = await fetch(`/api/factory/label-design-colors/${slug}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, colorHex }),
      });
      if (!res.ok) throw new Error((await res.json()).message ?? t("factory-stock.updateFailed"));
      return res.json();
    },
    invalidate: BANNER_LISTS,
    success: t("factory-stock.colorUpdated"),
    onSaved: () => setEditingSlug(null),
    errorTitle: t("factory-stock.updateFailed"),
  });

  // ── Delete custom color ─────────────────────────────────────────────────────
  const deleteMutation = useSaveAction({
    mutationFn: async (slug: string) => {
      const res = await fetch(`/api/factory/label-design-colors/${slug}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error((await res.json()).message ?? t("factory-stock.deleteFailed"));
      return res.json();
    },
    invalidate: BANNER_LISTS,
    success: t("factory-stock.colorDeleted"),
    errorTitle: t("factory-stock.deleteFailed"),
  });

  const newColor = useAddLabelColor(() => refreshLists(BANNER_LISTS));
  return {
    ...newColor,
    loadFailed: isError && !rawColors,
    refetch,
    fileInputRefs,
    uploadingSlot,
    revertingSlot,
    editingSlug,
    setEditingSlug,
    editLabel,
    setEditLabel,
    editColorHex,
    setEditColorHex,
    isLoading,
    colors,
    uploadMutation,
    revertMutation,
    editMutation,
    deleteMutation,
  };
}
