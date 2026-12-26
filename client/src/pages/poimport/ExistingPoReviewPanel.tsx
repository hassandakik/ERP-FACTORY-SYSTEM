import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { SupplierParentCutoverReview } from "./SupplierParentCutoverReview";
import { apiRequest } from "@/lib/queryClient";

type ReviewPage = {
  sourceCompanyId: number;
  companies: Array<{ id: number; name: string }>;
  rows: Array<{
    poId: number;
    companyName: string;
    poNumber: string;
    containerNumber: string | null;
    containerStatus: string | null;
    supplierName: string | null;
    voucherDate: string | null;
    currency: string;
    baseCost: string | null;
    voucherTotal: string | null;
    siblingPoCount: number;
    lineCount: number;
    reviewCategory: string;
    transferScope: "otw-review" | "history-only" | "held";
  }>;
  nextAfterId: number | null;
};

const labels: Record<string, string> = {
  "already-linked": "Already linked / prior trade",
  "possible-centralized": "Properties supplier — verify existing link",
  "evidence-review": "Original evidence requires review",
  "received-review": "Received / lifecycle review",
  "group-review": "Multiple POs on container",
  "fx-review": "Currency / historical FX review",
  "charge-review": "Charges / voucher reconciliation",
  "unreceived-review": "Unreceived candidate — payment audit required",
};

export function ExistingPoReviewPanel({ companyId }: { companyId: number }) {
  const [open, setOpen] = useState(false);
  const [destination, setDestination] = useState("");
  const [cursors, setCursors] = useState([0]);
  const afterId = cursors[cursors.length - 1];
  const query = useQuery<ReviewPage>({
    queryKey: companyQueryKey(`${API}/existing-po-review`, companyId, destination, afterId),
    enabled: open && companyId > 0,
    queryFn: async () => {
      const params = new URLSearchParams({ afterId: String(afterId) });
      if (destination) params.set("destinationCompanyId", destination);
      const response = await apiRequest("GET", `${API}/existing-po-review?${params}`).catch(() => {
        throw new Error("Unable to review existing purchase orders.");
      });
      const result = (await response.json()) as ReviewPage;
      if (result.sourceCompanyId !== companyId) throw new Error("Company changed. Refresh the review.");
      return result;
    },
    retry: false,
  });

  return (
    <Card data-testid="properties-existing-po-review">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>Existing purchase orders — transfer review</CardTitle>
          <CardDescription>
            Read-only discovery for central purchasing through Properties. No balances, stock or purchase orders change.
          </CardDescription>
        </div>
        <Button variant="outline" type="button" onClick={() => setOpen((value) => !value)}>
          {open ? "Close review" : "Review existing POs"}
        </Button>
      </CardHeader>
      {open && (
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Only OTW containers may be considered for transfer. Offloaded containers remain in their original company;
            their supplier history can be consolidated separately. No row is approved for transfer.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm">
              Company{" "}
              <select
                className="rounded-md border border-input bg-background px-3 py-2"
                value={destination}
                onChange={(event) => {
                  setDestination(event.target.value);
                  setCursors([0]);
                }}
              >
                <option value="">All authorized ERP companies</option>
                {(query.data?.companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="outline" type="button" onClick={() => void query.refetch()} disabled={query.isFetching}>
              Refresh
            </Button>
          </div>
          {destination && (
            <SupplierParentCutoverReview key={destination} companyId={companyId} erpCompanyId={Number(destination)} />
          )}
          {query.isPending && <p className="text-sm text-muted-foreground">Loading purchase orders…</p>}
          {query.isError && (
            <p role="alert" className="text-destructive">
              {query.error.message}
              <ErrorHelpButton />
            </p>
          )}
          {query.data && (
            <details className="rounded-md border p-3 space-y-3">
              <summary className="cursor-pointer font-medium text-sm">Detailed historical PO list (optional)</summary>
              <div className="overflow-x-auto max-h-96">
                <Table mobileLayout="cards">
                  <TableHeader>
                    <TableRow>
                      {[
                        "Company",
                        "PO",
                        "Container / status",
                        "Supplier",
                        "Voucher date",
                        "Currency",
                        "PO cost (USD basis)",
                        "Voucher amount",
                        "Review",
                      ].map((label) => (
                        <TableHead key={label}>{label}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {query.data.rows.map((row) => (
                      <TableRow key={row.poId}>
                        <TableCell>{row.companyName}</TableCell>
                        <TableCell>{row.poNumber}</TableCell>
                        <TableCell>
                          {row.containerNumber ?? "Unknown"}
                          <div className="text-xs text-muted-foreground">
                            {row.containerStatus ?? "Unknown"} · {row.siblingPoCount} PO(s) · {row.lineCount} lines
                          </div>
                        </TableCell>
                        <TableCell>{row.supplierName ?? "Unknown"}</TableCell>
                        <TableCell>{row.voucherDate ?? "—"}</TableCell>
                        <TableCell>{row.currency}</TableCell>
                        <TableCell>{row.baseCost ?? "—"}</TableCell>
                        <TableCell>{row.voucherTotal ?? "—"}</TableCell>
                        <TableCell>
                          {row.transferScope === "history-only"
                            ? "Keep in original company"
                            : (labels[row.reviewCategory] ?? "Review required")}
                        </TableCell>
                      </TableRow>
                    ))}
                    {query.data.rows.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={9}>No purchase orders on this page.</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">
                  Page {cursors.length} · {query.data.rows.length} PO(s)
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    type="button"
                    disabled={cursors.length === 1 || query.isFetching}
                    onClick={() => setCursors((values) => values.slice(0, -1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    type="button"
                    disabled={query.data.nextAfterId === null || query.isFetching}
                    onClick={() => {
                      const next = query.data?.nextAfterId;
                      if (next !== null && next !== undefined) setCursors((values) => [...values, next]);
                    }}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </details>
          )}
        </CardContent>
      )}
    </Card>
  );
}
