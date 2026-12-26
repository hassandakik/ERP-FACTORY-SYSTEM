import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Upload, Loader2, ChevronRight } from "lucide-react";
import { PreviewModal } from "./FileStorageSections";
import { FolderList } from "./FolderList";
import { FileStorageTabContent } from "./FileStorageTabContent";
import { FileStorageFileDialogs, type FileDialogRequest } from "./FileStorageFileDialogs";
import { FileStorageFolderDialogs, type FolderDialogRequest } from "./FileStorageFolderDialogs";
import { useDialogRequester } from "./useDialogRequest";
import { useFilePreview } from "./useFilePreview";
import { useFileDownload, useFileStorageFiles, useFileUpload, type FolderSelection } from "./useFileStorageLibrary";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog, settingsExportsText } from "@/i18n/catalog/settings-exports";

/** Finds files by name. */
function FileSearchField({ search, setSearch }: { search: string; setSearch: Dispatch<SetStateAction<string>> }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <SearchField
      placeholder={t("settings-exports.searchFiles")}
      value={search}
      onValueChange={setSearch}
      wrapperClassName="max-sm:flex-1 max-sm:basis-full sm:w-44"
      className="h-8 text-sm"
      data-testid="input-file-search"
    />
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export function FileStorageTab() {
  const { t, tNode } = useModuleTranslation(settingsExportsCatalog);
  const [selectedFolderId, setSelectedFolderId] = useState<FolderSelection>("unfiled");
  const [search, setSearch] = useState("");
  const { folders, foldersLoading, allFiles, filesLoading, folderFiles } = useFileStorageFiles(
    selectedFolderId,
    search
  );
  const { fileInputRef, upload, isUploading } = useFileUpload(selectedFolderId);
  const handleDownload = useFileDownload();
  const { preview, openPreview, closePreview } = useFilePreview();
  const [folderRequest, requestFolderDialog] = useDialogRequester<FolderDialogRequest>();
  const [fileRequest, requestFileDialog] = useDialogRequester<FileDialogRequest>();

  const currentFolderName =
    selectedFolderId === "unfiled"
      ? settingsExportsText("settings-exports.unfiled")
      : (folders.find((f) => f.id === selectedFolderId)?.name ?? settingsExportsText("settings-exports.files"));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Upload className="h-5 w-5" />
        <SectionHeading>{t("settings-exports.fileStorage")}</SectionHeading>
      </div>

      <div className="flex flex-col gap-4 sm:min-h-[600px] sm:flex-row">
        {/* ── Left: Folder List ────────────────────────────────────────────── */}
        <FolderList
          selectedFolderId={selectedFolderId}
          setSelectedFolderId={setSelectedFolderId}
          allFiles={allFiles}
          folders={folders}
          foldersLoading={foldersLoading}
          onRename={(id, name) => requestFolderDialog({ kind: "rename", id, name })}
          onDelete={(id, name, hasFiles) => requestFolderDialog({ kind: "delete", id, name, hasFiles })}
          onNewFolder={() => requestFolderDialog({ kind: "new" })}
        />

        {/* ── Right: File Area ─────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 flex flex-col gap-3">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-sm font-medium flex-1">
              <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
              {currentFolderName}
              <span className="text-muted-foreground font-normal text-xs">
                {tNode("settings-exports.files", { count: folderFiles.length })}
              </span>
            </div>
            <FileSearchField search={search} setSearch={setSearch} />
            <Button
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              data-testid="button-upload-file"
            >
              {isUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin me-2" />
                  {t("settings-exports.uploading")}
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 me-2" />
                  {t("settings-exports.upload")}
                </>
              )}
            </Button>
            <HiddenFileInput fileInputRef={fileInputRef} upload={upload} />
          </div>

          {/* File list */}
          <FileStorageTabContent
            filesLoading={filesLoading}
            folderFiles={folderFiles}
            search={search}
            onPreview={(file) => void openPreview(file)}
            onDownload={(file) => void handleDownload(file)}
            onFileAction={requestFileDialog}
          />
        </div>
      </div>

      {/* ── Preview Modal ────────────────────────────────────────────────────── */}
      <PreviewModal preview={preview} onClose={closePreview} onDownload={(file) => void handleDownload(file)} />

      <FileStorageFolderDialogs
        request={folderRequest}
        onFolderDeleted={(id) => {
          if (selectedFolderId === id) setSelectedFolderId("unfiled");
        }}
      />
      <FileStorageFileDialogs request={fileRequest} folders={folders} />
    </div>
  );
}

function HiddenFileInput({
  fileInputRef,
  upload,
}: {
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  upload: (file: File) => void;
}) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <input
      ref={fileInputRef}
      type="file"
      className="hidden"
      accept=".pdf,.jpg,.jpeg,.png,.webp,.xls,.xlsx,.csv,.doc,.docx,.txt,.gif,.bmp,.svg"
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) upload(file);
      }}
      aria-label={t("settings-exports.upload")}
      data-testid="input-file-picker"
    />
  );
}
