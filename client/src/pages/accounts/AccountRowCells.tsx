import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TableCell } from "@/components/ui/table";
import { AccountsMessage } from "@/i18n/catalog/accounts";

/** The columns of an account row that phones leave out. */

export function AccountNumberCell({ number }: { number: number | null }) {
  return (
    <TableCell className="py-2.5 text-sm text-muted-foreground tabular-nums max-sm:hidden">
      {number ? `#${number}` : null}
    </TableCell>
  );
}

export function AccountSideCell({ side }: { side: string | null }) {
  return (
    <TableCell className="py-2.5 max-sm:hidden">
      {side && (
        <Badge variant={side === "Dr" ? "success" : "warning"}>
          <AccountsMessage k={side === "Dr" ? "accounts.debit" : "accounts.credit"} />
        </Badge>
      )}
    </TableCell>
  );
}

/** The arrow of a row that opens a statement; a group's row opens in place instead. */
export function AccountOpenCell({ show }: { show: boolean }) {
  return (
    <TableCell className="py-2.5 max-sm:hidden">
      {show && <ChevronRight aria-hidden="true" className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />}
    </TableCell>
  );
}
