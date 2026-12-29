import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import { parseTransferExcel } from "@/api/stockTransfersApi";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import type {
  StateSetter,
  TransferFormServices,
  TransferImportPreview,
  TransferImportValidationResult,
} from "./transferFormTypes";
import { useSaveAction } from "@/hooks/use-save-action";

export interface TransferImportMutationsInput extends Pick<TransferFormServices, "modeApiRequest"> {
  setImportDestLocation: StateSetter<string>;
  setImportDialogOpen: StateSetter<boolean>;
  setImportFile: StateSetter<File | null>;
  setImportNotes: StateSetter<string>;
  setImportPreview: StateSetter<TransferImportPreview | null>;
  setImportValidationResult: StateSetter<TransferImportValidationResult | null>;
}

/** The three server steps of the multi-source Excel import: parse, validate, import. */
export function useTransferImportMutations({
  modeApiRequest,
  setImportDestLocation,
  setImportDialogOpen,
  setImportFile,
  setImportNotes,
  setImportPreview,
  setImportValidationResult,
}: TransferImportMutationsInput) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const importParseMutation = useSaveAction({
    mutationFn: (formData: FormData) => parseTransferExcel(formData, t("vouchers.failedToParseFile")),
    success: (data) => ({
      title: t("vouchers.fileParsedSuccessfully"),
      description: t("vouchers.foundItemSClick", { count: String(data.items.length) }),
    }),
    onSaved: (data) => {
      setImportPreview(data);
      setImportValidationResult(null);
    },
    errorTitle: t("vouchers.parseError"),
  });

  const importValidateMutation = useSaveAction({
    mutationFn: async (data: unknown) => {
      const res = await modeApiRequest("POST", STOCK_TRANSFER_PATHS.validateImport, data);
      return res.json();
    },
    success: (data) => {
      const errorCount = data.errors?.length || 0;
      if (errorCount === 0)
        return { title: t("vouchers.validationPassed"), description: t("vouchers.allItemsValidatedSuccessfully") };
      return {
        title: t("vouchers.validationIssuesFound"),
        description: t("vouchers.foundIssueSPlease", { errorCount }),
        variant: "destructive",
      };
    },
    onSaved: (data) => setImportValidationResult(data),
    errorTitle: t("vouchers.validationError2"),
  });

  const importMutation = useSaveAction({
    mutationFn: async (data: unknown) => {
      const res = await modeApiRequest("POST", API.stockTransfers.importMultiSource.path, data);
      return res.json();
    },
    success: (data) => ({
      title: t("vouchers.importSuccessful"),
      description: t("vouchers.itemsTransferredSuccessfully", { itemsCount: data.itemsCount }),
    }),
    onSaved: () => {
      refreshAfterTransferImport();
      setImportDialogOpen(false);
      setImportFile(null);
      setImportPreview(null);
      setImportValidationResult(null);
      setImportDestLocation("");
      setImportNotes("");
    },
    errorTitle: t("vouchers.importError"),
  });

  return { importMutation, importParseMutation, importValidateMutation };
}

function refreshAfterTransferImport() {
  void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
  void queryClient.invalidateQueries({ queryKey: [API.inventory.byLocation.path] });
  void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
  void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
  void queryClient.invalidateQueries({ queryKey: [API.locations.summary.path] });
  void queryClient.invalidateQueries({ queryKey: [API.stockTransfers.list.path] });
}
