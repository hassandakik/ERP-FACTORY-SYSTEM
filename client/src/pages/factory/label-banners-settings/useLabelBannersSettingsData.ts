import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import { useAddLabelColor } from "./useAddLabelColor";
// Extracted from ./useLabelBannersSettingsState.tsx
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { saveErrorToast } from "@/lib/saveErrorToast";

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

export function useLabelBannersSettingsData() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { toast } = useToast();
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

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["/api/factory/label-design-colors"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/factory/label-banners"] });
  };

  // ── Upload banner image ─────────────────────────────────────────────────────
  const uploadMutation = useMutation({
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
    onSuccess: () => {
      toast({ title: t("factory-stock.bannerImageUpdated") });
      invalidate();
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.uploadFailed") }),
    onSettled: () => setUploadingSlot(null),
  });

  // ── Remove uploaded image ───────────────────────────────────────────────────────
  const revertMutation = useMutation({
    mutationFn: async (slug: string) => {
      setRevertingSlot(slug);
      const res = await fetch(`/api/factory/label-banners/${slug}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message ?? t("factory-stock.removeImageFailed"));
      return res.json();
    },
    onSuccess: () => {
      toast({ title: t("factory-stock.bannerImageRemoved") });
      invalidate();
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.removeImageFailed") }),
    onSettled: () => setRevertingSlot(null),
  });

  // ── Inline edit save ────────────────────────────────────────────────────────
  const editMutation = useMutation({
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
    onSuccess: () => {
      toast({ title: t("factory-stock.colorUpdated") });
      setEditingSlug(null);
      invalidate();
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.updateFailed") }),
  });

  // ── Delete custom color ─────────────────────────────────────────────────────
  const deleteMutation = useMutation({
    mutationFn: async (slug: string) => {
      const res = await fetch(`/api/factory/label-design-colors/${slug}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error((await res.json()).message ?? t("factory-stock.deleteFailed"));
      return res.json();
    },
    onSuccess: () => {
      toast({ title: t("factory-stock.colorDeleted") });
      invalidate();
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.deleteFailed") }),
  });

  const newColor = useAddLabelColor(invalidate);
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
