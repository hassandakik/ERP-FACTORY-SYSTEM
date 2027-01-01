// Columns of a shipping record's documents (./DocumentsModalDialog.tsx).
import type { UseMutationResult } from "@tanstack/react-query";
import { Download, Eye, Trash2 } from "lucide-react";
import { confirmDestructive } from "@/components/ConfirmHost";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DataTableColumn } from "@/components/ui/data-table";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { ClientErrorLike } from "@/lib/clientError";
import { voidAsync } from "@/lib/voidAsync";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";
import type { ShippingDocument } from "../types";

const removeDocButton = (id: number) => ({
  "aria-label": factoryLoadingText("factory-loading.remove2"),
  "data-testid": `button-remove-doc-${id}`,
});

interface DocumentColumnContext {
  t: typeof factoryLoadingText;
  recordChanges: ExistingRecordChangeAccess;
  deleteMutation: UseMutationResult<{ deletedId: number }, ClientErrorLike, number, unknown>;
  fmtSize: (bytes: number | null) => string;
  handleViewDoc: (doc: ShippingDocument) => Promise<void>;
  handleDownloadDoc: (doc: ShippingDocument) => Promise<void>;
}

/** A record whose file is missing shows one message across its details. */
const coveredWhenBroken = (doc: ShippingDocument) => (doc.isGhost ? 0 : 1);

export function shippingDocumentColumns(context: DocumentColumnContext): DataTableColumn<ShippingDocument>[] {
  const { t, fmtSize } = context;
  return [
    {
      id: "name",
      header: t("factory-loading.name"),
      phone: "title",
      colSpan: (doc) => (doc.isGhost ? 4 : 1),
      className: (doc) => (doc.isGhost ? "py-2" : "text-sm font-medium max-w-[130px] truncate"),
      cellProps: (doc) => (doc.isGhost ? {} : { title: doc.displayName || doc.originalName }),
      cell: (doc) =>
        doc.isGhost ? (
          <>
            <p className="text-xs font-medium text-destructive">{t("factory-loading.brokenRecord")}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{t("factory-loading.noFileIsAttached")}</p>
          </>
        ) : (
          doc.displayName || doc.originalName || "—"
        ),
    },
    {
      id: "type",
      header: t("factory-loading.type"),
      colSpan: coveredWhenBroken,
      cell: (doc) => (
        <Badge variant="outline" className="text-xs">
          {(doc.fileType || "FILE").split("/").pop()?.toUpperCase() || "FILE"}
        </Badge>
      ),
    },
    {
      id: "size",
      header: t("factory-loading.size"),
      className: "text-xs text-muted-foreground whitespace-nowrap",
      colSpan: coveredWhenBroken,
      cell: (doc) => fmtSize(doc.fileSize),
    },
    {
      id: "uploadedBy",
      header: t("factory-loading.uploadedBy"),
      className: "text-xs text-muted-foreground",
      colSpan: coveredWhenBroken,
      cell: (doc) => doc.uploadedBy || "—",
    },
    {
      id: "actions",
      header: t("factory-loading.actions"),
      width: "8rem",
      phone: "actions",
      cell: (doc) => <DocumentActions doc={doc} {...context} />,
    },
  ];
}

function DocumentActions({
  doc,
  t,
  recordChanges,
  deleteMutation,
  handleViewDoc,
  handleDownloadDoc,
}: DocumentColumnContext & { doc: ShippingDocument }) {
  return (
    <div className="flex items-center gap-1">
      {!doc.isGhost && (
        <>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={voidAsync(() => handleViewDoc(doc))}
            aria-label={t("factory-loading.viewDocument")}
            title={t("factory-loading.viewDocument")}
            data-testid={`button-view-doc-${doc.id}`}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => void handleDownloadDoc(doc)}
            aria-label={t("factory-loading.downloadDocument")}
            title={t("factory-loading.downloadDocument")}
            data-testid={`button-download-doc-${doc.id}`}
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
        </>
      )}
      {recordChanges.allowed && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={deleteMutation.isPending}
          onClick={voidAsync(async () => {
            if (await confirmDestructive(t("factory-loading.delete"))) deleteMutation.mutate(doc.id);
          })}
          {...removeDocButton(doc.id)}
        >
          <Trash2 className="h-3.5 w-3.5 text-destructive" />
        </Button>
      )}
    </div>
  );
}
