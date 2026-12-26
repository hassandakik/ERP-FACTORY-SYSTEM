import type { UnbalancedVoucher } from "@/pages/orphaned-records/orphanedRecordsTypes";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertCircle, RefreshCw, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/ui/data-table";

import { useOrphanedRecordsPageModel } from "./OrphanedRecordsPageModel";
import { OrphanedLocationVouchersSection } from "./OrphanedLocationVouchersSection";
import { OrphanedArchivedStockGroupsSection } from "./OrphanedArchivedStockGroupsSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { orphanedRecordsCatalog, orphanedRecordsText } from "@/i18n/catalog/orphaned-records";

const VOUCHER_NUMBER_TO_DATE_COLUMNS: DataTableColumn<UnbalancedVoucher>[] = [
  {
    id: "voucherNumber",
    get header() {
      return orphanedRecordsText("orphaned-records.voucher");
    },
    className: "font-mono",
    cellProps: (voucher) => ({ "data-testid": `text-unbalanced-number-${voucher.id}` }),
    cell: (voucher) => voucher.voucherNumber,
  },
  {
    id: "type",
    get header() {
      return orphanedRecordsText("orphaned-records.type");
    },
    cellProps: (voucher) => ({ "data-testid": `text-unbalanced-type-${voucher.id}` }),
    cell: (voucher) => voucher.voucherType,
  },
  {
    id: "date",
    get header() {
      return orphanedRecordsText("orphaned-records.date");
    },
    cellProps: (voucher) => ({ "data-testid": `text-unbalanced-date-${voucher.id}` }),
    cell: (voucher) => voucher.voucherDate,
  },
];

const DESCRIPTION_COLUMN: DataTableColumn<UnbalancedVoucher> = {
  id: "description",
  get header() {
    return orphanedRecordsText("orphaned-records.description");
  },
  className: "max-w-[200px] truncate",
  cellProps: (voucher) => ({ "data-testid": `text-unbalanced-desc-${voucher.id}` }),
  cell: (voucher) => voucher.description || "-",
};

/** Explains what each list on this page holds. */
function OrphanedRecordsHelpCard() {
  const { t } = useModuleTranslation(orphanedRecordsCatalog);
  return (
    <Card className="p-4 bg-muted/50">
      <h3 className="font-semibold mb-2">{t("orphaned-records.howThisWorks")}</h3>
      <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
        <li>
          <strong>{t("orphaned-records.unbalancedVouchers2")}</strong> {t("orphaned-records.theseHaveAccountingErrors")}
        </li>
        <li>
          <strong>{t("orphaned-records.deletedLocationVouchers2")}</strong>{" "}
          {t("orphaned-records.theseReferenceLocationsThat")}
        </li>
        <li>
          <strong>{t("orphaned-records.archivedStockGroups2")}</strong> {t("orphaned-records.stockGroupsThatHave2")}
        </li>
        <li>{t("orphaned-records.theLocationNameIs")}</li>
      </ul>
    </Card>
  );
}

export default function OrphanedRecordsPage() {
  const { t, tNode } = useModuleTranslation(orphanedRecordsCatalog);
  const orp = useOrphanedRecordsPageModel();

  return (
    <div className="space-y-4 sm:p-4 md:space-y-6 md:p-6">
      <PageHeader
        title={t("orphaned-records.orphanedRecords")}
        subtitle={t("orphaned-records.recordsWithDeletedLocations")}
        icon={<AlertCircle className="h-5 w-5 text-warning-soft-foreground" />}
      />

      {/* Unbalanced Vouchers Section */}
      <Card className="p-4 md:p-6">
        <div className="flex items-center gap-3 mb-4">
          <AlertTriangle className="h-6 w-6 text-destructive-soft-foreground" />
          <div>
            <h2 className="text-lg md:text-xl font-semibold" data-testid="heading-unbalanced-vouchers">
              {t("orphaned-records.unbalancedVouchers")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("orphaned-records.vouchersWhereDebitsDo")}</p>
          </div>
        </div>

        {orp.isLoading ? (
          <LoadingState className="py-8" />
        ) : orp.isError && !orp.recordsData ? (
          <ErrorState
            onAction={() => void orp.refetch()}
            actionLabel={t("orphaned-records.tryAgain")}
            className="py-8"
          />
        ) : orp.unbalancedRecords.length === 0 ? (
          <div className="text-center py-8">
            <AlertCircle className="h-12 w-12 text-success-soft-foreground mx-auto mb-4" />
            <p className="text-lg font-medium text-success-soft-foreground">
              {t("orphaned-records.allVouchersAreBalanced")}
            </p>
            <p className="text-muted-foreground">{t("orphaned-records.noAccountingImbalancesDetected")}</p>
          </div>
        ) : (
          <>
            <div className="hidden md:block phone-land:hidden">
              <DataTable
                columns={[
                  ...VOUCHER_NUMBER_TO_DATE_COLUMNS,
                  {
                    id: "totalDebits",
                    header: t("orphaned-records.totalDebits"),
                    numeric: true,
                    className: "font-mono",
                    cellProps: (voucher) => ({ "data-testid": `text-debits-${voucher.id}` }),
                    cell: (voucher) => orp.formatAmount(voucher.totalDebits),
                  },
                  {
                    id: "totalCredits",
                    header: t("orphaned-records.totalCredits"),
                    numeric: true,
                    className: "font-mono",
                    cellProps: (voucher) => ({ "data-testid": `text-credits-${voucher.id}` }),
                    cell: (voucher) => orp.formatAmount(voucher.totalCredits),
                  },
                  {
                    id: "imbalance",
                    header: t("orphaned-records.imbalance"),
                    numeric: true,
                    className: "font-mono text-destructive-soft-foreground font-bold",
                    cellProps: (voucher) => ({ "data-testid": `text-imbalance-${voucher.id}` }),
                    cell: (voucher) => orp.formatAmount(voucher.imbalance),
                  },
                  DESCRIPTION_COLUMN,
                ]}
                rows={orp.unbalancedRecords}
                rowKey={(voucher) => voucher.id}
                rowProps={(voucher) => ({ "data-testid": `row-unbalanced-${voucher.id}` })}
              />
            </div>
            <div className="md:hidden phone-land:block space-y-3">
              {orp.unbalancedRecords.map((voucher) => (
                <Card key={voucher.id} className="p-3" data-testid={`card-unbalanced-${voucher.id}`}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-mono text-sm font-medium">{voucher.voucherNumber}</span>
                    <Badge variant="outline">{voucher.voucherType}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{voucher.voucherDate}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">{t("orphaned-records.debits")}</p>
                      <p className="font-mono">{orp.formatAmount(voucher.totalDebits)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">{t("orphaned-records.credits")}</p>
                      <p className="font-mono">{orp.formatAmount(voucher.totalCredits)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">{t("orphaned-records.imbalance")}</p>
                      <p className="font-mono text-destructive-soft-foreground font-bold">
                        {orp.formatAmount(voucher.imbalance)}
                      </p>
                    </div>
                  </div>
                  {voucher.description && (
                    <p className="text-xs text-muted-foreground mt-2 truncate">{voucher.description}</p>
                  )}
                </Card>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* Orphaned Location Vouchers Section */}
      {orp.orphanedRecords.length > 0 && (
        <Card className="p-4">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex-1 min-w-[200px]">
              <Select value={orp.selectedLocation} onValueChange={orp.setSelectedLocation}>
                <SelectTrigger data-testid="select-new-location">
                  <SelectValue placeholder={t("orphaned-records.selectNewLocation")} />
                </SelectTrigger>
                <SelectContent>
                  {orp.locations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id.toString()} data-testid={`option-location-${loc.id}`}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              onClick={orp.handleReassign}
              disabled={orp.reassignMutation.isPending || orp.selectedVouchers.length === 0 || !orp.selectedLocation}
              data-testid="button-reassign"
            >
              {orp.reassignMutation.isPending && <RefreshCw className="w-4 h-4 me-2 animate-spin" />}
              {tNode("orphaned-records.reassignRecords", { count: orp.selectedVouchers.length })}
            </Button>
          </div>
        </Card>
      )}

      <OrphanedLocationVouchersSection orp={orp} />

      {/* Archived Stock Groups Section */}
      <OrphanedArchivedStockGroupsSection orp={orp} />

      <OrphanedRecordsHelpCard />
    </div>
  );
}
