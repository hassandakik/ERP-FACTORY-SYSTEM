import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import { type ChangeEvent, useState } from "react";
import type { useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
import { toIsoLocalDate } from "@/lib/format/dates";
import { vouchersText } from "@/i18n/catalog/vouchers";
import type {
  StateSetter,
  TransferFormServices,
  TransferImportPreview,
  TransferImportValidationResult,
} from "../transferFormTypes";
import { useTransferImportMutations } from "../useTransferImportMutations";

/** What one import run holds: the chosen file, what was read from it, and where the stock goes. */
function useImportRun() {
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<TransferImportPreview | null>(null);
  const [importValidationResult, setImportValidationResult] = useState<TransferImportValidationResult | null>(null);
  const [importDestLocation, setImportDestLocation] = useState<string>("");
  const [importDate, setImportDate] = useState<string>(toIsoLocalDate(new Date()));
  const [importNotes, setImportNotes] = useState<string>("");
  const chooseFile = (file: File | null) => {
    setImportFile(file);
    setImportPreview(null);
    setImportValidationResult(null);
  };
  const startOver = () => {
    chooseFile(null);
    setImportDestLocation("");
    setImportDate(toIsoLocalDate(new Date()));
    setImportNotes("");
  };
  return {
    values: { importFile, importPreview, importValidationResult, importDestLocation, importDate, importNotes },
    setters: {
      setImportDestLocation,
      setImportFile,
      setImportNotes,
      setImportPreview,
      setImportValidationResult,
    },
    setImportDate,
    chooseFile,
    startOver,
  };
}

const withoutErrors = (result: TransferImportValidationResult | null) =>
  result?.validatedItems?.filter((item) => !item.error) || [];

/** The buttons of the import: parse the file, validate the lines, import the good ones. */
function useImportSteps(
  { values, setters, startOver }: ReturnType<typeof useImportRun>,
  { modeApiRequest, toast }: TransferFormServices,
  setImportDialogOpen: StateSetter<boolean>
) {
  const { importFile, importPreview, importValidationResult, importDestLocation, importDate, importNotes } = values;
  const [importConfirmDialogOpen, setImportConfirmDialogOpen] = useState(false);
  const mutations = useTransferImportMutations({ ...setters, modeApiRequest, setImportDialogOpen, toast });

  const refuse = (title: string, description: string) => toast({ title, description, variant: "destructive" });
  const importItems = (items: ReturnType<typeof withoutErrors>) =>
    mutations.importMutation.mutate({
      destinationLocationId: parseInt(importDestLocation),
      transferDate: importDate,
      notes: importNotes,
      items,
    });
  const handleImportParse = () => {
    if (!importFile) {
      refuse(vouchersText("vouchers.noFileSelected"), vouchersText("vouchers.pleaseSelectAnExcel"));
      return;
    }
    const formData = new FormData();
    formData.append("file", importFile);
    mutations.importParseMutation.mutate(formData);
  };
  const handleImportValidate = () => {
    if (!importDestLocation) {
      refuse(vouchersText("vouchers.destinationRequired"), vouchersText("vouchers.pleaseSelectADestination"));
      return;
    }
    if (!importPreview) {
      refuse(vouchersText("vouchers.noPreviewData"), vouchersText("vouchers.pleaseParseTheFile"));
      return;
    }
    const destinationLocationId = parseInt(importDestLocation);
    mutations.importValidateMutation.mutate({ destinationLocationId, items: importPreview.items });
  };
  const handleImportSubmit = () => {
    if (!importDestLocation || !importPreview || !importValidationResult?.validatedItems) {
      refuse(vouchersText("vouchers.cannotImport"), vouchersText("vouchers.pleaseParseValidateAnd"));
      return;
    }
    if (importValidationResult.errors?.length > 0) setImportConfirmDialogOpen(true);
    else importItems(withoutErrors(importValidationResult));
  };
  const handleConfirmedImport = () => {
    const validItems = withoutErrors(importValidationResult);
    setImportConfirmDialogOpen(false);
    if (validItems.length > 0) {
      importItems(validItems);
      return;
    }
    setImportDialogOpen(false);
    startOver();
    toast({
      title: vouchersText("vouchers.noItemsImported"),
      description: vouchersText("vouchers.allItemsHadValidation"),
    });
  };
  return {
    ...mutations,
    importConfirmDialogOpen,
    setImportConfirmDialogOpen,
    handleConfirmedImport,
    handleImportParse,
    handleImportSubmit,
    handleImportValidate,
  };
}

/** One run of the multi-source Excel import: choose a file, parse it, validate it, import it. */
export function useTransferExcelImport(services: TransferFormServices, setImportDialogOpen: StateSetter<boolean>) {
  const run = useImportRun();
  const steps = useImportSteps(run, services, setImportDialogOpen);
  const { importValidationResult } = run.values;
  return {
    ...run.values,
    ...steps,
    setImportDestLocation: run.setters.setImportDestLocation,
    setImportDate: run.setImportDate,
    setImportNotes: run.setters.setImportNotes,
    importIsValidated: importValidationResult !== null,
    importHasErrors: importValidationResult?.errors && importValidationResult.errors.length > 0,
    importValidItemsCount: withoutErrors(importValidationResult).length,
    importTotalItemsCount: importValidationResult?.validatedItems?.length || 0,
    downloadImportTemplate: () => downloadImportTemplate(services.toast),
    handleImportFileChange: (e: ChangeEvent<HTMLInputElement>) => {
      const selectedFile = e.target.files?.[0];
      if (selectedFile) run.chooseFile(selectedFile);
    },
  };
}
export type TransferExcelImport = ReturnType<typeof useTransferExcelImport>;

async function downloadImportTemplate(toast: ReturnType<typeof useToast>["toast"]) {
  try {
    await downloadFromUrl(STOCK_TRANSFER_PATHS.importTemplate, {
      fileName: "stock_transfer_import_template.xlsx",
    });
  } catch (error) {
    toast({
      title: vouchersText("vouchers.templateDownloadFailed"),
      description: error instanceof Error ? error.message : vouchersText("vouchers.pleaseTryAgain"),
      variant: "destructive",
    });
  }
}
