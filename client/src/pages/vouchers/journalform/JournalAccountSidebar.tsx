import type { ReactNode } from "react";
import { JournalBalance } from "./JournalBalance";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import { cn } from "@/lib/utils";
import type { useJournalFormModel } from "./useJournalFormModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

type Model = ReturnType<typeof useJournalFormModel>;

export function JournalAccountSidebar({ model }: { model: Model }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const {
    showAccountSidebar,
    setShowAccountSidebar,
    activeJournalRow,
    handleOpenCreateAccountModal,
    journalAccountSearchTerm,
    setJournalAccountSearchTerm,
    setJournalAccountHighlightedIndex,
    journalAccountHighlightedIndex,
    filteredJournalAccounts,
    handleJournalAccountSelect,
    journalSidebarRef,
    journalEntries,
    journalBalances,
    formatAmount,
  } = model;

  if (!showAccountSidebar) return null;

  return (
    <Card
      data-testid="journal-account-panel"
      className="hidden sm:flex flex-col w-full xl:w-80 xl:sticky xl:top-4 max-h-[60vh] xl:max-h-[calc(100dvh-12rem)] self-start"
    >
      <div className="p-4 border-b rounded-t-lg bg-primary/10">
        <SidebarHeading
          activeJournalRow={activeJournalRow}
          handleOpenCreateAccountModal={handleOpenCreateAccountModal}
          setShowAccountSidebar={setShowAccountSidebar}
        />
        <SearchField
          placeholder={t("vouchers.searchAccountName")}
          value={journalAccountSearchTerm}
          onValueChange={(value) => {
            setJournalAccountSearchTerm(value);
            setJournalAccountHighlightedIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              if (filteredJournalAccounts.length > 0) {
                setJournalAccountHighlightedIndex((previous) =>
                  Math.min(previous + 1, filteredJournalAccounts.length - 1)
                );
              }
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              if (filteredJournalAccounts.length > 0) {
                setJournalAccountHighlightedIndex((previous) => Math.max(previous - 1, 0));
              }
            } else if (event.key === "Enter") {
              if (
                filteredJournalAccounts.length > 0 &&
                journalAccountHighlightedIndex >= 0 &&
                journalAccountHighlightedIndex < filteredJournalAccounts.length
              ) {
                event.preventDefault();
                handleJournalAccountSelect(filteredJournalAccounts[journalAccountHighlightedIndex]);
              }
            }
          }}
          data-testid="input-journal-sidebar-search"
        />
      </div>

      <div className="flex-1 overflow-y-auto p-2" ref={journalSidebarRef}>
        <div className="space-y-1">
          {filteredJournalAccounts.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">{t("vouchers.noAccountsFound")}</div>
          ) : (
            filteredJournalAccounts.map((account, index) => {
              const isHighlighted = index === journalAccountHighlightedIndex && activeJournalRow !== null;
              const selectedEntry = journalEntries[activeJournalRow ?? 0];
              const isSelected = selectedEntry?.accountId === account.id && selectedEntry?.accountType === account.type;
              return (
                <JournalAccountOption
                  key={`${account.type}-${account.id}`}
                  name={account.name}
                  onSelect={() => handleJournalAccountSelect(account)}
                  highlighted={isHighlighted}
                  selected={isSelected}
                  testId={`journal-account-option-${index}`}
                >
                  <JournalBalance
                    balance={journalBalances.getAccountBalance(account.type, account.id)}
                    formatAmount={formatAmount}
                  />
                </JournalAccountOption>
              );
            })
          )}
        </div>
      </div>
    </Card>
  );
}

/** One account in the panel, with its balance on the right. */
function JournalAccountOption(props: {
  name: string;
  onSelect: () => void;
  highlighted: boolean;
  selected: boolean;
  testId: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={props.onSelect}
      className={cn(
        "w-full text-start px-3 py-2.5 rounded-lg text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring hover-elevate active-elevate-2 flex items-center justify-between gap-2",
        props.highlighted && "bg-accent",
        props.selected && "bg-primary/10"
      )}
      data-testid={props.testId}
    >
      <div className="flex-1 truncate font-medium">{props.name}</div>
      <div className="text-xs">{props.children}</div>
    </button>
  );
}

function SidebarHeading({
  activeJournalRow,
  handleOpenCreateAccountModal,
  setShowAccountSidebar,
}: {
  activeJournalRow: number | null;
  handleOpenCreateAccountModal: Model["handleOpenCreateAccountModal"];
  setShowAccountSidebar: Model["setShowAccountSidebar"];
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="flex items-center justify-between gap-2 mb-2">
      <h3 className="text-sm font-semibold">{t("vouchers.searchAccounts2")}</h3>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => handleOpenCreateAccountModal("journal", activeJournalRow ?? undefined)}
          data-testid="button-journal-create-account"
        >
          <Plus className="h-4 w-4 me-1" />
          {t("vouchers.new")}
        </Button>
        <button
          type="button"
          onClick={() => setShowAccountSidebar(false)}
          className="text-xs text-muted-foreground hover:text-foreground"
          data-testid="button-close-account-sidebar"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
