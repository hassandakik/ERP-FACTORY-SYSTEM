import { errorToast } from "@/lib/errorToast";
import type { ClientErrorLike } from "@/lib/clientError";
/**
 * EntityFormWrapper — extracted sub-component.
 *
 * Extracted from AccountingCreate.tsx during the Phase 4 god-file split.
 */
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { useToast } from "@/hooks/use-toast";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import type { AccountingFormValues, CreatedMasterRecord, EntityType } from "../types";
import { buildMasterDataCreatePayload, entityConfig, getDefaultValues } from "../utils";
import { LocationForm } from "./LocationForm";
import { LedgerAccountForm } from "./LedgerAccountForm";
import { EmployeeForm } from "./EmployeeForm";
import { SupplierForm } from "./SupplierForm";
import { StockGroupForm } from "./StockGroupForm";
import { StockItemForm } from "./StockItemForm";
import { accountingcreateText as t, accountingcreateCatalog } from "@/i18n/catalog/accountingcreate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { isHandledGlobally } from "@/lib/saveErrorToast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";

/** Says why the record was not created, unless the app already told the user. */
function reportCreateFailure(toast: ReturnType<typeof useToast>["toast"], error: ClientErrorLike) {
  if (isHandledGlobally(error)) return;
  toast(errorToast(t("accountingcreate.saveFailed"), error.message || t("accountingcreate.failedCreateRecord")));
}

export // Wrapper component to properly recreate form when entity changes
function EntityFormWrapper({
  entityType,
  config,
  onSaved,
}: {
  entityType: EntityType;
  config: (typeof entityConfig)[EntityType];
  /** Called with the stored record, or with null when the save was queued offline. */
  onSaved?: (record: CreatedMasterRecord | null) => void;
}) {
  const { t: mt } = useModuleTranslation(accountingcreateCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const access = useExistingRecordChangeAccess();
  const modeApiRequest = getApiRequest(appMode);

  const defaultValues = getDefaultValues(entityType);

  const form = useForm<AccountingFormValues>({
    resolver: zodResolver(config.schema),
    defaultValues,
  });

  const createMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (data: AccountingFormValues) => {
      if (!selectedCompany?.id) throw new Error(mt("accountingcreate.noCompanySelected"));
      if (!access.canCreate("POST", config.endpoint)) {
        throw new Error(access.reason ?? mt("accountingcreate.failedCreateRecord"));
      }
      const payload = buildMasterDataCreatePayload(entityType, data, selectedCompany.id);
      const res = await modeApiRequest("POST", config.endpoint, payload);
      return await res.json();
    },
    onSuccess: (data) => {
      toast({
        title: t("accountingcreate.created", { label: config.label }),
        description: t("accountingcreate.readyUse", {
          name: data.name || data.legalName || data.code || t("accountingcreate.newRecord"),
        }),
        duration: 3500,
        className: "max-w-sm rounded-xl border-primary/20 px-4 py-3 pe-8 shadow-lg",
      });
      // Matches every list of this endpoint, whichever company its key names.
      void queryClient.invalidateQueries({ queryKey: [config.endpoint] });
      form.reset(getDefaultValues(entityType));
      onSaved?.(data);
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { name?: string }).name === "OfflineQueued") {
        form.reset(getDefaultValues(entityType));
        onSaved?.(null);
        return;
      }
      reportCreateFailure(toast, error);
    },
  });

  const onSubmit = (data: AccountingFormValues) => {
    createMutation.mutate(data);
  };

  const handleCancel = () => {
    form.reset(getDefaultValues(entityType));
  };

  // Render appropriate form based on entity type
  switch (entityType) {
    case "location":
      return (
        <LocationForm form={form} onSubmit={onSubmit} onCancel={handleCancel} isPending={createMutation.isPending} />
      );
    case "ledger":
      return (
        <LedgerAccountForm
          form={form}
          onSubmit={onSubmit}
          onCancel={handleCancel}
          isPending={createMutation.isPending}
        />
      );
    case "employee":
      return (
        <EmployeeForm form={form} onSubmit={onSubmit} onCancel={handleCancel} isPending={createMutation.isPending} />
      );
    case "supplier":
      return (
        <SupplierForm form={form} onSubmit={onSubmit} onCancel={handleCancel} isPending={createMutation.isPending} />
      );
    case "stockGroup":
      return (
        <StockGroupForm form={form} onSubmit={onSubmit} onCancel={handleCancel} isPending={createMutation.isPending} />
      );
    case "stockItem":
      return (
        <StockItemForm form={form} onSubmit={onSubmit} onCancel={handleCancel} isPending={createMutation.isPending} />
      );
  }
}
