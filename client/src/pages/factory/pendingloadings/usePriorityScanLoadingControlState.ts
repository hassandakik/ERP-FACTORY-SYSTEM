// Extracted from ./PriorityScanLoadingControl.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest } from "@/lib/queryClient";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translatePriorityScanText, type PriorityScanTranslationKey } from "@/i18n/priorityScanTranslations";
import {
  DEFAULT_PRIORITY_SCAN_COLOR,
  PRIORITY_SCAN_COLORS,
  isApprovedPriorityScanColor,
} from "@shared/priorityScanColors";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { useSaveAction } from "@/hooks/use-save-action";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";

const PRIORITY_SCAN_CONFIGS_URL = "/api/factory/customer-orders/loading-list/priority-scan-configs";

const DEFAULT_COLOR = DEFAULT_PRIORITY_SCAN_COLOR;

interface PriorityScanConfig {
  id: number;
  orderId: number;
  color: string;
  priority: number;
  enabled: boolean;
}

export interface PriorityScanLoadingControlProps {
  load: {
    id: number;
    customerName: string;
    proformaIdUsed: number | null;
  };
}

export function normalizeColorKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

const prioritySchema = z.object({ color: z.string(), priority: z.string() });

const PRIORITY_QUEUE = [[PRIORITY_SCAN_CONFIGS_URL]];

export function usePriorityScanLoadingControlState({ load }: Pick<PriorityScanLoadingControlProps, "load">) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { language } = useApplicationLanguage();
  const tr = useCallback(
    (key: PriorityScanTranslationKey, params?: Record<string, string | number>) =>
      translatePriorityScanText(key, language, params),
    [language]
  );
  const recordChanges = useExistingRecordChangeAccess();
  const [dialogOpen, setDialogOpen] = useState(false);
  const form = useFormDialogForm(prioritySchema, { color: DEFAULT_COLOR, priority: "1" });
  const selectedColor = form.watch("color");

  const { data: configs = [] } = useQuery<PriorityScanConfig[]>({
    queryKey: [PRIORITY_SCAN_CONFIGS_URL],
    refetchInterval: visibleTabInterval(60_000),
  });

  const { data: currentUser } = useQuery<{ role?: string; currentRole?: string }>({
    queryKey: [API.auth.me.path],
  });
  const effectiveRole = currentUser?.currentRole ?? currentUser?.role ?? "";
  const canManagePriority = hasRolePermission(effectiveRole, "company.privileged");

  const activeConfigs = useMemo(
    () => configs.filter((config) => config.enabled).sort((a, b) => a.priority - b.priority || a.orderId - b.orderId),
    [configs]
  );
  const config = configs.find((item) => item.orderId === load.id);
  const activeConfig = config?.enabled ? config : undefined;
  const maxSelectablePriority = Math.max(1, activeConfigs.filter((item) => item.orderId !== load.id).length + 1);
  const usedColorKeys = useMemo(
    () =>
      new Set(activeConfigs.filter((item) => item.orderId !== load.id).map((item) => normalizeColorKey(item.color))),
    [activeConfigs, load.id]
  );
  const selectedColorInUse = usedColorKeys.has(normalizeColorKey(selectedColor));
  const selectedColorApproved = isApprovedPriorityScanColor(selectedColor);
  // An active legacy priority keeps its saved color until a swatch is explicitly
  // chosen; saving it unchanged is a position-only update, never a recolor.
  const keepsLegacyColor =
    Boolean(activeConfig) &&
    !selectedColorApproved &&
    normalizeColorKey(selectedColor) === normalizeColorKey(activeConfig?.color ?? "");
  const canSaveColor = selectedColorApproved || (keepsLegacyColor && canManagePriority);

  const saveMutation = useSaveAction({
    mutationFn: createSaveRequest({ recordChanges, t, canManagePriority, load }),
    invalidate: PRIORITY_QUEUE,
    waitForRefresh: true,
    success: (saved) => ({
      title: canManagePriority ? tr("prioritySaved", { priority: saved.priority }) : tr("colorSaved"),
      description: tr("loadingNowQueued", { orderId: load.id }),
    }),
    onSaved: () => setDialogOpen(false),
    errorTitle: tr("priorityUpdateFailed"),
  });

  const moveMutation = useSaveAction({
    mutationFn: async (priority: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!activeConfig) throw new Error(tr("priorityNotActive"));
      // Position-only updates must not recolor active legacy priorities.
      const res = await apiRequest("PUT", `/api/factory/customer-orders/${load.id}/loading-list/priority-scan-config`, {
        priority,
        enabled: true,
      });
      return res.json() as Promise<PriorityScanConfig>;
    },
    invalidate: PRIORITY_QUEUE,
    waitForRefresh: true,
    errorTitle: tr("couldNotMove"),
  });

  const removeMutation = useSaveAction({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      await apiRequest("DELETE", `/api/factory/customer-orders/${load.id}/loading-list/priority-scan-config`);
    },
    invalidate: PRIORITY_QUEUE,
    waitForRefresh: true,
    success: { title: tr("priorityRemoved"), description: tr("loadingRemovedFromQueue", { orderId: load.id }) },
    onSaved: () => setDialogOpen(false),
    errorTitle: tr("couldNotRemove"),
  });

  const openEditor = () => {
    const availableDefault =
      PRIORITY_SCAN_COLORS.find((color) => !usedColorKeys.has(normalizeColorKey(color))) ?? DEFAULT_COLOR;
    // Existing unsupported colors are retained in records, but may not be resaved.
    // Start from the saved legacy color with no swatch selected, so a new color
    // is only ever applied when the operator explicitly picks one.
    const initialColor = config?.color
      ? isApprovedPriorityScanColor(config.color)
        ? (PRIORITY_SCAN_COLORS.find((color) => normalizeColorKey(color) === normalizeColorKey(config.color)) ??
          availableDefault)
        : config.color
      : availableDefault;
    form.reset({
      color: initialColor,
      priority: String(Math.min(config?.priority ?? maxSelectablePriority, maxSelectablePriority)),
    });
    setDialogOpen(true);
  };

  const selectPreset = (color: string) => {
    if (!isApprovedPriorityScanColor(color) || usedColorKeys.has(normalizeColorKey(color))) return;
    form.setValue("color", color, { shouldDirty: true });
  };

  const busy = saveMutation.isPending || moveMutation.isPending || removeMutation.isPending;
  return {
    tr,
    recordChanges,
    dialogOpen,
    setDialogOpen,
    selectedColor,
    form,
    canManagePriority,
    activeConfigs,
    config,
    activeConfig,
    maxSelectablePriority,
    usedColorKeys,
    selectedColorInUse,
    keepsLegacyColor,
    canSaveColor,
    saveMutation,
    moveMutation,
    removeMutation,
    openEditor,
    selectPreset,
    busy,
  };
}

function createSaveRequest({
  recordChanges,
  t,
  canManagePriority,
  load,
}: {
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  t: typeof factoryLoadingText;
  canManagePriority: boolean;
  load: { id: number; customerName: string; proformaIdUsed: number | null };
}) {
  return async ({ color, priority }: { color?: string; priority?: number }) => {
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
    if (color !== undefined && !isApprovedPriorityScanColor(color)) {
      throw new Error(t("factory-loading.selectOneOfThe"));
    }

    // Omitting color asks the server to keep the saved (legacy) color.
    const payload: { color?: string; enabled: boolean; priority?: number } = { enabled: true };
    if (color !== undefined) payload.color = color;
    if (canManagePriority && priority !== undefined) payload.priority = priority;

    const res = await apiRequest(
      "PUT",
      `/api/factory/customer-orders/${load.id}/loading-list/priority-scan-config`,
      payload
    );
    return res.json() as Promise<PriorityScanConfig>;
  };
}
