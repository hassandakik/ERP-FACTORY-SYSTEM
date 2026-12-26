import { formatUsd } from "@/lib/moneyDisplay";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";
import { toCents, useLinkedTradesEditorContentState } from "./useLinkedTradesEditorContentState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyText, intercompanyCatalog } from "@/i18n/catalog/intercompany";

type EditorState = ReturnType<typeof useLinkedTradesEditorContentState>;

export function SharedInvoiceConfirmationCard(
  props: Pick<
    EditorState,
    | "creditorAccounts"
    | "freightCreditor"
    | "setFreightCreditor"
    | "invoiceKey"
    | "setInvoiceKey"
    | "face"
    | "setFace"
    | "setProposal"
    | "chargeType"
    | "setChargeType"
    | "chargeDate"
    | "setChargeDate"
    | "invoiceEvidence"
    | "setInvoiceEvidence"
    | "trades"
    | "chosen"
    | "setChosen"
    | "proposal"
    | "manual"
    | "setManual"
    | "proposedTotal"
    | "confirmMutation"
    | "previewMutation"
  > & { requireFreightCreditor?: boolean }
) {
  const { t: mt } = useModuleTranslation(intercompanyCatalog);
  const { chosen, face, previewMutation } = props;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{mt("intercompany.confirmASharedFreight")}</CardTitle>
        <CardDescription>{mt("intercompany.previewAPurchaseValue")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <SharedInvoiceFields {...props} />
        {props.chargeType === "freight" && (
          <div>
            <Label htmlFor="ic-freight-creditor">{mt("intercompany.freightCreditorSourceCompany")}</Label>
            <Select
              value={props.freightCreditor}
              onValueChange={(value) => {
                props.setFreightCreditor(value);
                props.setProposal(null);
              }}
            >
              <SelectTrigger id="ic-freight-creditor">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default" disabled={props.requireFreightCreditor}>
                  {props.requireFreightCreditor
                    ? mt("intercompany.chooseAFreightCreditor")
                    : mt("intercompany.existingSupplierAccrualPolicy")}
                </SelectItem>
                {(props.creditorAccounts.data ?? [])
                  .filter(
                    (account) =>
                      account.active &&
                      ["Liability", "Current Liability", "Accounts Payable"].includes(account.accountType)
                  )
                  .map((account) => (
                    <SelectItem key={account.id} value={String(account.id)}>
                      {account.name} ({account.code})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            {props.freightCreditor !== "default" && (
              <p className="text-sm text-muted-foreground">{mt("intercompany.theSelectedCarrierIs")}</p>
            )}
          </div>
        )}
        <SharedInvoiceSelection {...props} />
        <Button
          type="button"
          variant="outline"
          disabled={
            !chosen.length ||
            !face ||
            previewMutation.isPending ||
            (props.requireFreightCreditor && props.chargeType === "freight" && props.freightCreditor === "default")
          }
          onClick={() => previewMutation.mutate()}
        >
          {mt("intercompany.previewProportionalAllocation")}
        </Button>
        {(!props.requireFreightCreditor || props.chargeType !== "freight" || props.freightCreditor !== "default") && (
          <SharedInvoicePreview {...props} />
        )}
      </CardContent>
    </Card>
  );
}

function SharedInvoiceFields({
  invoiceKey,
  setInvoiceKey,
  face,
  setFace,
  setProposal,
  chargeType,
  setChargeType,
  chargeDate,
  setChargeDate,
  invoiceEvidence,
  setInvoiceEvidence,
}: Pick<
  EditorState,
  | "invoiceKey"
  | "setInvoiceKey"
  | "face"
  | "setFace"
  | "setProposal"
  | "chargeType"
  | "setChargeType"
  | "chargeDate"
  | "setChargeDate"
  | "invoiceEvidence"
  | "setInvoiceEvidence"
>) {
  const { t: mt } = useModuleTranslation(intercompanyCatalog);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
        <div>
          <Label htmlFor="ic-invoice-key">{mt("intercompany.originalInvoiceReference")}</Label>
          <Input id="ic-invoice-key" value={invoiceKey} onChange={(e) => setInvoiceKey(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="ic-invoice-face">{mt("intercompany.invoiceTotalUsd")}</Label>
          <Input
            id="ic-invoice-face"
            value={face}
            onChange={(e) => {
              setFace(e.target.value);
              setProposal(null);
            }}
            inputMode="decimal"
          />
        </div>
        <div>
          <Label htmlFor="ic-invoice-type">{mt("intercompany.chargeType")}</Label>
          <Select
            value={chargeType}
            onValueChange={(value) => {
              setChargeType(value);
              setProposal(null);
            }}
          >
            <SelectTrigger id="ic-invoice-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="freight">{mt("intercompany.freight")}</SelectItem>
              <SelectItem value="surcharge">{mt("intercompany.surcharge")}</SelectItem>
              <SelectItem value="fumigation">{mt("intercompany.fumigation")}</SelectItem>
              <SelectItem value="documentCharges">{mt("intercompany.documents")}</SelectItem>
              <SelectItem value="otherCharges">{mt("intercompany.handlingOther")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="ic-invoice-date">{mt("intercompany.postingDate")}</Label>
          <Input id="ic-invoice-date" type="date" value={chargeDate} onChange={(e) => setChargeDate(e.target.value)} />
        </div>
      </div>
      <div>
        <Label htmlFor="ic-evidence">{mt("intercompany.verifiedInvoiceDocumentEvidenc")}</Label>
        <Input id="ic-evidence" value={invoiceEvidence} onChange={(e) => setInvoiceEvidence(e.target.value)} />
      </div>
    </>
  );
}

function SharedInvoiceSelection({
  trades,
  chosen,
  setChosen,
  setProposal,
}: Pick<EditorState, "trades" | "chosen" | "setChosen" | "setProposal">) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {trades.map((t) => (
        <label key={t.tradeId} className="flex items-center gap-2 rounded-md border p-3 text-sm">
          <Checkbox
            checked={chosen.includes(t.tradeId)}
            onCheckedChange={(v) => {
              setChosen((old) =>
                v === true ? [...old.filter((id) => id !== t.tradeId), t.tradeId] : old.filter((id) => id !== t.tradeId)
              );
              setProposal(null);
            }}
          />
          {t.containerNumber}
        </label>
      ))}
    </div>
  );
}

function SharedInvoicePreview({
  proposal,
  manual,
  setManual,
  proposedTotal,
  face,
  confirmMutation,
  invoiceKey,
  invoiceEvidence,
}: Pick<
  EditorState,
  "proposal" | "manual" | "setManual" | "proposedTotal" | "face" | "confirmMutation" | "invoiceKey" | "invoiceEvidence"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(intercompanyCatalog);
  const projection = useUsdReportProjection();
  if (!proposal) return null;
  return (
    <div className="space-y-3">
      <SharedInvoiceAllocationTable {...{ proposal, manual, setManual }} />
      <p className="text-sm">
        {mtNode("intercompany.allocatedOf", { value: formatUsd(proposedTotal / 100), face: formatUsd(face || 0) })}
        {projection.currencyCode !== "USD" && (
          <>
            {" "}
            {mtNode("intercompany.viewEquivalentOf2", {
              projection: formatProjectedUsd(projection, proposedTotal / 100),
              projection2: formatProjectedUsd(projection, face || 0),
            })}
          </>
        )}
        {proposedTotal !== toCents(face) ? ` ${mt("intercompany.theInvoiceMustBalance")}` : ""}
      </p>
      <Button
        disabled={confirmMutation.isPending || proposedTotal !== toCents(face) || !invoiceKey || !invoiceEvidence}
        onClick={() => confirmMutation.mutate()}
      >
        {mt("intercompany.confirmAndPostShared")}
      </Button>
    </div>
  );
}

function SharedInvoiceAllocationTable({
  proposal,
  manual,
  setManual,
}: Pick<EditorState, "manual" | "setManual"> & { proposal: NonNullable<EditorState["proposal"]> }) {
  const { t: mt } = useModuleTranslation(intercompanyCatalog);
  return (
    <DataTable
      rows={proposal.allocations}
      rowKey={(allocation) => allocation.tradeId}
      virtualize={false}
      columns={[
        { id: "container", header: mt("intercompany.container"), value: (allocation) => allocation.containerNumber },
        {
          id: "confirmedAllocation",
          header: mt("intercompany.confirmedAllocation"),
          align: "end",
          cell: (allocation) => (
            <Input
              aria-label={intercompanyText("intercompany.sharedAmountForContainernumber", {
                containerNumber: allocation.containerNumber,
              })}
              value={manual[allocation.tradeId] ?? allocation.suggestedAmount}
              inputMode="decimal"
              className="text-end tabular-nums"
              onChange={(e) => setManual((old) => ({ ...old, [allocation.tradeId]: e.target.value }))}
            />
          ),
        },
      ]}
    />
  );
}
