// Extracted from ./AccountsLegacy.tsx
import { useCallback, useEffect, useMemo, useState } from "react";
import { getQueryFn } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useAccountDisplayOrder } from "@/hooks/useAccountDisplayOrder";
import type { Account, FxAgentAccountBalance } from "./accountTypes";
import { accountSide } from "./accountSide";
import { useAccountsLegacyModel } from "../accountslegacy/useAccountsLegacyModel";
import {
  presentIntercompanyAccount,
  showInIntercompanyAccountsOverview,
} from "../accountslegacy/intercompanyAccountPresentation";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import {
  projectGoldenCoastFreshStartAccounts,
  projectGoldenCoastFreshStartStatement,
  useGoldenCoastFreshStartPresentation,
} from "../accountslegacy/goldenCoastFreshStartPresentation";
import { accountsText } from "@/i18n/catalog/accounts";

function isInsuranceMemberLedger(account: Account) {
  return (
    account.type === "ledger" &&
    (account.classificationName ?? account.name).trim().toLocaleLowerCase().startsWith("insurance - ")
  );
}

function countOverviewAccounts(accounts: Account[], appMode: string) {
  let totalAccounts = 0;
  let accountsWithBalance = 0;
  let debitAccounts = 0;
  for (const account of accounts) {
    if (account.type === "displayGroup" || account.subType === "Group") continue;
    if (appMode === "factory" && isInsuranceMemberLedger(account)) continue;
    if (!showInIntercompanyAccountsOverview(account, appMode)) continue;
    totalAccounts++;
    if (Math.abs(Number(account.balance) || 0) <= 0.001) continue;
    accountsWithBalance++;
    if (accountSide(account) === "Dr") debitAccounts++;
  }
  return { totalAccounts, accountsWithBalance, debitAccounts };
}

/** Links from the Accounts page to the unified accounting workspaces. */
function accountingWorkspaceLinks(modePrefix: string) {
  return [
    { testId: "button-open-items", label: accountsText("accounts.openItems"), path: "open-items" },
    {
      testId: "button-cash-bank-reconciliation",
      label: accountsText("accounts.cashBankReconciliation"),
      path: "cash-bank",
    },
    { testId: "button-monetary-fx", label: accountsText("accounts.multiCurrencyAccounting"), path: "monetary-fx" },
    ...(modePrefix !== "/properties"
      ? [
          {
            testId: "button-factory-production-accounting",
            label: accountsText("accounts.factoryProductionAccounting"),
            path: modePrefix === "/factory" ? "production" : "factory-production",
          },
        ]
      : []),
    { testId: "button-unified-rental-accounting", label: accountsText("accounts.rentalAccounting"), path: "rentals" },
    {
      testId: "button-group-consolidation",
      label: accountsText("accounts.intercompanyConsolidation"),
      path: "consolidation",
    },
    { testId: "button-historical-accounting", label: accountsText("accounts.historicalAccounting"), path: "history" },
    {
      testId: "button-professional-financial-statements",
      label: accountsText("accounts.financialStatements"),
      path: "statements",
    },
    { testId: "button-fiscal-review", label: accountsText("accounts.fiscalClosingAudit"), path: "fiscal-review" },
    {
      testId: "button-unified-accounting-dashboard",
      label: accountsText("accounts.unifiedAccountingDashboard"),
      path: "dashboard",
    },
    {
      testId: "button-unified-accounting-rollout",
      label: accountsText("accounts.unifiedAccountingRollout"),
      path: "rollout",
    },
  ];
}

export function useAccountsState() {
  const model = useAccountsLegacyModel();
  // View Only and Create Only cannot edit or reorder existing accounts.
  const { allowed: canChangeExistingRecords } = useExistingRecordChangeAccess();
  const { selectedAccount, selectedAccountIsLedger } = model;
  const accountOrder = useAccountDisplayOrder(model.accountTabAccess.showViewAccounts);
  const displayLayout = accountOrder.layout;
  const isPhone = useErpPhoneLayout();
  // An open statement owns the phone screen: its own header carries Back and the statement actions.
  const phoneStatementOpen = isPhone && !!selectedAccount;
  const { showViewAccounts, showFindVoucher, unresolvedFactoryAccess } = model.accountTabAccess;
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
  const { appMode, allAccounts, filteredAccounts, broughtForwardBalance, closingBalance, vouchersWithBalance } = model;
  const { toDate } = model.periodFilter;
  type WalletReport = { wallets: Array<{ wallet: { ledgerAccountId: number } } & FxAgentAccountBalance> };
  const { data: fxAgentData } = useQuery<WalletReport>({
    queryKey: ["/api/factory/fx-agent-wallets", model.selectedCompany?.id, toDate || null],
    enabled: appMode === "factory" && !!model.selectedCompany?.id && activeAccountTab === "view",
    staleTime: 30_000,
    queryFn: (context) =>
      getQueryFn<WalletReport>({ on401: "throw" })({
        ...context,
        queryKey: ["/api/factory/fx-agent-wallets?" + new URLSearchParams(toDate ? { asOf: toDate } : {})],
      }),
  });
  const walletByLedgerId = useMemo(
    () => new Map((fxAgentData?.wallets ?? []).map((snapshot) => [snapshot.wallet.ledgerAccountId, snapshot])),
    [fxAgentData]
  );
  const withFxWallet = useCallback(
    (account: Account): Account => {
      if (appMode !== "factory" || account.type !== "ledger") return account;
      const fxWallet = walletByLedgerId.get(account.accountId);
      return fxWallet ? { ...account, fxWallet } : account;
    },
    [appMode, walletByLedgerId]
  );

  const freshStartAccount = useMemo(
    () => allAccounts.find((account) => account.subType === "gc_partner_capital" && account.active !== false),
    [allAccounts]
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
  const visibleFilteredAccounts = useMemo(() => {
    const accounts = projectGoldenCoastFreshStartAccounts(filteredAccounts, freshStartPresentation);
    return appMode === "factory"
      ? accounts.filter((account) => !isInsuranceMemberLedger(account)).map(withFxWallet)
      : accounts
          .filter((account) => showInIntercompanyAccountsOverview(account, appMode))
          .map((account) => presentIntercompanyAccount(account, appMode));
  }, [filteredAccounts, freshStartPresentation, appMode, withFxWallet]);
  const selectedFreshStartPresentation =
    selectedAccount?.subType === "gc_partner_capital" && selectedAccount.accountId === freshStartAccount?.accountId
      ? freshStartPresentation
      : null;
  const presentedSelectedAccount = selectedAccount
    ? withFxWallet(projectGoldenCoastFreshStartAccounts([selectedAccount], selectedFreshStartPresentation)[0])
    : null;
  const presentedStatement = useMemo(
    () =>
      projectGoldenCoastFreshStartStatement({
        openingBalance: broughtForwardBalance,
        closingBalance,
        vouchersWithBalance,
        presentation: selectedFreshStartPresentation,
      }),
    [broughtForwardBalance, closingBalance, vouchersWithBalance, selectedFreshStartPresentation]
  );
  const presentedSearchModel = { ...model, filteredAccounts: visibleFilteredAccounts };

  // Counts only, sourced from the existing as-of account list. Do not
  // modify posted balances, group structures or account queries.
  const accountCounts = useMemo(() => {
    const accounts = projectGoldenCoastFreshStartAccounts(allAccounts, freshStartPresentation);
    return countOverviewAccounts(accounts, appMode);
  }, [allAccounts, freshStartPresentation, appMode]);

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

  const unifiedAccountingLinks = accountingWorkspaceLinks(model.modePrefix);
  return {
    model,
    unresolvedFactoryAccess,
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
    accountCounts,
    closeSelectedAccount,
    unifiedAccountingLinks,
  };
}
