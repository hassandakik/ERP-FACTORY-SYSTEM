import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";

type Statement = {
  accountId: number;
  companyId: number;
  originalName: string;
  effectiveDate: string;
  displayOnly: true;
  opening: string;
  closing: string;
  rows: Array<{
    id: number;
    date: string;
    number: string;
    type: string;
    description: string | null;
    narration: string | null;
    debit: string;
    credit: string;
    origin: string;
    balance: string;
  }>;
};

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
function balance(value: string) {
  const amount = Number(value);
  return usd.format(Math.abs(amount)) + (amount < 0 ? " Cr" : " Dr");
}

export function PropertiesFreightHistoryPanel({
  accountId,
  hideBalances,
}: {
  accountId: number;
  hideBalances: boolean;
}) {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const enabled =
    !!selectedCompany &&
    hasRolePermission(selectedCompany.role, "system.developer") &&
    selectedCompany.companyType === "properties" &&
    !hideBalances;
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ["properties-freight-statement", companyId, accountId],
    enabled: enabled && open,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: "always",
    queryFn: async () => {
      const response = await apiRequest(
        "GET",
        `/api/accounts/ledger/${accountId}/transactions?page=1&freightHistory=1`,
      );
      const value = (await response.json()) as Statement | null;
      if (
        value &&
        (value.accountId !== accountId ||
          value.companyId !== companyId ||
          value.displayOnly !== true)
      )
        throw new Error("Freight statement scope changed");
      return value;
    },
  });
  if (!enabled) return null;
  const statement = query.data;
  return (
    <section className="rounded-md border p-3 space-y-2 print:hidden">
      <button
        type="button"
        className="text-sm font-medium underline"
        onClick={() => setOpen(!open)}
      >
        {open
          ? "Hide original freight statement"
          : "View original freight statement"}
      </button>
      {open && query.isLoading && <p>Loading original freight statement…</p>}
      {open && query.isError && (
        <p role="alert">
          Freight history could not be reconciled. The posted ledger is
          unchanged.
        </p>
      )}
      {open && statement === null && (
        <p>No verified freight handover for this account.</p>
      )}
      {open && statement && (
        <>
          <p className="text-sm">
            {statement.originalName} · Opening {balance(statement.opening)} ·
            Closing {balance(statement.closing)}
          </p>
          <p className="text-xs text-muted-foreground">
            Original and Properties movements combined for display. The handover
            journal is counted only once.
          </p>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {[
                    "Date",
                    "Source",
                    "Voucher",
                    "Particulars",
                    "Debit",
                    "Credit",
                    "Balance",
                  ].map((x) => (
                    <th key={x} scope="col" className="p-2 text-start">
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {statement.rows.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-2">{row.date}</td>
                    <td className="p-2">
                      {row.origin === "original" ? "Original" : "Properties"}
                    </td>
                    <td className="p-2">
                      {row.number} · {row.type}
                    </td>
                    <td className="p-2">{row.narration ?? row.description}</td>
                    <td className="p-2">{usd.format(Number(row.debit))}</td>
                    <td className="p-2">{usd.format(Number(row.credit))}</td>
                    <td className="p-2">{balance(row.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
