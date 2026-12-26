import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./LinkedTradesEditorContentCardSection.tsx
import { formatUsd } from "@/lib/moneyDisplay";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd, type UsdReportProjection } from "@/lib/usdReportProjection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";

import { toCents, useLinkedTradesEditorContentState } from "./useLinkedTradesEditorContentState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyText, intercompanyCatalog } from "@/i18n/catalog/intercompany";
import { type InvoiceDetail } from "@/pages/intercompany/useLinkedTradesEditorContentStateHelpers";

type RedistributionProps = Pick<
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
>;
type InvoiceData = NonNullable<RedistributionProps["invoice"]["data"]>;

export function RedistributeInvoiceCard(props: RedistributionProps) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const { invoice, invoiceNumber, setInvoiceNumber, setLookupId } = props;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("intercompany.reviewOrRedistributeA")}</CardTitle>
        <CardDescription>{t("intercompany.confirmedAllocationsDoNot")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label htmlFor="ic-find-invoice">{t("intercompany.sharedInvoiceId")}</Label>
            <Input
              id="ic-find-invoice"
              value={invoiceNumber}
              inputMode="numeric"
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder={t("intercompany.invoiceId")}
            />
          </div>
          <Button variant="outline" onClick={() => setLookupId(Number(invoiceNumber) || null)}>
            {t("intercompany.loadVerifiedInvoice")}
          </Button>
        </div>
        {invoice.isError && (
          <ErrorText role="alert" className="text-destructive">
            {t("intercompany.invoiceNotFoundOr")}
          </ErrorText>
        )}
        {invoice.data && <RedistributionDetails {...props} invoiceData={invoice.data} />}
      </CardContent>
    </Card>
  );
}

function RedistributionDetails(props: RedistributionProps & { invoiceData: InvoiceData }) {
  const { t, tNode } = useModuleTranslation(intercompanyCatalog);
  const {
    invoiceData,
    chargeReason,
    newAmounts,
    reallocateMutation,
    reallocatedTotal,
    setChargeReason,
    setNewAmounts,
  } = props;
  const projection = useUsdReportProjection();
  const viewAmount = (amount: string | number) => formatProjectedUsd(projection, amount);
  return (
    <>
      <InvoiceVersionSummary invoiceData={invoiceData} projection={projection} viewAmount={viewAmount} />
      <DataTable
        columns={[
          { id: "container", header: t("intercompany.container"), cell: (a) => a.containerNumber },
          {
            id: "destinationCompany",
            header: t("intercompany.destinationCompany"),
            cell: (a) => a.destinationCompanyId,
          },
          {
            id: "revisedAllocationUsd",
            header: t("intercompany.revisedAllocationUsd"),
            headerClassName: "text-end",
            cell: (a) => (
              <Input
                aria-label={intercompanyText("intercompany.reallocateContainernumber", {
                  containerNumber: a.containerNumber,
                })}
                inputMode="decimal"
                className="text-end tabular-nums"
                value={newAmounts[a.tradeId] ?? a.amount}
                onChange={(e) => setNewAmounts((old) => ({ ...old, [a.tradeId]: e.target.value }))}
              />
            ),
          },
        ]}
        rows={invoiceData.allocations}
        rowKey={(a) => a.tradeId}
      />
      <p className="text-sm">
        {tNode("intercompany.reallocatedOf", {
          value: formatUsd(reallocatedTotal / 100),
          faceAmount: formatUsd(invoiceData.faceAmount || 0),
        })}
        {projection.currencyCode !== "USD" && (
          <>
            {" "}
            {tNode("intercompany.viewEquivalentOf", {
              viewAmount: viewAmount(reallocatedTotal / 100),
              viewAmount2: viewAmount(invoiceData.faceAmount || 0),
            })}
          </>
        )}
      </p>
      <div>
        <Label htmlFor="ic-allocation-reason">{t("intercompany.reasonForRedistribution")}</Label>
        <Input id="ic-allocation-reason" value={chargeReason} onChange={(e) => setChargeReason(e.target.value)} />
      </div>
      <Button
        disabled={reallocateMutation.isPending || reallocatedTotal !== toCents(invoiceData.faceAmount)}
        onClick={() => reallocateMutation.mutate()}
      >
        {t("intercompany.applyVerifiedAllocationChanges")}
      </Button>
      <SharedChargeGrant {...props} invoiceData={invoiceData} />
    </>
  );
}

function InvoiceVersionSummary({
  invoiceData,
  projection,
  viewAmount,
}: {
  invoiceData: InvoiceDetail;
  projection: UsdReportProjection;
  viewAmount: (amount: string | number) => string;
}) {
  const { tNode } = useModuleTranslation(intercompanyCatalog);
  return (
    <p className="text-sm">
      <strong>{invoiceData.externalInvoiceKey}</strong>{" "}
      {tNode("intercompany.versionOriginalFaceAmount", {
        version: invoiceData.version,
        faceAmount: formatUsd(invoiceData.faceAmount || 0),
      })}
      {projection.currencyCode !== "USD" && (
        <> {tNode("intercompany.viewEquivalent", { viewAmount: viewAmount(invoiceData.faceAmount || 0) })}</>
      )}
    </p>
  );
}

function SharedChargeGrant({
  invoiceData,
  grantMutation,
  grantRelation,
  grantScope,
  grantee,
  setGrantRelation,
  setGrantScope,
  setGrantee,
}: Pick<
  RedistributionProps,
  "grantMutation" | "grantRelation" | "grantScope" | "grantee" | "setGrantRelation" | "setGrantScope" | "setGrantee"
> & { invoiceData: InvoiceData }) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  return (
    <div className="border-t pt-4 space-y-2">
      <h3 className="font-medium">{t("intercompany.grantSharedChargeEditor")}</h3>
      <p className="text-xs text-muted-foreground">{t("intercompany.onlyAnOwnerOr")}</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <div>
          <Label htmlFor="ic-grantee">{t("intercompany.userId")}</Label>
          <Input id="ic-grantee" value={grantee} onChange={(e) => setGrantee(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="ic-grant-relation">{t("intercompany.involvedCompanyRelationship")}</Label>
          <Select
            value={grantRelation || "__none__"}
            onValueChange={(value) => setGrantRelation(value === "__none__" ? "" : value)}
          >
            <SelectTrigger id="ic-grant-relation">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t("intercompany.chooseRelationship")}</SelectItem>
              {[...new Set(invoiceData.allocations.map((a) => a.relationshipId))].map((id) => (
                <SelectItem key={id} value={String(id)}>
                  {id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="ic-grant-scope">{t("intercompany.permissionScope")}</Label>
          <Select value={grantScope} onValueChange={(value) => setGrantScope(value as "invoice" | "relationship")}>
            <SelectTrigger id="ic-grant-scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="invoice">{t("intercompany.thisInvoiceOnly")}</SelectItem>
              <SelectItem value="relationship">{t("intercompany.allInvoicesOnThis")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <Button
        variant="outline"
        disabled={!grantee.trim() || !grantRelation || grantMutation.isPending}
        onClick={() => grantMutation.mutate()}
      >
        {t("intercompany.grantEditorPermission")}
      </Button>
    </div>
  );
}
