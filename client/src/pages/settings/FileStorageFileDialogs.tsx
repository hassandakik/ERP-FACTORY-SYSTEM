import { useState } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField, FormTextField } from "@/components/form-dialog/FormDialogFields";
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
import { visibleName } from "./FileStorageSections";
import type { FileFolder, StoredFile } from "./FileStorageTabTypes";
import { useArrivingDialogRequest, type DialogRequest } from "./useDialogRequest";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

export type FileDialogRequest = { kind: "rename" | "move" | "delete"; file: StoredFile };

export interface FileStorageFileDialogsProps {
  request: DialogRequest<FileDialogRequest> | null;
  folders: FileFolder[];
}

type FileRequest = DialogRequest<FileDialogRequest> | null;

/** A file mutation that toasts, closes its dialog and refreshes the file list on success. */
function useFileMutation<Variables>(
  mutationFn: (variables: Variables) => Promise<unknown>,
  successTitle: string,
  onDone: () => void
) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return useSaveAction({
    mutationFn,
    invalidate: [["/api/files"]],
    success: successTitle,
    onSaved: () => {
      onDone();
    },
    errorTitle: t("settings-exports.updateFailed"),
  });
}

/** Rename / move / delete file dialogs. Each owns its draft and mutation. */
export function FileStorageFileDialogs({ request, folders }: FileStorageFileDialogsProps) {
  return (
    <>
      <RenameFileDialog request={request} />
      <MoveFileDialog request={request} folders={folders} />
      <DeleteFileDialog request={request} />
    </>
  );
}

function RenameFileDialog({ request }: { request: FileRequest }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const [open, setOpen] = useState(false);
  const [fileId, setFileId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const arrived = useArrivingDialogRequest(request);
  if (arrived?.kind === "rename") {
    setFileId(arrived.file.id);
    setName(visibleName(arrived.file));
    setOpen(true);
  }
  const renameFileMutation = useFileMutation(
    async ({ id, displayName }: { id: number; displayName: string }) =>
      apiRequest("PATCH", `/api/files/${id}`, { displayName }),
    t("settings-exports.fileRenamed"),
    () => setOpen(false)
  );
  return (
    <FileStorageNameDialog
      open={open}
      onOpenChange={setOpen}
      title={t("settings-exports.renameFile")}
      placeholder={t("settings-exports.displayName")}
      initialName={name}
      onSubmit={(displayName) => {
        if (fileId) renameFileMutation.mutate({ id: fileId, displayName });
      }}
      pending={renameFileMutation.isPending}
      confirmLabel={t("settings-exports.rename")}
      testIds={{ input: "input-rename-file", confirm: "button-rename-file-confirm" }}
    />
  );
}

function MoveFileDialog({ request, folders }: { request: FileRequest; folders: FileFolder[] }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const [open, setOpen] = useState(false);
  const [fileId, setFileId] = useState<number | null>(null);
  const [target, setTarget] = useState<string>("unfiled");
  const arrived = useArrivingDialogRequest(request);
  if (arrived?.kind === "move") {
    setFileId(arrived.file.id);
    setTarget(arrived.file.folderId ? String(arrived.file.folderId) : "unfiled");
    setOpen(true);
  }
  const moveFileMutation = useFileMutation(
    async ({ id, folderId }: { id: number; folderId: number | null }) =>
      apiRequest("PATCH", `/api/files/${id}`, { folderId }),
    t("settings-exports.fileMoved"),
    () => setOpen(false)
  );
  const form = useForm({ defaultValues: { folder: target } });
  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      form={form}
      resetValues={{ folder: target }}
      confirmDiscard={false}
      onSubmit={({ folder }) => {
        if (!fileId) return;
        moveFileMutation.mutate({ id: fileId, folderId: folder === "unfiled" ? null : parseInt(folder) });
      }}
      pending={moveFileMutation.isPending}
      title={t("settings-exports.moveFile")}
      contentClassName="max-w-sm"
      cancel={{ label: t("settings-exports.cancel") }}
      submit={{
        label: t("settings-exports.move"),
        pendingLabel: t("settings-exports.move"),
        testId: "button-move-file-confirm",
      }}
    >
      <FormSelectField
        control={form.control}
        name="folder"
        label={<span className="sr-only">{t("settings-exports.selectFolder")}</span>}
        placeholder={t("settings-exports.selectFolder")}
        options={[
          { value: "unfiled", label: t("settings-exports.unfiled") },
          ...folders.map((folder) => ({ value: String(folder.id), label: folder.name })),
        ]}
        testId="select-move-destination"
      />
    </FormDialog>
  );
}

function DeleteFileDialog({ request }: { request: FileRequest }) {
  const { t, tNode } = useModuleTranslation(settingsExportsCatalog);
  const [fileId, setFileId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const arrived = useArrivingDialogRequest(request);
  if (arrived?.kind === "delete") {
    setFileId(arrived.file.id);
    setName(visibleName(arrived.file));
  }
  const deleteFileMutation = useFileMutation(
    async (id: number) => apiRequest("DELETE", `/api/files/${id}`),
    t("settings-exports.fileDeleted"),
    () => setFileId(null)
  );
  return (
    <AlertDialog
      open={fileId !== null}
      onOpenChange={(open) => {
        if (!open) setFileId(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("settings-exports.deleteFile")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("settings-exports.willBePermanentlyDeleted", { name })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("settings-exports.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground"
            onClick={() => {
              if (fileId) deleteFileMutation.mutate(fileId);
            }}
            data-testid="button-confirm-delete-file"
          >
            {t("settings-exports.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export interface FileStorageNameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  placeholder: string;
  /** The name shown when the dialog opens. */
  initialName: string;
  /** Called with the trimmed name (Enter or the confirm button, when the name is not blank). */
  onSubmit: (name: string) => void;
  pending: boolean;
  confirmLabel: string;
  testIds: { input: string; confirm: string };
}

/** The one-field name dialog used to create or rename a folder and to rename a file. */
export function FileStorageNameDialog({
  open,
  onOpenChange,
  title,
  placeholder,
  initialName,
  onSubmit,
  pending,
  confirmLabel,
  testIds,
}: FileStorageNameDialogProps) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const form = useForm({ defaultValues: { name: initialName } });
  const blank = !form.watch("name").trim();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      resetValues={{ name: initialName }}
      confirmDiscard={false}
      onSubmit={({ name }) => onSubmit(name.trim())}
      pending={pending}
      submit={{ disabled: blank, label: confirmLabel, pendingLabel: confirmLabel, testId: testIds.confirm }}
      title={title}
      contentClassName="max-w-sm"
      cancel={{ label: t("settings-exports.cancel") }}
    >
      <FormTextField
        control={form.control}
        name="name"
        label={<span className="sr-only">{placeholder}</span>}
        inputProps={{ placeholder, autoFocus: true }}
        testId={testIds.input}
      />
    </FormDialog>
  );
}
