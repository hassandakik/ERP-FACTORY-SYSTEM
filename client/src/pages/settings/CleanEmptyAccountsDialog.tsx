import { useSaveAction } from "@/hooks/use-save-action";
import { searchAny } from "@shared/searchNormalization";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

interface CleanEmptyAccountsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId?: number;
}

/** Headings with the select-all box of the empty accounts. */
function EmptyAccountsHeader({
  filtered,
  selected,
  setSelected,
}: {
  filtered: { id: number }[];
  selected: number[];
  setSelected: (ids: number[]) => void;
}) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="w-12">
          <Checkbox
            aria-label={t("settings-system.selectAll")}
            checked={filtered.length > 0 && selected.length === filtered.length}
            onCheckedChange={(checked) => {
              if (checked) setSelected(filtered.map((a) => a.id));
              else setSelected([]);
            }}
          />
        </TableHead>
        <TableHead>{t("settings-system.accountName")}</TableHead>
        <TableHead>{t("settings-system.type")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

export function CleanEmptyAccountsDialog({ open, onOpenChange, companyId }: CleanEmptyAccountsDialogProps) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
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

  const deleteMutation = useSaveAction({
    mutationFn: async (ids: number[]) => {
      const res = await apiRequest("POST", "/api/ledger-accounts/bulk-delete", { accountIds: ids });
      return res.json();
    },
    invalidate: [[API.ledgerAccounts.list.path], ["/api/ledger-accounts/empty", companyId]],
    success: (data) => ({
      title: t("settings-system.accountsDeleted"),
      description: t("settings-system.accountSDeleted", {
        deleted: String(data.deleted),
        value: String(data.skipped > 0 ? t("settings-system.skippedNotEmpty", { skipped: String(data.skipped) }) : ""),
      }),
    }),
    onSaved: () => {
      setSelected([]);
    },
    errorTitle: t("settings-system.deleteFailed"),
  });

  const filtered = emptyAccounts.filter((a) => searchAny(filter, a.name, a.code));
  // Only accounts on screen are deleted: a search must not leave hidden ones ticked.
  const selected = filtered.filter((a) => ticked.includes(a.id)).map((a) => a.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <CleanAccountsHeader />

        <div className="flex-1 overflow-hidden flex flex-col gap-4 mt-2">
          <SearchField
            placeholder={t("settings-system.searchEmptyAccounts")}
            value={filter}
            onValueChange={setFilter}
          />

          <div className="border rounded-md overflow-hidden flex-1 overflow-y-auto">
            <Table mobileLayout="cards">
              <EmptyAccountsHeader filtered={filtered} selected={selected} setSelected={setSelected} />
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
                          aria-label={t("settings-system.select", { name: String(account.name) })}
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
            {t("settings-system.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={selected.length === 0 || deleteMutation.isPending}
            onClick={() => deleteMutation.mutate(selected)}
          >
            {deleteMutation.isPending
              ? t("settings-system.deleting")
              : t("settings-system.deleteAccounts", { count: String(selected.length) })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CleanAccountsHeader() {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <Eraser className="h-5 w-5 text-destructive-soft-foreground" />
        {t("settings-system.cleanEmptyAccounts")}
      </DialogTitle>
      <DialogDescription>{t("settings-system.deleteLedgerAccountsWith")}</DialogDescription>
    </DialogHeader>
  );
}

function LoadingAccountsRow() {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <TableRow>
      <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
        {t("settings-system.loadingAccounts")}
      </TableCell>
    </TableRow>
  );
}

function NoEmptyAccountsRow() {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <TableRow>
      <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
        {t("settings-system.noEmptyAccountsFound")}
      </TableCell>
    </TableRow>
  );
}

function AccountsErrorRow({ refetch }: { refetch: () => unknown }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <TableRow>
      <TableCell colSpan={3}>
        <ErrorState onAction={() => void refetch()} actionLabel={t("settings-system.tryAgain2")} />
      </TableCell>
    </TableRow>
  );
}
