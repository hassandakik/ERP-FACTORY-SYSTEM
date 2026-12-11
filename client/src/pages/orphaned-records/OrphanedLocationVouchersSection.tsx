// Extracted from ./OrphanedRecords.tsx
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertCircle, RefreshCw, Trash2 } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { useOrphanedRecordsPageModel } from "./OrphanedRecordsPageModel";

export function OrphanedLocationVouchersSection({ orp }: { orp: ReturnType<typeof useOrphanedRecordsPageModel> }) {
  return (
    <Card className="p-4 md:p-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <AlertCircle className="h-6 w-6 text-warning-soft-foreground" />
          <div>
            <h2 className="text-xl font-semibold">Deleted Location Vouchers</h2>
            <p className="text-sm text-muted-foreground">Vouchers referencing locations that have been deleted</p>
          </div>
        </div>
        {orp.orphanedRecords.length > 0 && (
          <Button
            variant="destructive"
            onClick={() => orp.deleteAllMutation.mutate()}
            disabled={orp.deleteAllMutation.isPending}
            data-testid="button-delete-all-orphaned"
          >
            {orp.deleteAllMutation.isPending && <RefreshCw className="w-4 h-4 me-2 animate-spin" />}
            <Trash2 className="w-4 h-4 me-2" />
            Delete All ({orp.orphanedRecords.length})
          </Button>
        )}
      </div>

      {orp.isLoading ? (
        <LoadingState className="py-8" />
      ) : orp.isError && !orp.recordsData ? (
        <ErrorState onAction={() => void orp.refetch()} actionLabel="Try again" className="py-8" />
      ) : orp.orphanedRecords.length === 0 ? (
        <div className="text-center py-8">
          <AlertCircle className="h-12 w-12 text-success-soft-foreground mx-auto mb-4" />
          <p className="text-lg font-medium text-success-soft-foreground">No orphaned records found</p>
          <p className="text-muted-foreground">All your records have valid locations assigned</p>
        </div>
      ) : (
        <>
          <div className="hidden md:block phone-land:hidden">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead className="w-12">
                    <Checkbox
                      checked={
                        orp.selectedVouchers.length === orp.orphanedRecords.length && orp.orphanedRecords.length > 0
                      }
                      onCheckedChange={orp.handleSelectAll}
                      aria-label="Select all"
                      data-testid="checkbox-select-all"
                    />
                  </TableHead>
                  <TableHead>Voucher #</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Saved Location Name</TableHead>
                  <TableHead className="text-end">Amount</TableHead>
                  <TableHead>Description</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orp.orphanedRecords.map((voucher) => (
                  <TableRow key={voucher.id} data-testid={`row-voucher-${voucher.id}`}>
                    <TableCell>
                      <Checkbox
                        checked={orp.selectedVouchers.includes(voucher.id)}
                        onCheckedChange={() => orp.handleToggleVoucher(voucher.id)}
                        data-testid={`checkbox-voucher-${voucher.id}`}
                      />
                    </TableCell>
                    <TableCell className="font-mono" data-testid={`text-voucher-number-${voucher.id}`}>
                      {voucher.voucherNumber}
                    </TableCell>
                    <TableCell data-testid={`text-voucher-type-${voucher.id}`}>{voucher.voucherType}</TableCell>
                    <TableCell data-testid={`text-voucher-date-${voucher.id}`}>{voucher.voucherDate}</TableCell>
                    <TableCell data-testid={`text-location-name-${voucher.id}`}>
                      {voucher.locationName || <span className="text-muted-foreground">Not saved</span>}
                    </TableCell>
                    <TableCell className="text-end font-mono" data-testid={`text-amount-${voucher.id}`}>
                      {orp.formatAmount(voucher.totalAmount)}
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate" data-testid={`text-description-${voucher.id}`}>
                      {voucher.description || "-"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="md:hidden phone-land:block space-y-3">
            <div className="flex items-center gap-2 mb-2">
              <Checkbox
                checked={orp.selectedVouchers.length === orp.orphanedRecords.length && orp.orphanedRecords.length > 0}
                onCheckedChange={orp.handleSelectAll}
                aria-label="Select all"
                data-testid="checkbox-select-all-mobile"
              />
              <span className="text-sm text-muted-foreground">Select All</span>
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
