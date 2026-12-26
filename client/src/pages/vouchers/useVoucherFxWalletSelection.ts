// Extracted from ./useVoucherFxWalletPayment.ts
import type { UseFormReturn } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import type { useVoucherFxWallets } from "./useVoucherFxWallets";
import { API } from "@/lib/api/endpoints";
import { vouchersText } from "@/i18n/catalog/vouchers";

export function useVoucherFxWalletSelection(
  { fxWallets }: Pick<ReturnType<typeof useVoucherFxWallets>, "fxWallets">,
  activeTab: {
    selectedCompany: { id: number } | null | undefined;
    isFactoryMode: boolean;
    isFactoryCompany: boolean;
    isPOS: boolean;
    activeTab: string;
    voucherIdToEdit: number | null;
    paymentAccountType: string;
    paymentAccountId: number;
    entries: VoucherFormData["entries"];
    form: UseFormReturn<VoucherFormData>;
    payFromAccounts: CombinedAccount[];
  }["activeTab"],
  voucherIdToEdit: {
    selectedCompany: { id: number } | null | undefined;
    isFactoryMode: boolean;
    isFactoryCompany: boolean;
    isPOS: boolean;
    activeTab: string;
    voucherIdToEdit: number | null;
    paymentAccountType: string;
    paymentAccountId: number;
    entries: VoucherFormData["entries"];
    form: UseFormReturn<VoucherFormData>;
    payFromAccounts: CombinedAccount[];
  }["voucherIdToEdit"],
  paymentAccountType: {
    selectedCompany: { id: number } | null | undefined;
    isFactoryMode: boolean;
    isFactoryCompany: boolean;
    isPOS: boolean;
    activeTab: string;
    voucherIdToEdit: number | null;
    paymentAccountType: string;
    paymentAccountId: number;
    entries: VoucherFormData["entries"];
    form: UseFormReturn<VoucherFormData>;
    payFromAccounts: CombinedAccount[];
  }["paymentAccountType"],
  paymentAccountId: {
    selectedCompany: { id: number } | null | undefined;
    isFactoryMode: boolean;
    isFactoryCompany: boolean;
    isPOS: boolean;
    activeTab: string;
    voucherIdToEdit: number | null;
    paymentAccountType: string;
    paymentAccountId: number;
    entries: VoucherFormData["entries"];
    form: UseFormReturn<VoucherFormData>;
    payFromAccounts: CombinedAccount[];
  }["paymentAccountId"],
  entries: {
    selectedCompany: { id: number } | null | undefined;
    isFactoryMode: boolean;
    isFactoryCompany: boolean;
    isPOS: boolean;
    activeTab: string;
    voucherIdToEdit: number | null;
    paymentAccountType: string;
    paymentAccountId: number;
    entries: VoucherFormData["entries"];
    form: UseFormReturn<VoucherFormData>;
    payFromAccounts: CombinedAccount[];
  }["entries"],
  selectedCompany: {
    selectedCompany: { id: number } | null | undefined;
    isFactoryMode: boolean;
    isFactoryCompany: boolean;
    isPOS: boolean;
    activeTab: string;
    voucherIdToEdit: number | null;
    paymentAccountType: string;
    paymentAccountId: number;
    entries: VoucherFormData["entries"];
    form: UseFormReturn<VoucherFormData>;
    payFromAccounts: CombinedAccount[];
  }["selectedCompany"],
  isFactoryMode: {
    selectedCompany: { id: number } | null | undefined;
    isFactoryMode: boolean;
    isFactoryCompany: boolean;
    isPOS: boolean;
    activeTab: string;
    voucherIdToEdit: number | null;
    paymentAccountType: string;
    paymentAccountId: number;
    entries: VoucherFormData["entries"];
    form: UseFormReturn<VoucherFormData>;
    payFromAccounts: CombinedAccount[];
  }["isFactoryMode"],
  isPOS: {
    selectedCompany: { id: number } | null | undefined;
    isFactoryMode: boolean;
    isFactoryCompany: boolean;
    isPOS: boolean;
    activeTab: string;
    voucherIdToEdit: number | null;
    paymentAccountType: string;
    paymentAccountId: number;
    entries: VoucherFormData["entries"];
    form: UseFormReturn<VoucherFormData>;
    payFromAccounts: CombinedAccount[];
  }["isPOS"]
) {
  const selectedFxWallet =
    activeTab === "payment" && !voucherIdToEdit && paymentAccountType === "ledger"
      ? fxWallets?.wallets?.find((w) => w.wallet.ledgerAccountId === paymentAccountId)
      : undefined;

  // A broker's EUR payable is its Parties settlement pool, NOT its GL EUR lines.
  // Other suppliers still use their posted native EUR ledger payable.
  const fxSelectedBeneficiary = entries[0];
  const fxSupplierId =
    selectedFxWallet && fxSelectedBeneficiary?.accountType === "factorySupplier" ? fxSelectedBeneficiary.accountId : 0;
  const {
    data: fxSupplierBalance,
    isPending: fxSupplierBalancePending,
    isError: fxSupplierBalanceError,
  } = useQuery<{
    fxEurPayable?: {
      balance: string;
      basis: "broker-statement" | "native-ledger";
      includeOtw: boolean;
      eligible: boolean;
    };
  }>({
    queryKey: [API.factory.suppliers.path, selectedCompany?.id, fxSupplierId, "balance", "fx-payment"],
    queryFn: async () => {
      const response = await fetch(`/api/factory/suppliers/${fxSupplierId}/balance?fxEurPayout=true`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error(vouchersText("vouchers.unableToLoadSupplier"));
      return response.json();
    },
    enabled: !!fxSupplierId && isFactoryMode && !isPOS,
    staleTime: 15_000,
  });
  return {
    selectedFxWallet,
    fxSelectedBeneficiary,
    fxSupplierId,
    fxSupplierBalance,
    fxSupplierBalancePending,
    fxSupplierBalanceError,
  };
}
