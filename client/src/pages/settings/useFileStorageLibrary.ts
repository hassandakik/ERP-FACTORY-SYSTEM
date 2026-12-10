import { searchAny } from "@shared/searchNormalization";
import { useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import type { ClientErrorLike } from "@/lib/clientError";
import { downloadBlob } from "@/lib/downloadBlob";
import { queryClient } from "@/lib/queryClient";
import { visibleName } from "./FileStorageSections";
import type { FileFolder, StoredFile } from "./FileStorageTabTypes";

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
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadMutation = useMutation({
    mutationFn: async ({ file }: { file: File }) => {
      const formData = new FormData();
      formData.append("file", file);
      if (selectedFolderId !== "unfiled" && selectedFolderId !== null) {
        formData.append("folderId", String(selectedFolderId));
      }
      const res = await fetch("/api/files/upload", { method: "POST", body: formData, credentials: "include" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "File uploaded" });
      if (fileInputRef.current) fileInputRef.current.value = "";
      void queryClient.invalidateQueries({ queryKey: ["/api/files"] });
    },
    onError: (e: ClientErrorLike) => {
      if (!e?._handledGlobally) toast({ title: "Upload failed", description: e.message, variant: "destructive" });
    },
  });
  return {
    fileInputRef,
    upload: (file: File) => uploadMutation.mutate({ file }),
    isUploading: uploadMutation.isPending,
  };
}

/** Download a stored file under its visible name. */
export function useFileDownload() {
  const { toast } = useToast();
  return async (file: StoredFile) => {
    try {
      const res = await fetch(`/api/files/${file.id}/download`, { credentials: "include" });
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      downloadBlob(blob, visibleName(file));
    } catch {
      toast({ title: "Download failed", variant: "destructive" });
    }
  };
}
