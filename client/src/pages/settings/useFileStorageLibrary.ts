import { searchAny } from "@shared/searchNormalization";
import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { useToast } from "@/hooks/use-toast";
import { downloadBlob } from "@/lib/downloadBlob";
import { visibleName } from "./FileStorageSections";
import type { FileFolder, StoredFile } from "./FileStorageTabTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog, settingsExportsText } from "@/i18n/catalog/settings-exports";

export type FolderSelection = number | null | "unfiled";

/** Folders and files of the company file store, plus the files shown for the selected folder. */
export function useFileStorageFiles(selectedFolderId: FolderSelection, search: string) {
  const { data: folders = [], isLoading: foldersLoading } = useQuery<FileFolder[]>({
    queryKey: ["/api/file-folders"],
  });
  const { data: allFiles = [], isLoading: filesLoading } = useQuery<StoredFile[]>({
    queryKey: ["/api/files"],
  });
  const folderFiles = allFiles.filter((f) => {
    const match = selectedFolderId === "unfiled" ? f.folderId == null : f.folderId === selectedFolderId;
    if (!match) return false;
    if (!search.trim()) return true;
    return searchAny(search, visibleName(f));
  });
  return { folders, foldersLoading, allFiles, filesLoading, folderFiles };
}

/** Upload into the selected folder through the hidden file input. */
export function useFileUpload(selectedFolderId: FolderSelection) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const clearChosenFile = () => {
    if (fileInputRef.current) fileInputRef.current.value = "";
  };
  const uploadMutation = useSaveAction({
    mutationFn: async ({ file }: { file: File }) => {
      const formData = new FormData();
      formData.append("file", file);
      if (selectedFolderId !== "unfiled" && selectedFolderId !== null) {
        formData.append("folderId", String(selectedFolderId));
      }
      const res = await fetch("/api/files/upload", { method: "POST", body: formData, credentials: "include" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || settingsExportsText("settings-exports.uploadFailed"));
      }
      return res.json();
    },
    invalidate: [["/api/files"]],
    success: t("settings-exports.fileUploaded"),
    onSaved: clearChosenFile,
    // Also after a failure, so choosing the same file again retries it.
    onFailed: clearChosenFile,
    errorTitle: t("settings-exports.uploadFailed"),
  });
  return {
    fileInputRef,
    upload: (file: File) => uploadMutation.mutate({ file }),
    isUploading: uploadMutation.isPending,
  };
}

/** The visible name, keeping the stored file's extension when a rename left it out. */
function downloadName(file: StoredFile): string {
  const extension = /\.[a-z0-9]+$/i.exec(file.fileName)?.[0] ?? "";
  const name = visibleName(file);
  return name.toLowerCase().endsWith(extension.toLowerCase()) ? name : name + extension;
}

/** Download a stored file under its visible name. */
export function useFileDownload() {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const { toast } = useToast();
  return async (file: StoredFile) => {
    try {
      const res = await fetch(`/api/files/${file.id}/download`, { credentials: "include" });
      if (!res.ok) throw new Error(settingsExportsText("settings-exports.downloadFailed"));
      const blob = await res.blob();
      downloadBlob(blob, downloadName(file));
    } catch {
      toast({ title: t("settings-exports.downloadFailed"), variant: "destructive" });
    }
  };
}
