// Extracted from ./FileStorageTab.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

import { Download, Trash2, Eye, Pencil, ArrowRightLeft, Database } from "lucide-react";
import { FileIcon, formatSize, visibleName } from "./FileStorageSections";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { FileDialogRequest } from "./FileStorageFileDialogs";
import type { StoredFile } from "./FileStorageTabTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog, settingsExportsText } from "@/i18n/catalog/settings-exports";

export interface FileStorageTabContentProps {
  filesLoading: boolean;
  folderFiles: StoredFile[];
  search: string;
  onPreview: (file: StoredFile) => void;
  onDownload: (file: StoredFile) => void;
  /** Ask the file dialogs to rename, move or delete a file. */
  onFileAction: (request: FileDialogRequest) => void;
}

const TYPE_TO_SIZE_COLUMNS: DataTableColumn<StoredFile>[] = [
  {
    id: "type",
    header: "",
    get label() {
      return settingsExportsText("settings-exports.type");
    },
    headerClassName: "w-8",
    className: "pe-0",
    cell: (file) => <FileIcon fileType={file.fileType} fileName={file.fileName} className="h-4 w-4" />,
  },
  {
    id: "name",
    get header() {
      return settingsExportsText("settings-exports.name");
    },
    cell: (file) => (
      <div className="flex flex-col">
        <span className="font-medium text-sm truncate max-w-[260px]">{visibleName(file)}</span>
        {file.displayName && (
          <span className="text-xs text-muted-foreground truncate max-w-[260px]">{file.fileName}</span>
        )}
      </div>
    ),
  },
  {
    id: "size",
    get header() {
      return settingsExportsText("settings-exports.size");
    },
    headerClassName: "w-24",
    className: "text-muted-foreground font-mono text-xs",
    cell: (file) => formatSize(file.fileSize),
  },
];

/** Says the folder is empty or nothing matches. */
function NoFilesMessage({ search }: { search: string }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div className="p-10 text-center text-muted-foreground">
      <Database className="h-10 w-10 mx-auto mb-2 opacity-30" />
      <p className="text-sm">{search ? t("settings-exports.noFilesMatchYour") : t("settings-exports.noFilesInThis")}</p>
    </div>
  );
}

export function FileStorageTabContent({
  filesLoading,
  folderFiles,
  search,
  onPreview,
  onDownload,
  onFileAction,
}: FileStorageTabContentProps) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const { formatDisplayDate } = useDateFormat();
  return (
    <div className="border rounded-md overflow-hidden">
      {filesLoading ? (
        <div className="p-4 space-y-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : folderFiles.length === 0 ? (
        <NoFilesMessage search={search} />
      ) : (
        <DataTable
          columns={[
            ...TYPE_TO_SIZE_COLUMNS,
            {
              id: "uploaded",
              header: t("settings-exports.uploaded"),
              headerClassName: "w-32",
              className: "text-muted-foreground text-xs",
              cell: (file) => formatDisplayDate(file.uploadedAt),
            },
            {
              id: "actions",
              header: t("settings-exports.actions"),
              headerClassName: "text-end w-40",
              phone: "actions",
              cell: (file) => (
                <div className="flex items-center justify-end gap-0.5">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => onPreview(file)}
                    title={t("settings-exports.view")}
                    data-testid={`button-view-${file.id}`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => onFileAction({ kind: "rename", file })}
                    title={t("settings-exports.rename")}
                    data-testid={`button-rename-file-${file.id}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => onFileAction({ kind: "move", file })}
                    title={t("settings-exports.move")}
                    data-testid={`button-move-file-${file.id}`}
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => onDownload(file)}
                    title={t("settings-exports.download")}
                    aria-label={t("settings-exports.download")}
                    data-testid={`button-download-${file.id}`}
                  >
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => onFileAction({ kind: "delete", file })}
                    title={t("settings-exports.delete")}
                    data-testid={`button-delete-file-${file.id}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              ),
            },
          ]}
          rows={folderFiles}
          rowKey={(file) => file.id}
          rowProps={(file) => ({ "data-testid": `row-file-${file.id}` })}
        />
      )}
    </div>
  );
}
