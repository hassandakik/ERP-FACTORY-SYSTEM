import { FolderOpen, Folder, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

interface FileFolder {
  id: number;
  name: string;
  companyId: number;
  createdAt: string;
}

interface StoredFile {
  id: number;
  folderId: number | null;
  fileName: string;
  displayName: string | null;
  fileType: string;
  fileSize: number;
  description: string | null;
  uploadedBy: string | null;
  uploadedAt: string;
}

/** Opens the folder's name for editing. */
function RenameFolderButton({
  onRename,
  folder,
}: {
  onRename: (id: number, name: string) => void;
  folder: FileFolder;
}) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <Button
      size="icon"
      variant="ghost"
      className="h-6 w-6"
      onClick={() => onRename(folder.id, folder.name)}
      data-testid={`button-rename-folder-${folder.id}`}
      title={t("settings-exports.renameFolder2")}
      aria-label={t("settings-exports.renameFolder3", { name: String(folder.name) })}
    >
      <Pencil className="h-3 w-3" />
    </Button>
  );
}

export function FolderList({
  selectedFolderId,
  setSelectedFolderId,
  allFiles,
  folders,
  foldersLoading,
  onRename,
  onDelete,
  onNewFolder,
}: {
  selectedFolderId: number | null | "unfiled";
  setSelectedFolderId: (id: number | null | "unfiled") => void;
  allFiles: StoredFile[];
  folders: FileFolder[];
  foldersLoading: boolean;
  onRename: (id: number, name: string) => void;
  onDelete: (id: number, name: string, hasFiles: boolean) => void;
  onNewFolder: () => void;
}) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const fileCountForFolder = (id: number | null) =>
    allFiles.filter((f) => (id === null ? f.folderId == null : f.folderId === id)).length;

  return (
    <div className="w-full sm:w-52 shrink-0 flex flex-col gap-1">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide px-1 mb-1">
        {t("settings-exports.folders")}
      </p>

      {/* Unfiled */}
      <button
        className={`flex items-center gap-2 w-full px-2 py-1.5 rounded-md text-sm text-start hover-elevate ${selectedFolderId === "unfiled" ? "bg-accent text-accent-foreground" : ""}`}
        onClick={() => setSelectedFolderId("unfiled")}
        data-testid="button-folder-unfiled"
      >
        <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="flex-1 truncate">{t("settings-exports.unfiled")}</span>
        <Badge variant="secondary" className="text-xs px-1.5 py-0 shrink-0">
          {fileCountForFolder(null)}
        </Badge>
      </button>

      {/* Created folders */}
      {foldersLoading ? (
        <FoldersLoading />
      ) : (
        folders.map((folder) => (
          <div key={folder.id} className="group flex items-center gap-1 w-full">
            <button
              className={`flex items-center gap-2 flex-1 min-w-0 px-2 py-1.5 rounded-md text-sm text-start hover-elevate ${selectedFolderId === folder.id ? "bg-accent text-accent-foreground" : ""}`}
              onClick={() => setSelectedFolderId(folder.id)}
              data-testid={`button-folder-${folder.id}`}
            >
              <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="flex-1 truncate">{folder.name}</span>
              <Badge variant="secondary" className="text-xs px-1.5 py-0 shrink-0">
                {fileCountForFolder(folder.id)}
              </Badge>
            </button>
            <div className="invisible group-hover:visible touch:visible [@media(hover:none)]:visible flex items-center gap-0.5 shrink-0">
              <RenameFolderButton onRename={onRename} folder={folder} />
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                onClick={() => onDelete(folder.id, folder.name, fileCountForFolder(folder.id) > 0)}
                data-testid={`button-delete-folder-${folder.id}`}
                title={t("settings-exports.deleteFolder2")}
                aria-label={t("settings-exports.deleteFolder3", { name: String(folder.name) })}
              >
                <Trash2 className="h-3 w-3 text-destructive" />
              </Button>
            </div>
          </div>
        ))
      )}

      <Button variant="outline" size="sm" className="mt-2 w-full" onClick={onNewFolder} data-testid="button-new-folder">
        <FolderPlus className="h-4 w-4 me-2" />
        {t("settings-exports.newFolder")}
      </Button>
    </div>
  );
}

function FoldersLoading() {
  return (
    <div className="space-y-1 px-1">
      {[1, 2].map((i) => (
        <Skeleton key={i} className="h-7 w-full" />
      ))}
    </div>
  );
}
