import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { A4_DESIGN_OPTIONS, setBannerTimestamps } from "@/lib/labelHtml";
import { labelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { getLabelBannerImageUrl } from "@/lib/labelHtmlHelpers";
import { panelsText } from "@/i18n/catalog/panels";

export interface DesignColorOption {
  value: string;
  label: string;
  color: string;
  previewUrl: string;
  isDefault: boolean;
  hasCustom?: boolean;
  lastModified?: number | null;
  id?: number;
  slug?: string;
  colorHex?: string;
}

interface LabelDesignColorRow {
  id: number;
  slug: string;
  label: string;
  colorHex: string;
  isDefault: boolean;
  hasCustom: boolean;
  lastModified: number | null;
}

const STATIC_FALLBACK: DesignColorOption[] = A4_DESIGN_OPTIONS.map((o) => ({
  ...o,
  previewUrl: "",
  isDefault: true,
  hasCustom: false,
  lastModified: null,
}));

function rowToOption(r: LabelDesignColorRow, companyId?: number): DesignColorOption {
  const ts: number | null = r.hasCustom && r.lastModified ? r.lastModified : null;
  // Only uploaded images have a preview. Empty slots have no artwork.
  const previewUrl = r.hasCustom ? getLabelBannerImageUrl(r.slug, ts, companyId) : "";
  return {
    id: r.id,
    slug: r.slug,
    value: r.slug,
    label: r.label,
    color: r.colorHex,
    colorHex: r.colorHex,
    previewUrl,
    isDefault: r.isDefault,
    hasCustom: r.hasCustom,
    lastModified: r.lastModified,
  };
}

export function useLabelDesignColors(warmPrinting = false) {
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const query = useQuery<DesignColorOption[]>({
    queryKey: companyQueryKey("/api/factory/label-design-colors", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: () => {
      const scope = labelBannerCompanyScope();
      return fetch("/api/factory/label-design-colors", { credentials: "include" })
        .then((r) => r.json() as Promise<unknown>)
        .then((rows) => {
          if (scope !== labelBannerCompanyScope() || scope.transitioning)
            throw new Error(panelsText("panels.companyChangedWhileLoading"));
          const colors = Array.isArray(rows)
            ? (rows as LabelDesignColorRow[]).map((row) => rowToOption(row, selectedCompany?.id))
            : STATIC_FALLBACK;
          const timestamps: Record<string, number | null> = {};
          for (const c of colors) {
            timestamps[c.value] = c.hasCustom && c.lastModified ? c.lastModified : null;
          }
          if (Array.isArray(rows))
            setBannerTimestamps(
              timestamps,
              colors.filter((c) => !c.hasCustom).map((c) => c.value),
              colors.map(({ value, label, color }) => ({ value, label, color }))
            );
          return colors;
        });
    },
    staleTime: 30_000,
    refetchOnMount: true,
  });

  useEffect(() => {
    if (!warmPrinting || !selectedCompany?.id) return;
    const scope = labelBannerCompanyScope();
    if (scope.transitioning || scope.companyId !== selectedCompany.id) return;
    let active = true;
    void import("@/lib/baleLabelWarmup")
      .then(({ warmFactoryLabelPrinting }) => {
        if (!active || scope !== labelBannerCompanyScope()) return;
        // The helper checks QZ_DUAL and current versioned assets again. Browser
        // mode and unrelated screens don't incur QZ SDK/network warm-up.
        warmFactoryLabelPrinting();
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [warmPrinting, selectedCompany?.id, query.data]);

  return {
    colors: query.data ?? STATIC_FALLBACK,
    isLoading: query.isLoading,
    refetch: query.refetch,
  };
}
