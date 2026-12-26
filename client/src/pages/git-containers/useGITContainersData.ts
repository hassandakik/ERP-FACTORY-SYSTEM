import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog, gitContainersText } from "@/i18n/catalog/git-containers";

interface UseGITContainersDataProps {
  refetch: () => void;
  isSupplierPartner?: boolean;
  setImportResult: (
    v: { updated: number; skipped: number; notFound: number; errors: string[]; importId: string | null } | null
  ) => void;
}

/** How many containers the file changed. */
const importDoneMessage = (result: {
  updated: number;
  skipped: number;
  notFound: number;
  errors: string[];
  importId: string | null;
}) => ({
  title: gitContainersText("git-containers.importCompleteContainersUpdate", {
    count: Number(result.updated),
    updated: String(result.updated),
  }),
  description:
    result.errors.length > 0
      ? gitContainersText("git-containers.rowSHadIssues", { count: String(result.errors.length) })
      : undefined,
});

export function useGITContainersData({
  refetch,
  setImportResult,
  isSupplierPartner = false,
}: UseGITContainersDataProps) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const importMutation = useSaveAction({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(
        isSupplierPartner ? "/api/git/sp-containers/import-excel" : "/api/git/containers/import-excel",
        {
          method: "POST",
          body: form,
          credentials: "include",
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: t("git-containers.importFailed") }));
        throw new Error(err.message || gitContainersText("git-containers.importFailed"));
      }
      return res.json() as Promise<{
        updated: number;
        skipped: number;
        notFound: number;
        errors: string[];
        importId: string | null;
      }>;
    },
    success: (result) => importDoneMessage(result),
    onSaved: (result) => {
      setImportResult(result);
      refetch();
    },
    errorTitle: t("git-containers.importFailed"),
  });

  const undoImportMutation = useSaveAction({
    mutationFn: async (importId: string) => {
      const res = await apiRequest(
        "POST",
        isSupplierPartner ? "/api/git/sp-containers/import-excel/undo" : "/api/git/containers/import-excel/undo",
        { importId }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: t("git-containers.undoFailed") }));
        throw new Error(err.message || gitContainersText("git-containers.undoFailed"));
      }
      return res.json() as Promise<{ reverted: number }>;
    },
    success: (result) =>
      t("git-containers.undoCompleteContainersReverted", {
        count: Number(result.reverted),
        reverted: String(result.reverted),
      }),
    onSaved: () => {
      setImportResult(null);
      refetch();
    },
    errorTitle: t("git-containers.undoFailed"),
  });

  return {
    importMutation,
    undoImportMutation,
  };
}
