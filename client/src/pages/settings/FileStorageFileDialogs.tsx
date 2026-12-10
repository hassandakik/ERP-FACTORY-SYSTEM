import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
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

export type FileDialogRequest = { kind: "rename" | "move" | "delete"; file: StoredFile };

export interface FileStorageFileDialogsProps {
  request: DialogRequest<FileDialogRequest> | null;
  folders: FileFolder[];
}

/** Rename / move / delete file dialogs. Own their drafts and mutations. */
export function FileStorageFileDialogs({ request, folders }: FileStorageFileDialogsProps) {
  const { toast } = useToast();
  const [renameFileOpen, setRenameFileOpen] = useState(false);
  const [renameFileId, setRenameFileId] = useState<number | null>(null);
  const [renameFileName, setRenameFileName] = useState("");
  const [deleteFileId, setDeleteFileId] = useState<number | null>(null);
  const [deleteFileName, setDeleteFileName] = useState("");
  const [moveFileOpen, setMoveFileOpen] = useState(false);
  const [moveFileId, setMoveFileId] = useState<number | null>(null);
  const [moveFolderTarget, setMoveFolderTarget] = useState<string>("unfiled");

  const arrived = useArrivingDialogRequest(request);
  if (arrived?.kind === "rename") {
    setRenameFileId(arrived.file.id);
    setRenameFileName(visibleName(arrived.file));
    setRenameFileOpen(true);
  }
  if (arrived?.kind === "move") {
    setMoveFileId(arrived.file.id);
    setMoveFolderTarget(arrived.file.folderId ? String(arrived.file.folderId) : "unfiled");
    setMoveFileOpen(true);
  }
  if (arrived?.kind === "delete") {
    setDeleteFileId(arrived.file.id);
    setDeleteFileName(visibleName(arrived.file));
  }

  const onError = (e: ClientErrorLike) => {
    if (!e?._handledGlobally) toast({ title: "Failed", description: e.message, variant: "destructive" });
  };

  const renameFileMutation = useMutation({
    mutationFn: async ({ id, displayName }: { id: number; displayName: string }) =>
      apiRequest("PATCH", `/api/files/${id}`, { displayName }),
    onSuccess: () => {
      toast({ title: "File renamed" });
      setRenameFileOpen(false);
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
    },
    onError,
  });

  const moveFileMutation = useMutation({
    mutationFn: async ({ id, folderId }: { id: number; folderId: number | null }) =>
      apiRequest("PATCH", `/api/files/${id}`, { folderId }),
    onSuccess: () => {
      toast({ title: "File moved" });
      setMoveFileOpen(false);
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
    },
    onError,
  });

  const deleteFileMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/files/${id}`),
    onSuccess: () => {
      toast({ title: "File deleted" });
      setDeleteFileId(null);
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
    },
    onError,
  });

  return (
    <>
      {/* ── Rename File Dialog ───────────────────────────────────────────────── */}
      <Dialog open={renameFileOpen} onOpenChange={setRenameFileOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename File</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Display name"
            value={renameFileName}
            onChange={(e) => setRenameFileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && renameFileName.trim() && renameFileId)
                renameFileMutation.mutate({ id: renameFileId, displayName: renameFileName.trim() });
            }}
            autoFocus
            data-testid="input-rename-file"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameFileOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!renameFileName.trim() || renameFileMutation.isPending}
              onClick={() => {
                if (renameFileId) renameFileMutation.mutate({ id: renameFileId, displayName: renameFileName.trim() });
              }}
              data-testid="button-rename-file-confirm"
            >
              {renameFileMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Rename"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Move File Dialog ─────────────────────────────────────────────────── */}
      <Dialog open={moveFileOpen} onOpenChange={setMoveFileOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Move File</DialogTitle>
          </DialogHeader>
          <Select value={moveFolderTarget} onValueChange={setMoveFolderTarget}>
            <SelectTrigger data-testid="select-move-destination">
              <SelectValue placeholder="Select folder..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unfiled">Unfiled</SelectItem>
              {folders.map((f) => (
                <SelectItem key={f.id} value={String(f.id)}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoveFileOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={moveFileMutation.isPending}
              onClick={() => {
                if (!moveFileId) return;
                const folderId = moveFolderTarget === "unfiled" ? null : parseInt(moveFolderTarget);
                moveFileMutation.mutate({ id: moveFileId, folderId });
              }}
              data-testid="button-move-file-confirm"
            >
              {moveFileMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Move"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete File Dialog ───────────────────────────────────────────────── */}
      <AlertDialog
        open={deleteFileId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteFileId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete file?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteFileName}" will be permanently deleted. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground"
              onClick={() => {
                if (deleteFileId) deleteFileMutation.mutate(deleteFileId);
              }}
              data-testid="button-confirm-delete-file"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
