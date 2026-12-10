import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertCircle, RefreshCw, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useOrphanedRecordsPageModel } from "./OrphanedRecordsPageModel";
import { OrphanedLocationVouchersSection } from "./OrphanedLocationVouchersSection";
import { OrphanedArchivedStockGroupsSection } from "./OrphanedArchivedStockGroupsSection";

export default function OrphanedRecordsPage() {
  const orp = useOrphanedRecordsPageModel();

  return (
    <div className="space-y-4 sm:p-4 md:space-y-6 md:p-6">
      <PageHeader
        title="Orphaned Records"
        subtitle="Records with deleted locations or accounting imbalances"
        icon={<AlertCircle className="h-5 w-5 text-warning-soft-foreground" />}
      />

      {/* Unbalanced Vouchers Section */}
      <Card className="p-4 md:p-6">
        <div className="flex items-center gap-3 mb-4">
          <AlertTriangle className="h-6 w-6 text-destructive-soft-foreground" />
          <div>
            <h2 className="text-lg md:text-xl font-semibold" data-testid="heading-unbalanced-vouchers">
              Unbalanced Vouchers
            </h2>
            <p className="text-sm text-muted-foreground">Vouchers where debits do not equal credits</p>
          </div>
        </div>

        {orp.isLoading ? (
          <LoadingState className="py-8" />
        ) : orp.isError && !orp.recordsData ? (
          <ErrorState onAction={() => void orp.refetch()} actionLabel="Try again" className="py-8" />
        ) : orp.unbalancedRecords.length === 0 ? (
          <div className="text-center py-8">
            <AlertCircle className="h-12 w-12 text-success-soft-foreground mx-auto mb-4" />
            <p className="text-lg font-medium text-success-soft-foreground">All vouchers are balanced</p>
            <p className="text-muted-foreground">No accounting imbalances detected</p>
          </div>
        ) : (
          <>
            <div className="hidden md:block phone-land:hidden">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 z-30 bg-background">
                  <TableRow>
                    <TableHead>Voucher #</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-end">Total Debits</TableHead>
                    <TableHead className="text-end">Total Credits</TableHead>
                    <TableHead className="text-end">Imbalance</TableHead>
                    <TableHead>Description</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orp.unbalancedRecords.map((voucher) => (
                    <TableRow key={voucher.id} data-testid={`row-unbalanced-${voucher.id}`}>
                      <TableCell className="font-mono" data-testid={`text-unbalanced-number-${voucher.id}`}>
                        {voucher.voucherNumber}
                      </TableCell>
                      <TableCell data-testid={`text-unbalanced-type-${voucher.id}`}>{voucher.voucherType}</TableCell>
                      <TableCell data-testid={`text-unbalanced-date-${voucher.id}`}>{voucher.voucherDate}</TableCell>
                      <TableCell className="text-end font-mono" data-testid={`text-debits-${voucher.id}`}>
                        {orp.formatAmount(voucher.totalDebits)}
                      </TableCell>
                      <TableCell className="text-end font-mono" data-testid={`text-credits-${voucher.id}`}>
                        {orp.formatAmount(voucher.totalCredits)}
                      </TableCell>
                      <TableCell
                        className="text-end font-mono text-destructive-soft-foreground font-bold"
                        data-testid={`text-imbalance-${voucher.id}`}
                      >
                        {orp.formatAmount(voucher.imbalance)}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate" data-testid={`text-unbalanced-desc-${voucher.id}`}>
                        {voucher.description || "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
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
                      <p className="text-xs text-muted-foreground">Debits</p>
                      <p className="font-mono">{orp.formatAmount(voucher.totalDebits)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Credits</p>
                      <p className="font-mono">{orp.formatAmount(voucher.totalCredits)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Imbalance</p>
                      <p className="font-mono text-destructive-soft-foreground font-bold">{orp.formatAmount(voucher.imbalance)}</p>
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
                  <SelectValue placeholder="Select new location" />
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
              Reassign {orp.selectedVouchers.length} Record{orp.selectedVouchers.length !== 1 ? "s" : ""}
            </Button>
          </div>
        </Card>
      )}

      <OrphanedLocationVouchersSection orp={orp} />

      {/* Archived Stock Groups Section */}
      <OrphanedArchivedStockGroupsSection orp={orp} />

      <Card className="p-4 bg-muted/50">
        <h3 className="font-semibold mb-2">How this works:</h3>
        <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
          <li>
            <strong>Unbalanced Vouchers:</strong> These have accounting errors where debits don't equal credits. Review
            and fix manually in the voucher editor.
          </li>
          <li>
            <strong>Deleted Location Vouchers:</strong> These reference locations that have been deleted. Select records
            and reassign to a valid location.
          </li>
          <li>
            <strong>Archived Stock Groups:</strong> Stock groups that have been cleared from a location. Restore to
            recover the inventory, or permanently delete after re-importing.
          </li>
          <li>The location name is saved on vouchers to preserve history if the location is deleted in the future.</li>
        </ul>
      </Card>
    </div>
  );
}
