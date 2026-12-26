// Extracted from ./OrphanedRecords.tsx
import type { OrphanedVoucher } from "@/pages/orphaned-records/orphanedRecordsTypes";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertCircle, RefreshCw, Trash2 } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";

import type { useOrphanedRecordsPageModel } from "./OrphanedRecordsPageModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { orphanedRecordsCatalog, OrphanedRecordsMessage, orphanedRecordsText } from "@/i18n/catalog/orphaned-records";

const VOUCHER_NUMBER_TO_SAVED_LOCATION_NAME_COLUMNS: DataTableColumn<OrphanedVoucher>[] = [
  {
    id: "voucherNumber",
    get header() {
      return orphanedRecordsText("orphaned-records.voucher");
    },
    className: "font-mono",
    cellProps: (voucher) => ({ "data-testid": `text-voucher-number-${voucher.id}` }),
    phone: "title",
    cell: (voucher) => voucher.voucherNumber,
  },
  {
    id: "type",
    get header() {
      return orphanedRecordsText("orphaned-records.type");
    },
    cellProps: (voucher) => ({ "data-testid": `text-voucher-type-${voucher.id}` }),
    cell: (voucher) => voucher.voucherType,
  },
  {
    id: "date",
    get header() {
      return orphanedRecordsText("orphaned-records.date");
    },
    cellProps: (voucher) => ({ "data-testid": `text-voucher-date-${voucher.id}` }),
    cell: (voucher) => voucher.voucherDate,
  },
  {
    id: "savedLocationName",
    get header() {
      return orphanedRecordsText("orphaned-records.savedLocationName");
    },
    cellProps: (voucher) => ({ "data-testid": `text-location-name-${voucher.id}` }),
    cell: (voucher) =>
      voucher.locationName || (
        <span className="text-muted-foreground">
          <OrphanedRecordsMessage k="orphaned-records.notSaved" />
        </span>
      ),
  },
];

const DESCRIPTION_COLUMN: DataTableColumn<OrphanedVoucher> = {
  id: "description",
  get header() {
    return orphanedRecordsText("orphaned-records.description");
  },
  className: "max-w-[200px] truncate",
  cellProps: (voucher) => ({ "data-testid": `text-description-${voucher.id}` }),
  cell: (voucher) => voucher.description || "-",
};

/** What the section lists. */
function OrphanedLocationVouchersHeading() {
  const { t } = useModuleTranslation(orphanedRecordsCatalog);
  return (
    <div className="flex items-center gap-3">
      <AlertCircle className="h-6 w-6 text-warning-soft-foreground" />
      <div>
        <h2 className="text-xl font-semibold">{t("orphaned-records.deletedLocationVouchers")}</h2>
        <p className="text-sm text-muted-foreground">{t("orphaned-records.vouchersReferencingLocationsTh")}</p>
      </div>
    </div>
  );
}

export function OrphanedLocationVouchersSection({ orp }: { orp: ReturnType<typeof useOrphanedRecordsPageModel> }) {
  const { t, tNode } = useModuleTranslation(orphanedRecordsCatalog);
  return (
    <Card className="p-4 md:p-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
        <OrphanedLocationVouchersHeading />
        {orp.orphanedRecords.length > 0 && (
          <Button
            variant="destructive"
            onClick={() => orp.deleteAllMutation.mutate()}
            disabled={orp.deleteAllMutation.isPending}
            data-testid="button-delete-all-orphaned"
          >
            {orp.deleteAllMutation.isPending && <RefreshCw className="w-4 h-4 me-2 animate-spin" />}
            <Trash2 className="w-4 h-4 me-2" />
            {tNode("orphaned-records.deleteAll", { count: orp.orphanedRecords.length })}
          </Button>
        )}
      </div>

      {orp.isLoading ? (
        <LoadingState className="py-8" />
      ) : orp.isError && !orp.recordsData ? (
        <ErrorState onAction={() => void orp.refetch()} actionLabel={t("orphaned-records.tryAgain")} className="py-8" />
      ) : orp.orphanedRecords.length === 0 ? (
        <div className="text-center py-8">
          <AlertCircle className="h-12 w-12 text-success-soft-foreground mx-auto mb-4" />
          <p className="text-lg font-medium text-success-soft-foreground">
            {t("orphaned-records.noOrphanedRecordsFound")}
          </p>
          <p className="text-muted-foreground">{t("orphaned-records.allYourRecordsHave")}</p>
        </div>
      ) : (
        <>
          <div className="hidden md:block phone-land:hidden">
            <DataTable
              columns={[
                {
                  id: "select",
                  header: (
                    <Checkbox
                      checked={
                        orp.selectedVouchers.length === orp.orphanedRecords.length && orp.orphanedRecords.length > 0
                      }
                      onCheckedChange={orp.handleSelectAll}
                      aria-label={t("orphaned-records.selectAll")}
                      data-testid="checkbox-select-all"
                    />
                  ),
                  label: t("orphaned-records.select"),
                  headerClassName: "w-12",
                  phone: "field",
                  cell: (voucher) => (
                    <Checkbox
                      checked={orp.selectedVouchers.includes(voucher.id)}
                      onCheckedChange={() => orp.handleToggleVoucher(voucher.id)}
                      data-testid={`checkbox-voucher-${voucher.id}`}
                    />
                  ),
                },
                ...VOUCHER_NUMBER_TO_SAVED_LOCATION_NAME_COLUMNS,
                {
                  id: "amount",
                  header: t("orphaned-records.amount"),
                  numeric: true,
                  className: "font-mono",
                  cellProps: (voucher) => ({ "data-testid": `text-amount-${voucher.id}` }),
                  cell: (voucher) => orp.formatAmount(voucher.totalAmount),
                },
                DESCRIPTION_COLUMN,
              ]}
              rows={orp.orphanedRecords}
              rowKey={(voucher) => voucher.id}
              rowProps={(voucher) => ({ "data-testid": `row-voucher-${voucher.id}` })}
            />
          </div>
          <div className="md:hidden phone-land:block space-y-3">
            <div className="flex items-center gap-2 mb-2">
              <Checkbox
                checked={orp.selectedVouchers.length === orp.orphanedRecords.length && orp.orphanedRecords.length > 0}
                onCheckedChange={orp.handleSelectAll}
                aria-label={t("orphaned-records.selectAll")}
                data-testid="checkbox-select-all-mobile"
              />
              <span className="text-sm text-muted-foreground">{t("orphaned-records.selectAll2")}</span>
            </div>
            {orp.orphanedRecords.map((voucher) => (
              <Card key={voucher.id} className="p-3" data-testid={`card-voucher-${voucher.id}`}>
                <div className="flex items-start gap-3">
                  <Checkbox
                    checked={orp.selectedVouchers.includes(voucher.id)}
                    onCheckedChange={() => orp.handleToggleVoucher(voucher.id)}
                    className="mt-1"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-medium">{voucher.voucherNumber}</span>
                      <Badge variant="outline">{voucher.voucherType}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{voucher.voucherDate}</p>
                    {voucher.locationName && <p className="text-sm">{voucher.locationName}</p>}
                    <p className="text-sm font-mono text-end mt-1">{orp.formatAmount(voucher.totalAmount)}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
