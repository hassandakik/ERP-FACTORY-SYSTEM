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
import { DataTable } from "@/components/ui/data-table";
import { Eraser } from "lucide-react";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

interface CleanEmptyAccountsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId?: number;
}

/** The empty accounts found by the search, each with its tick box. */
function EmptyAccountsTable({
  filtered,
  selected,
  setSelected,
  isLoading,
  isError,
  refetch,
}: {
  filtered: LedgerAccount[];
  selected: number[];
  setSelected: (ids: number[]) => void;
  isLoading: boolean;
  isError: boolean;
  refetch: () => unknown;
}) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <DataTable
      rows={isError ? [] : filtered}
      rowKey={(account) => account.id}
      loading={isLoading}
      loadingMessage={t("settings-system.loadingAccounts")}
      emptyMessage={
        isError ? (
          <ErrorState onAction={() => void refetch()} actionLabel={t("settings-system.tryAgain2")} />
        ) : (
          t("settings-system.noEmptyAccountsFound")
        )
      }
      columns={[
        {
          id: "select",
          header: (
            <Checkbox
              aria-label={t("settings-system.selectAll")}
              checked={filtered.length > 0 && selected.length === filtered.length}
              onCheckedChange={(checked) => setSelected(checked ? filtered.map((a) => a.id) : [])}
            />
          ),
          label: t("settings-system.selectAll"),
          headerClassName: "w-12",
          phone: "actions",
          cell: (account) => (
            <Checkbox
              aria-label={t("settings-system.select", { name: String(account.name) })}
              checked={selected.includes(account.id)}
              onCheckedChange={(checked) =>
                setSelected(checked ? [...selected, account.id] : selected.filter((id) => id !== account.id))
              }
            />
          ),
        },
        {
          id: "name",
          header: t("settings-system.accountName"),
          className: "font-medium text-sm",
          phone: "title",
          cell: (account) => account.name,
        },
        {
          id: "type",
          header: t("settings-system.type"),
          cell: (account) => (
            <Badge variant="outline" className="text-[11px]">
              {account.accountType}
            </Badge>
          ),
        },
      ]}
    />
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
            <EmptyAccountsTable
              filtered={filtered}
              selected={selected}
              setSelected={setSelected}
              isLoading={isLoading}
              isError={isError}
              refetch={refetch}
            />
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
