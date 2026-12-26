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
  const { chosen, face, previewMutation } = props;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Confirm a shared freight or handling invoice</CardTitle>
        <CardDescription>
          Preview a purchase-value-weighted allocation. Override amounts before confirming the immutable external
          invoice face value.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <SharedInvoiceFields {...props} />
        {props.chargeType === "freight" && (
          <div>
            <Label htmlFor="ic-freight-creditor">Freight creditor (source-company liability)</Label>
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
                  {props.requireFreightCreditor ? "Choose a freight creditor" : "Existing supplier / accrual policy"}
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
              <p className="text-sm text-muted-foreground">
                The selected carrier is credited instead of the goods supplier; both companies receive the matching
                cost.
              </p>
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
          Preview proportional allocation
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
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
        <div>
          <Label htmlFor="ic-invoice-key">Original invoice reference</Label>
          <Input id="ic-invoice-key" value={invoiceKey} onChange={(e) => setInvoiceKey(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="ic-invoice-face">Invoice total (USD)</Label>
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
          <Label htmlFor="ic-invoice-type">Charge type</Label>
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
              <SelectItem value="freight">Freight</SelectItem>
              <SelectItem value="surcharge">Surcharge</SelectItem>
              <SelectItem value="fumigation">Fumigation</SelectItem>
              <SelectItem value="documentCharges">Documents</SelectItem>
              <SelectItem value="otherCharges">Handling / other</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="ic-invoice-date">Posting date</Label>
          <Input id="ic-invoice-date" type="date" value={chargeDate} onChange={(e) => setChargeDate(e.target.value)} />
        </div>
      </div>
      <div>
        <Label htmlFor="ic-evidence">Verified invoice document / evidence</Label>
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
  const projection = useUsdReportProjection();
  if (!proposal) return null;
  return (
    <div className="space-y-3">
      <SharedInvoiceAllocationTable {...{ proposal, manual, setManual }} />
      <p className="text-sm">
        Allocated {formatUsd(proposedTotal / 100)} of {formatUsd(face || 0)}.
        {projection.currencyCode !== "USD" && (
          <>
            {" "}
            View equivalent: {formatProjectedUsd(projection, proposedTotal / 100)} of{" "}
            {formatProjectedUsd(projection, face || 0)}.
          </>
        )}
        {proposedTotal !== toCents(face) ? " The invoice must balance before confirmation." : ""}
      </p>
      <Button
        disabled={confirmMutation.isPending || proposedTotal !== toCents(face) || !invoiceKey || !invoiceEvidence}
        onClick={() => confirmMutation.mutate()}
      >
        Confirm and post shared invoice
      </Button>
    </div>
  );
}

function SharedInvoiceAllocationTable({
  proposal,
  manual,
  setManual,
}: Pick<EditorState, "manual" | "setManual"> & { proposal: NonNullable<EditorState["proposal"]> }) {
  return (
    <DataTable
      rows={proposal.allocations}
      rowKey={(allocation) => allocation.tradeId}
      virtualize={false}
      columns={[
        { id: "container", header: "Container", value: (allocation) => allocation.containerNumber },
        {
          id: "confirmedAllocation",
          header: "Confirmed allocation",
          align: "end",
          cell: (allocation) => (
            <Input
              aria-label={"Shared amount for " + allocation.containerNumber}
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
