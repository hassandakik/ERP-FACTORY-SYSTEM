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
import { useToast } from "@/hooks/use-toast";
import type { ClientErrorLike } from "@/lib/clientError";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useArrivingDialogRequest, type DialogRequest } from "./useDialogRequest";

export type FolderDialogRequest =
  | { kind: "new" }
  | { kind: "rename"; id: number; name: string }
  | { kind: "delete"; id: number; name: string; hasFiles: boolean };

export interface FileStorageFolderDialogsProps {
  request: DialogRequest<FolderDialogRequest> | null;
  /** Called after a folder was deleted, so the page can leave it if it was selected. */
  onFolderDeleted: (folderId: number) => void;
}

/** New / rename / delete folder dialogs. Own their drafts and mutations. */
export function FileStorageFolderDialogs({ request, onFolderDeleted }: FileStorageFolderDialogsProps) {
  const { toast } = useToast();
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renameFolderOpen, setRenameFolderOpen] = useState(false);
  const [renameFolderId, setRenameFolderId] = useState<number | null>(null);
  const [renameFolderName, setRenameFolderName] = useState("");
  const [deleteFolderId, setDeleteFolderId] = useState<number | null>(null);
  const [deleteFolderName, setDeleteFolderName] = useState("");
  const [deleteFolderHasFiles, setDeleteFolderHasFiles] = useState(false);

  const arrived = useArrivingDialogRequest(request);
  if (arrived?.kind === "new") setNewFolderOpen(true);
  if (arrived?.kind === "rename") {
    setRenameFolderId(arrived.id);
    setRenameFolderName(arrived.name);
    setRenameFolderOpen(true);
  }
  if (arrived?.kind === "delete") {
    setDeleteFolderId(arrived.id);
    setDeleteFolderName(arrived.name);
    setDeleteFolderHasFiles(arrived.hasFiles);
  }

  const onError = (title: string) => (e: ClientErrorLike) => {
    if (!e?._handledGlobally) toast({ title, description: e.message, variant: "destructive" });
  };

  const createFolderMutation = useMutation({
    mutationFn: async (name: string) => apiRequest("POST", "/api/file-folders", { name }),
    onSuccess: () => {
      toast({ title: "Folder created" });
      setNewFolderName("");
      setNewFolderOpen(false);
      queryClient.invalidateQueries({ queryKey: ["/api/file-folders"] });
    },
    onError: onError("Failed"),
  });

  const renameFolderMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) =>
      apiRequest("PATCH", `/api/file-folders/${id}`, { name }),
    onSuccess: () => {
      toast({ title: "Folder renamed" });
      setRenameFolderOpen(false);
      queryClient.invalidateQueries({ queryKey: ["/api/file-folders"] });
    },
    onError: onError("Failed"),
  });

  const deleteFolderMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/file-folders/${id}`),
    onSuccess: (_result, id) => {
      toast({ title: "Folder deleted" });
      setDeleteFolderId(null);
      onFolderDeleted(id);
      queryClient.invalidateQueries({ queryKey: ["/api/file-folders"] });
    },
    onError: (e: ClientErrorLike) => {
      onError("Cannot delete")(e);
      setDeleteFolderId(null);
    },
  });

  return (
    <>
      {/* ── New Folder Dialog ────────────────────────────────────────────────── */}
      <Dialog open={newFolderOpen} onOpenChange={setNewFolderOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>New Folder</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Folder name"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newFolderName.trim()) createFolderMutation.mutate(newFolderName.trim());
            }}
            autoFocus
            data-testid="input-new-folder-name"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewFolderOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!newFolderName.trim() || createFolderMutation.isPending}
              onClick={() => createFolderMutation.mutate(newFolderName.trim())}
              data-testid="button-create-folder-confirm"
            >
              {createFolderMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Rename Folder Dialog ─────────────────────────────────────────────── */}
      <Dialog open={renameFolderOpen} onOpenChange={setRenameFolderOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename Folder</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Folder name"
            value={renameFolderName}
            onChange={(e) => setRenameFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && renameFolderName.trim() && renameFolderId)
                renameFolderMutation.mutate({ id: renameFolderId, name: renameFolderName.trim() });
            }}
            autoFocus
            data-testid="input-rename-folder"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameFolderOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!renameFolderName.trim() || renameFolderMutation.isPending}
              onClick={() => {
                if (renameFolderId) renameFolderMutation.mutate({ id: renameFolderId, name: renameFolderName.trim() });
              }}
              data-testid="button-rename-folder-confirm"
            >
              {renameFolderMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Rename"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Folder Dialog ─────────────────────────────────────────────── */}
      <AlertDialog
        open={deleteFolderId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteFolderId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete folder "{deleteFolderName}"?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteFolderHasFiles
                ? "This folder still has files. Move or delete them before removing the folder."
                : "This folder will be permanently deleted. This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {!deleteFolderHasFiles && (
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground"
                onClick={() => {
                  if (deleteFolderId) deleteFolderMutation.mutate(deleteFolderId);
                }}
                data-testid="button-confirm-delete-folder"
              >
                Delete
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
