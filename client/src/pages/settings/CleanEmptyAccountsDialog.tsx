import { searchAny } from "@shared/searchNormalization";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Checkbox } from "@/components/ui/checkbox";
import type { LedgerAccount } from "@shared/schema";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Eraser } from "lucide-react";
import { API } from "@/lib/api/endpoints";

interface CleanEmptyAccountsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId?: number;
}

export function CleanEmptyAccountsDialog({ open, onOpenChange, companyId }: CleanEmptyAccountsDialogProps) {
  const { toast } = useToast();
  const [ticked, setSelected] = useState<number[]>([]);
  const [filter, setFilter] = useState("");

  const {
    data: emptyAccounts = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<LedgerAccount[]>({
    queryKey: ["/api/ledger-accounts/empty", companyId],
    enabled: open && !!companyId,
  });

  const deleteMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      const res = await apiRequest("POST", "/api/ledger-accounts/bulk-delete", { accountIds: ids });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to delete accounts");
      }
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/ledger-accounts/empty", companyId] });
      setSelected([]);
      toast({
        title: "Accounts deleted",
        description: `${data.deleted} account(s) deleted${data.skipped > 0 ? `, ${data.skipped} skipped (not empty)` : ""}`,
      });
    },
    onError: (err: Error) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  const filtered = emptyAccounts.filter((a) => searchAny(filter, a.name, a.code));
  // Only accounts on screen are deleted: a search must not leave hidden ones ticked.
  const selected = filtered.filter((a) => ticked.includes(a.id)).map((a) => a.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <CleanAccountsHeader />

        <div className="flex-1 overflow-hidden flex flex-col gap-4 mt-2">
          <SearchField placeholder="Search empty accounts..." value={filter} onValueChange={setFilter} />

          <div className="border rounded-md overflow-hidden flex-1 overflow-y-auto">
            <Table mobileLayout="cards">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">
                    <Checkbox
                      aria-label="Select all"
                      checked={filtered.length > 0 && selected.length === filtered.length}
                      onCheckedChange={(checked) => {
                        if (checked) setSelected(filtered.map((a) => a.id));
                        else setSelected([]);
                      }}
                    />
                  </TableHead>
                  <TableHead>Account Name</TableHead>
                  <TableHead>Type</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <LoadingAccountsRow />
                ) : isError ? (
                  <AccountsErrorRow refetch={refetch} />
                ) : filtered.length === 0 ? (
                  <NoEmptyAccountsRow />
                ) : (
                  filtered.map((account) => (
                    <TableRow key={account.id}>
                      <TableCell>
                        <Checkbox
                          aria-label={`Select ${account.name}`}
                          checked={selected.includes(account.id)}
                          onCheckedChange={(checked) => {
                            if (checked) setSelected([...selected, account.id]);
                            else setSelected(selected.filter((id) => id !== account.id));
                          }}
                        />
                      </TableCell>
                      <TableCell className="font-medium text-sm">{account.name}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {account.accountType}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>

        <DialogFooter className="border-t pt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={selected.length === 0 || deleteMutation.isPending}
            onClick={() => deleteMutation.mutate(selected)}
          >
            {deleteMutation.isPending ? "Deleting..." : `Delete ${selected.length} Accounts`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CleanAccountsHeader() {
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <Eraser className="h-5 w-5 text-destructive-soft-foreground" />
        Clean Empty Accounts
      </DialogTitle>
      <DialogDescription>Delete ledger accounts with zero transactions across all vouchers.</DialogDescription>
    </DialogHeader>
  );
}

function LoadingAccountsRow() {
  return (
    <TableRow>
      <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
        Loading accounts...
      </TableCell>
    </TableRow>
  );
}

function NoEmptyAccountsRow() {
  return (
    <TableRow>
      <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
        No empty accounts found
      </TableCell>
    </TableRow>
  );
}

function AccountsErrorRow({ refetch }: { refetch: () => unknown }) {
  return (
    <TableRow>
      <TableCell colSpan={3}>
        <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
      </TableCell>
    </TableRow>
  );
}
