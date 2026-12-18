// Extracted from ./useStockTransferFormModel.ts to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useStockTransferFormSetup } from "./useStockTransferFormSetup";
import { API } from "@/lib/api/endpoints";

type ImportActions = Pick<
  Awaited<ReturnType<typeof useStockTransferFormSetup>>,
  | "modeApiRequest"
  | "toast"
  | "setImportDestLocation"
  | "setImportDialogOpen"
  | "setImportFile"
  | "setImportNotes"
  | "setImportPreview"
  | "setImportValidationResult"
>;
function useTransferPreview({ toast, setImportPreview, setImportValidationResult }: ImportActions) {
  const importParseMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await fetch("/api/stock-transfer-import/parse-multi-source", { method: "POST", body: formData });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to parse file");
      }
      return res.json();
    },
    onSuccess: (data) => {
      setImportPreview(data);
      setImportValidationResult(null);
      toast({
        title: "File parsed successfully",
        description: `Found ${data.items.length} item(s). Click Validate to check the data.`,
      });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({ title: "Parse error", description: error.message, variant: "destructive" });
    },
  });

  return importParseMutation;
}
export function useTransferImport(actions: ImportActions) {
  const importParseMutation = useTransferPreview(actions);
  const {
    modeApiRequest,
    toast,
    setImportDestLocation,
    setImportDialogOpen,
    setImportFile,
    setImportNotes,
    setImportPreview,
    setImportValidationResult,
  } = actions;
  const importValidateMutation = useMutation({
    mutationFn: async (data: unknown) => {
      const res = await modeApiRequest("POST", "/api/stock-transfer-import/validate-multi-source", data);
      return res.json();
    },
    onSuccess: (data) => {
      setImportValidationResult(data);
      const errorCount = data.errors?.length || 0;
      if (errorCount === 0) {
        toast({
          title: "Validation passed",
          description: "All items validated successfully. You can now import the data.",
        });
      } else {
        toast({
          title: "Validation issues found",
          description: `Found ${errorCount} issue(s). Please review before importing.`,
          variant: "destructive",
        });
      }
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({ title: "Validation error", description: error.message, variant: "destructive" });
    },
  });

  const importMutation = useMutation({
    mutationFn: async (data: unknown) => {
      const res = await modeApiRequest("POST", "/api/stock-transfer-import/import-multi-source", data);
      return res.json();
    },
    onSuccess: (data) => {
      toast({ title: "Import successful", description: `${data.itemsCount} items transferred successfully.` });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stock-transfers/list"] });
      setImportDialogOpen(false);
      setImportFile(null);
      setImportPreview(null);
      setImportValidationResult(null);
      setImportDestLocation("");
      setImportNotes("");
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({ title: "Import error", description: error.message, variant: "destructive" });
    },
  });

  return { importMutation, importParseMutation, importValidateMutation };
}
