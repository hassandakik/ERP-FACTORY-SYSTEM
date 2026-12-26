import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import { parseTransferExcel } from "@/api/stockTransfersApi";
import { useMutation } from "@tanstack/react-query";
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
import { saveErrorToast } from "@/lib/saveErrorToast";

export interface TransferImportMutationsInput extends TransferFormServices {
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
  toast,
}: TransferImportMutationsInput) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const importParseMutation = useMutation({
    mutationFn: (formData: FormData) => parseTransferExcel(formData, t("vouchers.failedToParseFile")),
    onSuccess: (data) => {
      setImportPreview(data);
      setImportValidationResult(null);
      toast({
        title: t("vouchers.fileParsedSuccessfully"),
        description: t("vouchers.foundItemSClick", { count: String(data.items.length) }),
      });
    },
    onError: saveErrorToast(toast, { title: t("vouchers.parseError") }),
  });

  const importValidateMutation = useMutation({
    mutationFn: async (data: unknown) => {
      const res = await modeApiRequest("POST", STOCK_TRANSFER_PATHS.validateImport, data);
      return res.json();
    },
    onSuccess: (data) => {
      setImportValidationResult(data);
      const errorCount = data.errors?.length || 0;
      if (errorCount === 0) {
        toast({ title: t("vouchers.validationPassed"), description: t("vouchers.allItemsValidatedSuccessfully") });
      } else {
        toast({
          title: t("vouchers.validationIssuesFound"),
          description: t("vouchers.foundIssueSPlease", { errorCount }),
          variant: "destructive",
        });
      }
    },
    onError: saveErrorToast(toast, { title: t("vouchers.validationError2") }),
  });

  const importMutation = useMutation({
    mutationFn: async (data: unknown) => {
      const res = await modeApiRequest("POST", API.stockTransfers.importMultiSource.path, data);
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: t("vouchers.importSuccessful"),
        description: t("vouchers.itemsTransferredSuccessfully", { itemsCount: data.itemsCount }),
      });
      refreshAfterTransferImport();
      setImportDialogOpen(false);
      setImportFile(null);
      setImportPreview(null);
      setImportValidationResult(null);
      setImportDestLocation("");
      setImportNotes("");
    },
    onError: saveErrorToast(toast, { title: t("vouchers.importError") }),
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
