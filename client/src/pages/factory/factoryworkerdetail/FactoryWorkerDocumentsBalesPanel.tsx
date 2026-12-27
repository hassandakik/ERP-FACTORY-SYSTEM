import type { Dispatch, SetStateAction } from "react";
import { labelSet } from "@/i18n/labelSet";
import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { Upload, Package, FileText, FileImage, File, Trash2, Eye, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { EmptyState } from "@/components/ui/page-state";
import { TabsContent } from "@/components/ui/tabs";
import { DataTable } from "@/components/ui/data-table";

import { Skeleton } from "@/components/ui/skeleton";

import type { useFactoryWorkerDetailModel } from "./useFactoryWorkerDetailModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText, FactoryStaffMessage } from "@/i18n/catalog/factory-staff";

interface FactoryWorkerDetailModelProps {
  model: ReturnType<typeof useFactoryWorkerDetailModel>;
}

type BaleRow = NonNullable<FactoryWorkerDetailModelProps["model"]["bales"]>[number];
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const baleColumns = defineLoadedTableColumns(
  ["code", "product", "weight", "status", "date"] as const,
  labelSet(
    {
      code: "factory-staff.baleCode",
      product: "factory-staff.product",
      weight: "factory-staff.weightKg",
      status: "factory-staff.status",
      date: "factory-staff.date2",
    },
    factoryStaffText
  ),
  { code: "text", product: "text", weight: "number", status: "text", date: "date" },
  {
    code: (r: BaleRow) => r.baleCode || null,
    product: (r: BaleRow) => r.productName || null,
    weight: (r: BaleRow) => String(r.weightKg ?? ""),
    status: (r: BaleRow) => r.status || null,
    date: (r: BaleRow) => day(r.finalizedAt),
  }
);

export function FactoryWorkerDocumentsBalesPanel({ model }: FactoryWorkerDetailModelProps) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const {
    bales,
    balesLoading,
    docInputRef,
    docsLoading,
    documents,
    endDate,
    formatDate,
    handleDocUpload,
    setEndDate,
    setStartDate,
    showBales,
    showDocuments,
    startDate,
    uploadingDoc,
    canChangeExistingRecords,
  } = model;
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    balesLoading || !showBales ? [] : (bales ?? []),
    baleColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, model.workerId, startDate, endDate, balesLoading]),
    "worker-bale-history",
    t("factory-staff.baleHistoryFilters")
  );
  const renderTableHeader = () =>
    balesLoading ? (
      <Skeleton className="h-48 w-full" />
    ) : bales?.length ? (
      <div className="table-responsive">
        {rules.controls}
        {rules.noMatches && <p className="p-3 text-sm text-muted-foreground">{t("factory-staff.noBalesMatchThe")}</p>}
        {!rules.noMatches && (
          <DataTable
            columns={[
              {
                id: "code",
                header: t("factory-staff.baleCode"),
                className: "font-medium text-sm",
                cellProps: (bale) => ({ "data-testid": `text-bale-code-${bale.id}` }),
                cell: (bale) => bale.baleCode,
              },
              {
                id: "product",
                header: t("factory-staff.product"),
                className: "text-sm",
                cell: (bale) => bale.productName || "—",
              },
              {
                id: "weight",
                header: t("factory-staff.weightKg"),
                numeric: true,
                className: "font-mono text-sm",
                cell: (bale) => parseFloat(bale.weightKg).toFixed(3),
              },
              {
                id: "cost",
                header: t("factory-staff.cost"),
                numeric: true,
                className: "font-mono text-sm",
                cell: (bale) => formatUsdOrZero(bale.totalCost),
              },
              {
                id: "status",
                header: t("factory-staff.status"),
                cell: (bale) => (
                  <Badge
                    variant={bale.status === "FINALIZED" || bale.status === "IN_STOCK" ? "default" : "secondary"}
                    className="text-xs"
                  >
                    {bale.status}
                  </Badge>
                ),
              },
              {
                id: "date",
                header: t("factory-staff.date2"),
                className: "text-sm whitespace-nowrap",
                cell: (bale) => formatDate(bale.finalizedAt),
              },
            ]}
            rows={rules.filteredRows}
            rowKey={(bale) => bale.id}
            rowProps={(bale) => ({ "data-testid": `row-bale-${bale.id}` })}
          />
        )}
      </div>
    ) : (
      <EmptyState
        icon={Package}
        title={t("factory-staff.noBalesFound")}
        description={t("factory-staff.noBaleRecords", {
          value: String(startDate || endDate ? ` ${t("factory-staff.inSelectedRange")}` : ""),
        })}
        className="rounded-none border-0 bg-transparent py-10"
      />
    );
  return (
    <>
      {showDocuments && (
        <TabsContent value="documents" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">{t("factory-staff.workerDocuments")}</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {tNode("factory-staff.filesUploaded", { count: documents?.length, count2: documents?.length || 0 })}
              </p>
            </div>
            {canChangeExistingRecords && (
              <div>
                <input
                  ref={docInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xlsx,.xls"
                  onChange={voidAsync(handleDocUpload)}
                  aria-label={t("factory-staff.uploadDocument")}
                  data-testid="input-doc-upload"
                />
                {renderButtonUploadDoc(docInputRef, uploadingDoc)}
              </div>
            )}
          </div>

          {docsLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-md" />
              ))}
            </div>
          ) : !documents?.length ? (
            <EmptyState
              icon={FileText}
              title={t("factory-staff.noDocumentsUploadedYet")}
              description={t("factory-staff.uploadContractsIdsPermits")}
              className="py-16"
            />
          ) : (
            <Card>
              <CardContent className="p-0">
                <div className="divide-y">
                  {documents.map((doc) => (
                    <WorkerDocumentRow key={doc.id} doc={doc} model={model} />
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      )}
      {showBales && (
        <TabsContent value="bales">
          <Card>
            <CardHeader className="pb-3">
              <BaleHistorySection
                model={model}
                startDate={startDate}
                endDate={endDate}
                setStartDate={setStartDate}
                setEndDate={setEndDate}
              />
            </CardHeader>
            <CardContent>{renderTableHeader()}</CardContent>
          </Card>
        </TabsContent>
      )}
    </>
  );
}

type WorkerDocument = NonNullable<FactoryWorkerDetailModelProps["model"]["documents"]>[number];

function renderButtonUploadDoc(docInputRef: React.RefObject<HTMLInputElement | null>, uploadingDoc: boolean) {
  return (
    <Button
      variant="outline"
      onClick={() => docInputRef.current?.click()}
      disabled={uploadingDoc}
      data-testid="button-upload-doc"
    >
      <Upload className="h-4 w-4 me-2" />
      {uploadingDoc ? (
        <FactoryStaffMessage k="factory-staff.uploading" />
      ) : (
        <FactoryStaffMessage k="factory-staff.uploadDocument" />
      )}
    </Button>
  );
}

function WorkerDocumentRow({ doc, model }: FactoryWorkerDetailModelProps & { doc: WorkerDocument }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { canChangeExistingRecords, deleteDocMutation, formatDate, setPendingDeleteDocId, setViewingDoc } = model;
  const isImage = doc.fileType?.startsWith("image/");
  const isPdf = doc.fileType === "application/pdf";
  const Icon = isImage ? FileImage : isPdf ? FileText : File;
  const sizeKb = doc.fileSize ? (doc.fileSize / 1024).toFixed(1) : null;
  const uploadDate = doc.uploadedAt ? formatDate(doc.uploadedAt) : "—";
  return (
    <div className="flex items-center gap-3 p-3" data-testid={`row-doc-${doc.id}`}>
      <div className="shrink-0 text-muted-foreground">
        <Icon className="h-5 w-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate" data-testid={`text-doc-name-${doc.id}`}>
          {doc.originalName}
        </p>
        <p className="text-xs text-muted-foreground">
          {uploadDate}
          {sizeKb ? ` ${t("factory-staff.kb", { sizeKb: String(sizeKb) })}` : ""}
        </p>
      </div>
      <div className="flex gap-1 shrink-0">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            if (isImage) {
              setViewingDoc(doc);
            } else {
              window.open(doc.fileUrl, "_blank");
            }
          }}
          data-testid={`button-view-doc-${doc.id}`}
        >
          <Eye className="h-3.5 w-3.5 me-1.5" />
          {t("factory-staff.view")}
        </Button>
        <Button
          aria-label={t("factory-staff.download")}
          size="icon"
          variant="ghost"
          onClick={() => {
            const a = document.createElement("a");
            a.href = doc.fileUrl;
            a.download = doc.originalName;
            a.click();
          }}
          data-testid={`button-download-doc-${doc.id}`}
        >
          <Download className="h-3.5 w-3.5" />
        </Button>
        {canChangeExistingRecords && (
          <Button
            aria-label={t("factory-staff.delete")}
            size="icon"
            variant="ghost"
            onClick={() => setPendingDeleteDocId(doc.id)}
            disabled={deleteDocMutation.isPending}
            data-testid={`button-delete-doc-${doc.id}`}
          >
            <Trash2 className="h-4 w-4 text-muted-foreground" />
          </Button>
        )}
      </div>
    </div>
  );
}

function BaleHistorySection({
  model,
  startDate,
  endDate,
  setStartDate,
  setEndDate,
}: {
  model: FactoryWorkerDetailModelProps["model"];
  startDate: string;
  endDate: string;
  setStartDate: Dispatch<SetStateAction<string>>;
  setEndDate: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <CardTitle className="text-sm flex items-center gap-2">
        <Package className="h-3.5 w-3.5" /> {t("factory-staff.baleHistory")}
      </CardTitle>
      <div className="flex items-center gap-2 flex-wrap">
        <ReportPeriodFilter
          scopeKey={String(model.workerId)}
          value={{
            fromDate: startDate,
            toDate: endDate,
            preset: startDate || endDate ? "custom" : "all_time",
          }}
          onChange={(v) => {
            setStartDate(v.fromDate);
            setEndDate(v.toDate);
          }}
          data-testid="bale-history-period"
        />
        {(startDate || endDate) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStartDate("");
              setEndDate("");
            }}
            data-testid="button-clear-bale-dates"
          >
            {t("factory-staff.clear")}
          </Button>
        )}
      </div>
    </div>
  );
}
