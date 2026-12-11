// Extracted from ./LinkedTradesEditorContentCardSection.tsx
import { formatUsd } from "@/lib/moneyDisplay";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toCents, useLinkedTradesEditorContentState } from "./useLinkedTradesEditorContentState";

export function RedistributeInvoiceCard({
  chargeReason,
  grantMutation,
  grantRelation,
  grantScope,
  grantee,
  invoice,
  invoiceNumber,
  newAmounts,
  reallocateMutation,
  reallocatedTotal,
  setChargeReason,
  setGrantRelation,
  setGrantScope,
  setGrantee,
  setInvoiceNumber,
  setLookupId,
  setNewAmounts,
}: Pick<
  ReturnType<typeof useLinkedTradesEditorContentState>,
  | "chargeReason"
  | "grantMutation"
  | "grantRelation"
  | "grantScope"
  | "grantee"
  | "invoice"
  | "invoiceNumber"
  | "newAmounts"
  | "reallocateMutation"
  | "reallocatedTotal"
  | "setChargeReason"
  | "setGrantRelation"
  | "setGrantScope"
  | "setGrantee"
  | "setInvoiceNumber"
  | "setLookupId"
  | "setNewAmounts"
>) {
  const projection = useUsdReportProjection();
  const viewAmount = (amount: string | number) => formatProjectedUsd(projection, amount);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Review or redistribute a confirmed invoice</CardTitle>
        <CardDescription>
          Confirmed allocations do not automatically change when a container's purchase price changes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label htmlFor="ic-find-invoice">Shared invoice ID</Label>
            <Input
              id="ic-find-invoice"
              value={invoiceNumber}
              inputMode="numeric"
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Invoice ID"
            />
          </div>
          <Button variant="outline" onClick={() => setLookupId(Number(invoiceNumber) || null)}>
            Load verified invoice
          </Button>
        </div>
        {invoice.isError && (
          <p role="alert" className="text-destructive">
            Invoice not found or you do not have Shared Charge Editor access.
          </p>
        )}
        {invoice.data && (
          <>
            <p className="text-sm">
              <strong>{invoice.data.externalInvoiceKey}</strong> · Version {invoice.data.version} · Original face amount{" "}
              {formatUsd(invoice.data.faceAmount || 0)}
              {projection.currencyCode !== "USD" && <> · View equivalent {viewAmount(invoice.data.faceAmount || 0)}</>}
            </p>
            <Table mobileLayout="cards">
              <TableHeader>
                <TableRow>
                  <TableHead>Container</TableHead>
                  <TableHead>Destination company</TableHead>
                  <TableHead className="text-end">Revised allocation (USD)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoice.data.allocations.map((a) => (
                  <TableRow key={a.tradeId}>
                    <TableCell>{a.containerNumber}</TableCell>
                    <TableCell>{a.destinationCompanyId}</TableCell>
                    <TableCell>
                      <Input
                        aria-label={"Reallocate " + a.containerNumber}
                        inputMode="decimal"
                        className="text-end tabular-nums"
                        value={newAmounts[a.tradeId] ?? a.amount}
                        onChange={(e) => setNewAmounts((old) => ({ ...old, [a.tradeId]: e.target.value }))}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="text-sm">
              Reallocated {formatUsd(reallocatedTotal / 100)} of {formatUsd(invoice.data.faceAmount || 0)}.
              {projection.currencyCode !== "USD" && (
                <>
                  {" "}
                  View equivalent: {viewAmount(reallocatedTotal / 100)} of {viewAmount(invoice.data.faceAmount || 0)}.
                </>
              )}
            </p>
            <div>
              <Label htmlFor="ic-allocation-reason">Reason for redistribution</Label>
              <Input id="ic-allocation-reason" value={chargeReason} onChange={(e) => setChargeReason(e.target.value)} />
            </div>
            <Button
              disabled={reallocateMutation.isPending || reallocatedTotal !== toCents(invoice.data.faceAmount)}
              onClick={() => reallocateMutation.mutate()}
            >
              Apply verified allocation changes
            </Button>
            <div className="border-t pt-4 space-y-2">
              <h3 className="font-medium">Grant Shared Charge Editor access</h3>
              <p className="text-xs text-muted-foreground">
                Only an Owner or Developer can grant access to users in the granting company. Default Admin access does
                not include this permission.
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <div>
                  <Label htmlFor="ic-grantee">User ID</Label>
                  <Input id="ic-grantee" value={grantee} onChange={(e) => setGrantee(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="ic-grant-relation">Involved company relationship</Label>
                  <Select
                    value={grantRelation || "__none__"}
                    onValueChange={(value) => setGrantRelation(value === "__none__" ? "" : value)}
                  >
                    <SelectTrigger id="ic-grant-relation">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Choose relationship</SelectItem>
                      {[...new Set(invoice.data.allocations.map((a) => a.relationshipId))].map((id) => (
                        <SelectItem key={id} value={String(id)}>
                          {id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="ic-grant-scope">Permission scope</Label>
                  <Select
                    value={grantScope}
                    onValueChange={(value) => setGrantScope(value as "invoice" | "relationship")}
                  >
                    <SelectTrigger id="ic-grant-scope">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="invoice">This invoice only</SelectItem>
                      <SelectItem value="relationship">All invoices on this company pair</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button
                variant="outline"
                disabled={!grantee.trim() || !grantRelation || grantMutation.isPending}
                onClick={() => grantMutation.mutate()}
              >
                Grant editor permission
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
