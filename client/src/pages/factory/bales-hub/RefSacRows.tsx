import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState, type FormEvent } from "react";
import { ZodError } from "zod";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatKg, formatQuantity } from "@/lib/formatNumber";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import {
  refSacPriceBody,
  refSacVoidBody,
  type RefSacPage,
  type RefSacPrice,
  type RefSacRow,
  type RefSacVoid,
} from "@shared/factoryRefSacContracts";

/** A refused field explains itself; a ZodError's own message is raw JSON. */
function refSacErrorText(err: unknown): string {
  const refused = err instanceof ZodError ? err.issues[0]?.message : undefined;
  return refused ?? (err instanceof Error ? err.message : "Unable to update REF SAC.");
}

type Props = {
  companyId: number;
  data: RefSacPage;
  canManage: boolean;
  pending: boolean;
  selectedReferences: string[];
  onSelectReference: (reference: string, checked: boolean) => void;
  onPrint: (reference: string) => void;
  onPrice: (id: number, body: RefSacPrice) => Promise<void>;
  onVoid: (id: number, body: RefSacVoid) => Promise<void>;
};

export function RefSacRows({
  companyId,
  data,
  canManage,
  pending,
  selectedReferences,
  onSelectReference,
  onPrint,
  onPrice,
  onVoid,
}: Props) {
  const [action, setAction] = useState<{ row: RefSacRow; mode: "price" | "void" } | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const start = (row: RefSacRow, mode: "price" | "void") => {
    setAction({ row, mode });
    setValue(mode === "price" ? row.sellingPrice : "");
    setError("");
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!action || pending || !canManage) return;
    setError("");
    try {
      if (action.mode === "price") {
        const body = refSacPriceBody.parse({
          expectedCompanyId: companyId,
          sellingPrice: value,
          expectedSellingPrice: action.row.sellingPrice,
        });
        await onPrice(action.row.id, body);
      } else {
        const body = refSacVoidBody.parse({ expectedCompanyId: companyId, reason: value });
        await onVoid(action.row.id, body);
      }
      setAction(null);
    } catch (err) {
      setError(refSacErrorText(err));
    }
  }

  return (
    <section className="space-y-3" aria-label="Generated REF SACs">
      <h3 className="font-semibold">Generated sacks</h3>
      {canManage && action && (
        <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-lg border p-3">
          <h4 className="font-medium">
            {action.mode === "price" ? "Edit selling price" : "Void sack"} — {action.row.referenceNumber}
          </h4>
          {action.mode === "void" && (
            <p className="text-sm text-muted-foreground">
              This returns {formatKg(action.row.weightKg, 3, 3)} to the master bale. The reference stays in history and
              cannot be reused.
            </p>
          )}
          <div className="space-y-1">
            <Label htmlFor="ref-sac-action-value">
              {action.mode === "price" ? "New selling price (" + action.row.currencyCode + ")" : "Reason for voiding"}
            </Label>
            <Input
              id="ref-sac-action-value"
              className="h-11 text-base"
              required
              disabled={pending}
              maxLength={action.mode === "void" ? 500 : 21}
              inputMode={action.mode === "price" ? "decimal" : "text"}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="break-words text-sm text-destructive">
              {error}
              <ErrorHelpButton />
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              className="min-h-11"
              variant={action.mode === "void" ? "destructive" : "default"}
              disabled={pending}
            >
              {action.mode === "price" ? "Save price" : "Confirm void and restore kg"}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              variant="outline"
              disabled={pending}
              onClick={() => setAction(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      <Table mobileLayout="cards" scrollLabel="REF SAC stock and history">
        <TableHeader>
          <TableRow>
            {canManage && <TableHead>Select</TableHead>}
            <TableHead>Reference</TableHead>
            <TableHead className="text-end">KG</TableHead>
            <TableHead className="text-end">Selling price</TableHead>
            <TableHead>Status</TableHead>
            {canManage && <TableHead>Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.rows.map((row) => (
            <TableRow key={row.id}>
              {canManage && (
                <TableCell>
                  <Checkbox
                    aria-label={"Select " + row.referenceNumber}
                    disabled={pending || !!row.voidedAt || row.soldSaleId != null}
                    checked={
                      !row.voidedAt && row.soldSaleId == null && selectedReferences.includes(row.referenceNumber)
                    }
                    onCheckedChange={(checked) => onSelectReference(row.referenceNumber, checked === true)}
                  />
                </TableCell>
              )}
              <TableCell className="font-medium">{row.referenceNumber}</TableCell>
              <TableCell className="text-end tabular-nums">{formatQuantity(row.weightKg, 3, 3)}</TableCell>
              <TableCell className="text-end tabular-nums">
                {formatMoneyDisplay(row.sellingPrice, {
                  currency: row.currencyCode,
                  showCurrencyCode: row.currencyCode !== "USD",
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </TableCell>
              <TableCell>
                {row.voidedAt ? (
                  <StatusBadge status="cancelled" label="Voided" />
                ) : row.soldSaleId != null ? (
                  <StatusBadge status="sold" label={"Sold (POS #" + row.soldSaleId + ")"} />
                ) : (
                  <StatusBadge status="available" />
                )}
              </TableCell>
              {canManage && (
                <TableCell>
                  {!row.voidedAt && row.soldSaleId == null && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        className="min-h-11"
                        disabled={pending}
                        onClick={() => onPrint(row.referenceNumber)}
                      >
                        Print label
                      </Button>
                      <Button
                        variant="outline"
                        className="min-h-11"
                        disabled={pending}
                        onClick={() => start(row, "price")}
                      >
                        Edit price
                      </Button>
                      <Button
                        variant="outline"
                        className="min-h-11"
                        disabled={pending}
                        onClick={() => start(row, "void")}
                      >
                        Void
                      </Button>
                    </div>
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
          {data.rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={canManage ? 6 : 4} className="py-8 text-center text-muted-foreground">
                No REF SACs generated yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  );
}
