// Extracted from ./AccountsLegacy.tsx
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useAccountDisplayOrder } from "@/hooks/useAccountDisplayOrder";
import type { Account, FxAgentAccountBalance } from "./accounts/accountTypes";
import { useAccountsLegacyModel } from "./accountslegacy/useAccountsLegacyModel";
import {
  presentIntercompanyAccount,
  showInIntercompanyAccountsOverview,
} from "./accountslegacy/intercompanyAccountPresentation";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { isFactoryHubAccessReady } from "./factory/FactoryHubAccessState";
import {
  projectGoldenCoastFreshStartAccounts,
  projectGoldenCoastFreshStartStatement,
  useGoldenCoastFreshStartPresentation,
} from "./accountslegacy/goldenCoastFreshStartPresentation";

export function useAccountsState() {
  const model = useAccountsLegacyModel();
  // View Only and Create Only cannot edit or reorder existing accounts.
  const { allowed: canChangeExistingRecords } = useExistingRecordChangeAccess();
  const { selectedAccount, selectedAccountIsLedger } = model;
  const accountOrder = useAccountDisplayOrder();
  const displayLayout = accountOrder.layout;
  const isPhone = useErpPhoneLayout();
  // An open statement owns the phone screen: its own header carries Back and the statement actions.
  const phoneStatementOpen = isPhone && !!selectedAccount;
  const isFactory = model.appMode === "factory";
  const companyId = model.selectedCompany?.id;
  const factoryAccessQuery = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey("/api/factory/my-access", companyId),
    staleTime: 5 * 60000,
    enabled: isFactory && Boolean(companyId),
  });
  const factoryAccessUnresolved = isFactory && !isFactoryHubAccessReady(factoryAccessQuery, companyId);
  const { data: myAccess } = factoryAccessQuery;
  const canUseAccountsTabs = !isFactory || (!factoryAccessUnresolved && myAccess?.hasFactoryAccess === true);
  const hiddenTabs = isFactory ? (myAccess?.hiddenCostFields ?? []) : [];
  const showViewAccounts = canUseAccountsTabs && !hiddenTabs.includes("hide_tab_accounts_view");
  const showFindVoucher = canUseAccountsTabs && !hiddenTabs.includes("hide_tab_accounts_find_voucher");
  const visibleAccountTabs = [showViewAccounts ? "view" : null, showFindVoucher ? "find" : null].filter(
    (value): value is "view" | "find" => value !== null
  );
  const [requestedAccountTab, setRequestedAccountTab] = useState<"view" | "find">("view");
  const activeAccountTab = visibleAccountTabs.includes(requestedAccountTab)
    ? requestedAccountTab
    : visibleAccountTabs[0];

  useEffect(() => {
    if (activeAccountTab && requestedAccountTab !== activeAccountTab) {
      setRequestedAccountTab(activeAccountTab);
    }
  }, [activeAccountTab, requestedAccountTab]);

  // Native FX funds are a presentation layer on top of historical USD vouchers.
  // Group display totals can use currentUsd; statement maths retains the book balance.
  const { data: fxAgentData } = useQuery<{
    wallets: Array<{ wallet: { ledgerAccountId: number } } & FxAgentAccountBalance>;
  }>({
    queryKey: ["/api/factory/fx-agent-wallets", model.selectedCompany?.id, model.periodFilter.toDate || null],
    enabled: model.appMode === "factory" && !!model.selectedCompany?.id && showViewAccounts,
    staleTime: 30_000,
    queryFn: async () => {
      const params = new URLSearchParams();
      if (model.periodFilter.toDate) params.set("asOf", model.periodFilter.toDate);
      const response = await fetch("/api/factory/fx-agent-wallets?" + params.toString(), {
        credentials: "include",
      });
      if (!response.ok) throw new Error("FX wallet balances could not be loaded");
      return response.json();
    },
  });
  const walletByLedgerId = new Map(
    (fxAgentData?.wallets ?? []).map((snapshot) => [snapshot.wallet.ledgerAccountId, snapshot])
  );
  const withFxWallet = (account: Account): Account => {
    if (model.appMode !== "factory" || account.type !== "ledger") return account;
    const fxWallet = walletByLedgerId.get(account.accountId);
    return fxWallet ? { ...account, fxWallet } : account;
  };

  const freshStartAccount = model.allAccounts.find(
    (account) => account.subType === "gc_partner_capital" && account.active !== false
  );
  const freshStartPresentation = useGoldenCoastFreshStartPresentation({
    accountId: freshStartAccount?.accountId,
    subType: freshStartAccount?.subType,
    toDate: model.periodFilter.toDate || null,
  });

  // Golden Coast Net Position owns the Fresh Start residual presentation. The
  // stored equity opening remains untouched in the ledger; this page only
  // projects the list and statement so every visible Fresh Start balance agrees
  // with the Net Position figure for the same as-of date.
  const presentedFilteredAccounts = projectGoldenCoastFreshStartAccounts(
    model.filteredAccounts,
    freshStartPresentation
  );
  // Insurance creates one technical ledger per member ("Insurance - <name>").
  // Those ledgers are required for posting/history, but they are implementation
  // details and should not clutter the Factory Accounts list or account search.
  // Keep the aggregate insurance expense/accounting ledgers visible.
  const visibleFilteredAccounts =
    model.appMode === "factory"
      ? presentedFilteredAccounts
          .filter((account) => !account.name.trim().toLocaleLowerCase().startsWith("insurance - "))
          .map(withFxWallet)
      : presentedFilteredAccounts
          .filter((account) => showInIntercompanyAccountsOverview(account, model.appMode))
          .map((account) => presentIntercompanyAccount(account, model.appMode));
  const selectedFreshStartPresentation =
    selectedAccount?.subType === "gc_partner_capital" && selectedAccount.accountId === freshStartAccount?.accountId
      ? freshStartPresentation
      : null;
  const presentedSelectedAccount = selectedAccount
    ? withFxWallet(projectGoldenCoastFreshStartAccounts([selectedAccount], selectedFreshStartPresentation)[0])
    : null;
  const presentedStatement = projectGoldenCoastFreshStartStatement({
    openingBalance: model.broughtForwardBalance,
    closingBalance: model.closingBalance,
    vouchersWithBalance: model.vouchersWithBalance,
    presentation: selectedFreshStartPresentation,
  });
  const presentedSearchModel = { ...model, filteredAccounts: visibleFilteredAccounts };

  // Counts only, sourced from the existing as-of account list. Do not
  // modify posted balances, group structures or account queries.
  const overviewAccounts = projectGoldenCoastFreshStartAccounts(model.allAccounts, freshStartPresentation).filter(
    (account) =>
      account.type !== "displayGroup" &&
      account.subType !== "Group" &&
      (model.appMode !== "factory" || !account.name.trim().toLocaleLowerCase().startsWith("insurance - ")) &&
      showInIntercompanyAccountsOverview(account, model.appMode)
  );
  const totalAccounts = overviewAccounts.length;
  const accountsWithBalance = overviewAccounts.filter(
    (account) => Math.abs(Number(account.balance) || 0) > 0.001
  ).length;

  const closeSelectedAccount = () => {
    model.setSelectedAccount(null);

    // Accounts can be opened through a deep-link such as
    // ?accountId=123&accountType=ledger. If those parameters remain in the URL,
    // useAccountsLegacyModel immediately auto-selects the same account again after
    // the X button clears local state. Remove the statement-specific parameters at
    // the same time so closing actually returns to the account list.
    const params = new URLSearchParams(window.location.search);
    params.delete("accountId");
    params.delete("accountType");
    params.delete("startDate");
    params.delete("endDate");
    const nextSearch = params.toString();
    window.history.replaceState(
      null,
      "",
      nextSearch ? `${window.location.pathname}?${nextSearch}` : window.location.pathname
    );
  };

  const unifiedAccountingLinks = [
    { testId: "button-open-items", label: "Open Items", path: "open-items" },
    { testId: "button-cash-bank-reconciliation", label: "Cash & Bank Reconciliation", path: "cash-bank" },
    { testId: "button-monetary-fx", label: "Multi-Currency Accounting", path: "monetary-fx" },
    ...(model.modePrefix !== "/properties"
      ? [
          {
            testId: "button-factory-production-accounting",
            label: "Factory Production Accounting",
            path: model.modePrefix === "/factory" ? "production" : "factory-production",
          },
        ]
      : []),
    { testId: "button-unified-rental-accounting", label: "Rental Accounting", path: "rentals" },
    { testId: "button-group-consolidation", label: "Intercompany & Consolidation", path: "consolidation" },
    { testId: "button-historical-accounting", label: "Historical Accounting", path: "history" },
    { testId: "button-professional-financial-statements", label: "Financial Statements", path: "statements" },
    { testId: "button-fiscal-review", label: "Fiscal Closing & Audit", path: "fiscal-review" },
    { testId: "button-unified-accounting-dashboard", label: "Unified Accounting Dashboard", path: "dashboard" },
    { testId: "button-unified-accounting-rollout", label: "Unified Accounting Rollout", path: "rollout" },
  ];
  return {
    model,
    unresolvedFactoryAccess: factoryAccessUnresolved ? factoryAccessQuery : null,
    canChangeExistingRecords,
    selectedAccount,
    selectedAccountIsLedger,
    accountOrder,
    displayLayout,
    phoneStatementOpen,
    showViewAccounts,
    showFindVoucher,
    setRequestedAccountTab,
    activeAccountTab,
    visibleFilteredAccounts,
    presentedSelectedAccount,
    presentedStatement,
    presentedSearchModel,
    totalAccounts,
    accountsWithBalance,
    closeSelectedAccount,
    unifiedAccountingLinks,
  };
}
