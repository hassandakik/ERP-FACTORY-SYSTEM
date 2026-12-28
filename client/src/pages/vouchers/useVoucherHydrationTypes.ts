// Extracted from ./useVoucherHydration.ts
import { UseFormReturn } from "react-hook-form";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { Voucher, VoucherEntry } from "@shared/schema";
import type { SavedLineAccount } from "./savedLineAccounts";
import type { VoucherFormData } from "./voucherTypes";
import type {
  BankAccount,
  LedgerAccount,
  Supplier,
  Customer,
  Employee,
  FixedAsset,
  FactorySupplierBasic,
} from "./voucherTypes";

type HydrationEntry = SavedLineAccount &
  Pick<
    VoucherEntry,
    | "bankAccountId"
    | "ledgerAccountId"
    | "supplierId"
    | "factorySupplierId"
    | "employeeId"
    | "fixedAssetId"
    | "customerId"
    | "debitAmount"
    | "creditAmount"
    | "transactionCurrency"
    | "transactionDebitAmount"
    | "transactionCreditAmount"
    | "narration"
  >;

type HydrationVoucher = Pick<
  Voucher,
  "id" | "voucherType" | "voucherDate" | "description" | "optional" | "currency" | "exchangeRate" | "effectiveDate"
> & { entries?: HydrationEntry[] | null; editVersion?: string | null };

export interface UseVoucherHydrationProps {
  voucherToEdit: HydrationVoucher | null | undefined;
  allAccounts: CombinedAccount[];
  bankAccounts: BankAccount[];
  bankAccountsFetched: boolean;
  ledgerAccounts: LedgerAccount[];
  ledgerAccountsFetched: boolean;
  suppliers: Supplier[];
  suppliersFetched: boolean;
  employees: Employee[];
  fixedAssets: FixedAsset[];
  customers: Customer[];
  customersFetched: boolean;
  factorySuppliersList: FactorySupplierBasic[];
  form: UseFormReturn<VoucherFormData>;
  setTransactionRate: (rate: number) => void;
  setVoucherEffectiveDate: (date: string) => void;
}
