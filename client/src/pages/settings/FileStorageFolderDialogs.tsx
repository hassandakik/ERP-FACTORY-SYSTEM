import { useState } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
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
import { apiRequest } from "@/lib/queryClient";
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
  const [open, setOpen] = useState(false);
  if (useArrivingDialogRequest(request)?.kind === "new") setOpen(true);

  const createFolderMutation = useSaveAction({
    mutationFn: async (folderName: string) => apiRequest("POST", "/api/file-folders", { name: folderName }),
    invalidate: [["/api/file-folders"]],
    success: t("settings-exports.folderCreated"),
    onSaved: () => {
      setOpen(false);
    },
    errorTitle: t("settings-exports.saveFailed"),
  });

  return (
    <FileStorageNameDialog
      open={open}
      onOpenChange={setOpen}
      title={t("settings-exports.newFolder")}
      placeholder={t("settings-exports.folderName")}
      initialName=""
      onSubmit={(folderName) => createFolderMutation.mutate(folderName)}
      pending={createFolderMutation.isPending}
      confirmLabel={t("settings-exports.create")}
      testIds={{ input: "input-new-folder-name", confirm: "button-create-folder-confirm" }}
    />
  );
}

function RenameFolderDialog({ request }: { request: FolderRequest }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const [open, setOpen] = useState(false);
  const [folderId, setFolderId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const arrived = useArrivingDialogRequest(request);
  if (arrived?.kind === "rename") {
    setFolderId(arrived.id);
    setName(arrived.name);
    setOpen(true);
  }

  const renameFolderMutation = useSaveAction({
    mutationFn: async ({ id, name: folderName }: { id: number; name: string }) =>
      apiRequest("PATCH", `/api/file-folders/${id}`, { name: folderName }),
    invalidate: [["/api/file-folders"]],
    success: t("settings-exports.folderRenamed"),
    onSaved: () => {
      setOpen(false);
    },
    errorTitle: t("settings-exports.saveFailed"),
  });

  return (
    <FileStorageNameDialog
      open={open}
      onOpenChange={setOpen}
      title={t("settings-exports.renameFolder")}
      placeholder={t("settings-exports.folderName")}
      initialName={name}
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
  const [folderId, setFolderId] = useState<number | null>(null);
  // The name and file flag stay while the dialog animates closed.
  const [folder, setFolder] = useState({ name: "", hasFiles: false });
  const arrived = useArrivingDialogRequest(request);
  if (arrived?.kind === "delete") {
    setFolderId(arrived.id);
    setFolder({ name: arrived.name, hasFiles: arrived.hasFiles });
  }

  const deleteFolderMutation = useSaveAction({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/file-folders/${id}`),
    invalidate: [["/api/file-folders"]],
    success: t("settings-exports.folderDeleted"),
    onSaved: (_result, id) => {
      setFolderId(null);
      onFolderDeleted(id);
    },
    onFailed: () => setFolderId(null),
    errorTitle: t("settings-exports.cannotDelete"),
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
