// Extracted from ./WhatsAppModal.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";

import { DataTable } from "@/components/ui/data-table";

import { Eye, RefreshCw } from "lucide-react";
import type { WaFileWithChecked } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

const fileCheckbox = (f: { id: string; name: string }) => ({
  "aria-label": f.name,
  "data-testid": `checkbox-file-${f.id}`,
});

const FILE_NAME_TO_ACTIONS_COLUMNS: DataTableColumn<WaFileWithChecked>[] = [
  {
    id: "fileName",
    header: <FactoryLoadingMessage k="factory-loading.fileName" />,
    className: "text-sm font-medium",
    cell: (f) => (
      <>
        {f.name}
        {!f.available && f.unavailableReason && (
          <span className="ms-2 text-xs text-muted-foreground italic">({f.unavailableReason})</span>
        )}
      </>
    ),
  },
  {
    id: "type",
    header: <FactoryLoadingMessage k="factory-loading.type" />,
    cell: (f) => (
      <Badge variant="outline" className="text-xs">
        {f.fileType}
      </Badge>
    ),
  },
  {
    id: "source",
    header: <FactoryLoadingMessage k="factory-loading.source" />,
    className: "text-xs text-muted-foreground",
    cell: (f) => f.source,
  },
  {
    id: "actions",
    header: "",
    get label() {
      return factoryLoadingText("factory-loading.actions");
    },
    headerClassName: "w-10",
    cell: (f) =>
      f.available &&
      f.fileUrl && (
        <Button size="icon" variant="ghost" asChild>
          <a
            href={f.fileUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={factoryLoadingText("factory-loading.viewDocument")}
          >
            <Eye className="h-3.5 w-3.5" />
          </a>
        </Button>
      ),
  },
];

export function WhatsAppModalFileList({
  checkedCount,
  handleRefresh,
  files,
  toggleFile,
}: {
  checkedCount: number;
  handleRefresh: () => void;
  files: WaFileWithChecked[];
  toggleFile: (id: string) => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {tNode("factory-loading.filesToIncludeSelected", { checkedCount })}
        </p>
        <Button type="button" size="sm" variant="ghost" onClick={handleRefresh} data-testid="button-refresh-files">
          <RefreshCw className="h-3.5 w-3.5 me-1" /> {t("factory-loading.refreshFiles")}
        </Button>
      </div>
      <DataTable
        columns={[
          {
            id: "send",
            header: t("factory-loading.send"),
            headerClassName: "w-10",
            cell: (f) => (
              <Checkbox
                checked={f.checked && f.available}
                disabled={!f.available}
                onCheckedChange={() => f.available && toggleFile(f.id)}
                {...fileCheckbox(f)}
              />
            ),
          },
          ...FILE_NAME_TO_ACTIONS_COLUMNS,
        ]}
        rows={files}
        rowKey={(f) => f.id}
        rowProps={(f) => ({
          "data-testid": `row-wa-file-${f.id}`,
          className: !f.checked || !f.available ? "opacity-50" : "",
        })}
        mobileLayout="scroll"
      />
    </div>
  );
}
