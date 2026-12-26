import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import type { ClientErrorLike } from "@/lib/clientError";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { FileStorageNameDialog } from "./FileStorageFileDialogs";
import { useArrivingDialogRequest, type DialogRequest } from "./useDialogRequest";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

export type FolderDialogRequest =
  | { kind: "new" }
  | { kind: "rename"; id: number; name: string }
  | { kind: "delete"; id: number; name: string; hasFiles: boolean };

export interface FileStorageFolderDialogsProps {
  request: DialogRequest<FolderDialogRequest> | null;
  /** Called after a folder was deleted, so the page can leave it if it was selected. */
  onFolderDeleted: (folderId: number) => void;
}

type FolderRequest = DialogRequest<FolderDialogRequest> | null;

function useFailureToast() {
  const { toast } = useToast();
  return (title: string) => (e: ClientErrorLike) => {
    if (!e?._handledGlobally) toast({ title, description: e.message, variant: "destructive" });
  };
}

/** New / rename / delete folder dialogs. Each owns its draft and mutation. */
export function FileStorageFolderDialogs({ request, onFolderDeleted }: FileStorageFolderDialogsProps) {
  return (
    <>
      <NewFolderDialog request={request} />
      <RenameFolderDialog request={request} />
      <DeleteFolderDialog request={request} onFolderDeleted={onFolderDeleted} />
    </>
  );
}

function NewFolderDialog({ request }: { request: FolderRequest }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const { toast } = useToast();
  const onError = useFailureToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (useArrivingDialogRequest(request)?.kind === "new") setOpen(true);

  const createFolderMutation = useMutation({
    mutationFn: async (folderName: string) => apiRequest("POST", "/api/file-folders", { name: folderName }),
    onSuccess: () => {
      toast({ title: t("settings-exports.folderCreated") });
      setName("");
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["/api/file-folders"] });
    },
    onError: onError(t("settings-exports.failed")),
  });

  return (
    <FileStorageNameDialog
      open={open}
      onOpenChange={setOpen}
      title={t("settings-exports.newFolder")}
      placeholder={t("settings-exports.folderName")}
      value={name}
      onValueChange={setName}
      onSubmit={(folderName) => createFolderMutation.mutate(folderName)}
      pending={createFolderMutation.isPending}
      confirmLabel={t("settings-exports.create")}
      testIds={{ input: "input-new-folder-name", confirm: "button-create-folder-confirm" }}
    />
  );
}

function RenameFolderDialog({ request }: { request: FolderRequest }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const { toast } = useToast();
  const onError = useFailureToast();
  const [open, setOpen] = useState(false);
  const [folderId, setFolderId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const arrived = useArrivingDialogRequest(request);
  if (arrived?.kind === "rename") {
    setFolderId(arrived.id);
    setName(arrived.name);
    setOpen(true);
  }

  const renameFolderMutation = useMutation({
    mutationFn: async ({ id, name: folderName }: { id: number; name: string }) =>
      apiRequest("PATCH", `/api/file-folders/${id}`, { name: folderName }),
    onSuccess: () => {
      toast({ title: t("settings-exports.folderRenamed") });
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["/api/file-folders"] });
    },
    onError: onError(t("settings-exports.failed")),
  });

  return (
    <FileStorageNameDialog
      open={open}
      onOpenChange={setOpen}
      title={t("settings-exports.renameFolder")}
      placeholder={t("settings-exports.folderName")}
      value={name}
      onValueChange={setName}
      onSubmit={(folderName) => {
        if (folderId) renameFolderMutation.mutate({ id: folderId, name: folderName });
      }}
      pending={renameFolderMutation.isPending}
      confirmLabel={t("settings-exports.rename")}
      testIds={{ input: "input-rename-folder", confirm: "button-rename-folder-confirm" }}
    />
  );
}

function DeleteFolderDialog({
  request,
  onFolderDeleted,
}: {
  request: FolderRequest;
  onFolderDeleted: (folderId: number) => void;
}) {
  const { t, tNode } = useModuleTranslation(settingsExportsCatalog);
  const { toast } = useToast();
  const onError = useFailureToast();
  const [folderId, setFolderId] = useState<number | null>(null);
  // The name and file flag stay while the dialog animates closed.
  const [folder, setFolder] = useState({ name: "", hasFiles: false });
  const arrived = useArrivingDialogRequest(request);
  if (arrived?.kind === "delete") {
    setFolderId(arrived.id);
    setFolder({ name: arrived.name, hasFiles: arrived.hasFiles });
  }

  const deleteFolderMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/file-folders/${id}`),
    onSuccess: (_result, id) => {
      toast({ title: t("settings-exports.folderDeleted") });
      setFolderId(null);
      onFolderDeleted(id);
      void queryClient.invalidateQueries({ queryKey: ["/api/file-folders"] });
    },
    onError: (e: ClientErrorLike) => {
      onError(t("settings-exports.cannotDelete"))(e);
      setFolderId(null);
    },
  });

  return (
    <AlertDialog
      open={folderId !== null}
      onOpenChange={(open) => {
        if (!open) setFolderId(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tNode("settings-exports.deleteFolder", { name: folder.name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {folder.hasFiles ? t("settings-exports.thisFolderStillHas") : t("settings-exports.thisFolderWillBe")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("settings-exports.cancel")}</AlertDialogCancel>
          {!folder.hasFiles && (
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground"
              onClick={() => {
                if (folderId) deleteFolderMutation.mutate(folderId);
              }}
              data-testid="button-confirm-delete-folder"
            >
              {t("settings-exports.delete")}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
