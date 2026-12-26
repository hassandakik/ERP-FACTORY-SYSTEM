import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type { ClientErrorLike } from "@/lib/clientError";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { visibleName } from "./FileStorageSections";
import type { FileFolder, StoredFile } from "./FileStorageTabTypes";
import { useArrivingDialogRequest, type DialogRequest } from "./useDialogRequest";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog, settingsExportsText } from "@/i18n/catalog/settings-exports";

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
  const { toast } = useToast();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      toast({ title: successTitle });
      onDone();
      void queryClient.invalidateQueries({ queryKey: ["/api/files"] });
    },
    onError: (e: ClientErrorLike) => {
      if (!e?._handledGlobally)
        toast({ title: t("settings-exports.updateFailed"), description: e.message, variant: "destructive" });
    },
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
      value={name}
      onValueChange={setName}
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
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("settings-exports.moveFile")}</DialogTitle>
        </DialogHeader>
        <Select value={target} onValueChange={setTarget}>
          <SelectTrigger aria-label={t("settings-exports.selectFolder")} data-testid="select-move-destination">
            <SelectValue placeholder={t("settings-exports.selectFolder")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="unfiled">{t("settings-exports.unfiled")}</SelectItem>
            {folders.map((f) => (
              <SelectItem key={f.id} value={String(f.id)}>
                {f.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("settings-exports.cancel")}
          </Button>
          <Button
            disabled={moveFileMutation.isPending}
            onClick={() => {
              if (!fileId) return;
              moveFileMutation.mutate({ id: fileId, folderId: target === "unfiled" ? null : parseInt(target) });
            }}
            data-testid="button-move-file-confirm"
          >
            {moveFileMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              settingsExportsText("settings-exports.move")
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
  value: string;
  onValueChange: (value: string) => void;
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
  value,
  onValueChange,
  onSubmit,
  pending,
  confirmLabel,
  testIds,
}: FileStorageNameDialogProps) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <Input
          aria-label={placeholder}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && value.trim()) onSubmit(value.trim());
          }}
          autoFocus
          data-testid={testIds.input}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("settings-exports.cancel")}
          </Button>
          <Button
            disabled={!value.trim() || pending}
            onClick={() => onSubmit(value.trim())}
            data-testid={testIds.confirm}
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
