import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { PropertiesCutoverAuditPanel } from "./PropertiesCutoverAuditPanel";
import { apiRequest } from "@/lib/queryClient";

type CutoverReview = {
  propertiesCompanyId: number;
  erpCompanyId: number;
  asOf: string;
  properties: { name: string; parentCompanyId: number | null };
  erp: { name: string; parentCompanyId: number | null };
  globalParentId: number | null;
  authorizedErpChildren: Array<{ id: number; name: string }>;
  rows: Array<{
    id: number;
    code: string;
    name: string;
    active: boolean;
    deleted: boolean;
    opening: string | null;
    debit: string | null;
    credit: string | null;
    balance: string | null;
    sharedSupplierBalanceInProperties: string | null;
    matches: Array<{ id: number; code: string; name: string; existingBalance: string | null }>;
  }>;
  parentAccounts: Array<{ accountId: number; accountName: string; balance: string; counterpartyCompanyIds: number[] }>;
  warnings: string[];
};

function signed(value: string | null) {
  if (value === null) return "—";
  if (/^-?0(?:\.0+)?$/.test(value)) return "0.00";
  return value.startsWith("-") ? `${value.slice(1)} Cr` : `${value} Dr`;
}

export function SupplierParentCutoverReview({ companyId, erpCompanyId }: { companyId: number; erpCompanyId: number }) {
  const [open, setOpen] = useState(false);
  const query = useQuery<CutoverReview>({
    queryKey: companyQueryKey(`${API}/supplier-parent-review`, companyId, erpCompanyId),
    enabled: open && companyId > 0 && erpCompanyId > 0,
    queryFn: async () => {
      const response = await apiRequest("GET", `${API}/supplier-parent-review?erpCompanyId=${erpCompanyId}`).catch(
        () => {
          throw new Error("Unable to load supplier and parent review.");
        }
      );
      const data = (await response.json()) as CutoverReview;
      if (data.propertiesCompanyId !== companyId || data.erpCompanyId !== erpCompanyId) {
        throw new Error("Company changed. Refresh the review.");
      }
      return data;
    },
    retry: false,
  });
  return (
    <>
      <Card data-testid="supplier-parent-cutover-review">
        <CardHeader>
          <CardTitle>Supplier statements and parent-company review</CardTitle>
          <CardDescription>
            Read-only balance snapshot. All supplier history is in scope; only OTW containers may be converted.
          </CardDescription>
          <Button type="button" variant="outline" onClick={() => setOpen((value) => !value)}>
            {open ? "Close supplier review" : "Review suppliers and parent accounts"}
          </Button>
        </CardHeader>
        {open && (
          <CardContent className="space-y-4">
            {query.isPending && <p>Loading supplier balances…</p>}
            {query.isError && (
              <p role="alert" className="text-destructive">
                {query.error.message}
                <ErrorHelpButton />
              </p>
            )}
            {query.data && (
              <>
                <p className="text-sm text-muted-foreground">
                  {query.data.erp.name} → {query.data.properties.name} · As of {query.data.asOf} · Historical USD basis
                </p>
                <p className="text-sm">
                  Current ERP parent: {query.data.erp.parentCompanyId ?? "None"} · Current Properties parent:{" "}
                  {query.data.properties.parentCompanyId ?? "None"} · Visible global parent:{" "}
                  {query.data.globalParentId ?? "Not available"}
                </p>
                <p className="text-sm">
                  Authorized ERP children:{" "}
                  {query.data.authorizedErpChildren.map((child) => child.name).join(", ") || "None"}
                </p>
                <div className="overflow-x-auto">
                  <Table mobileLayout="cards">
                    <TableHeader>
                      <TableRow>
                        {[
                          "Supplier",
                          "Opening",
                          "Debits",
                          "Credits",
                          "Closing",
                          "Already posted in Properties",
                          "Possible matches",
                        ].map((label) => (
                          <TableHead key={label}>{label}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {query.data.rows.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell>
                            {row.code} — {row.name}
                            {row.deleted ? " (deleted history)" : row.active ? "" : " (inactive)"}
                          </TableCell>
                          <TableCell>{signed(row.opening)}</TableCell>
                          <TableCell>{row.debit ?? "—"}</TableCell>
                          <TableCell>{row.credit ?? "—"}</TableCell>
                          <TableCell>{signed(row.balance)}</TableCell>
                          <TableCell>{signed(row.sharedSupplierBalanceInProperties)}</TableCell>
                          <TableCell>
                            {row.matches
                              .map((match) => `${match.code} — ${match.name}: ${signed(match.existingBalance)}`)
                              .join("; ") || "No candidate"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <p className="font-medium">Existing intercompany credit/account candidates</p>
                <div className="overflow-x-auto">
                  <Table mobileLayout="cards">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Account</TableHead>
                        <TableHead>Balance</TableHead>
                        <TableHead>Visible counterpart IDs</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {query.data.parentAccounts.map((account) => (
                        <TableRow key={account.accountId}>
                          <TableCell>{account.accountName}</TableCell>
                          <TableCell>{signed(account.balance)}</TableCell>
                          <TableCell>{account.counterpartyCompanyIds.join(", ") || "Unresolved"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {query.data.warnings.map((warning) => (
                  <p key={warning} className="text-sm text-muted-foreground">
                    {warning}
                  </p>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  disabled={query.isFetching}
                  onClick={() => void query.refetch()}
                >
                  Refresh balances
                </Button>
              </>
            )}
          </CardContent>
        )}
      </Card>
      <PropertiesCutoverAuditPanel
        key={`${companyId}:${erpCompanyId}`}
        companyId={companyId}
        erpCompanyId={erpCompanyId}
      />
    </>
  );
}
