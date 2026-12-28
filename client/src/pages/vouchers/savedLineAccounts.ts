// The account of a saved voucher line. The server names it on the line itself; the account lists
// this browser holds can be older than the account, so they are not enough on their own.

/** The account ids and names GET /api/vouchers/:id sends with every line. */
export interface SavedLineAccount {
  ledgerAccountId?: number | null;
  bankAccountId?: number | null;
  supplierId?: number | null;
  factorySupplierId?: number | null;
  employeeId?: number | null;
  fixedAssetId?: number | null;
  customerId?: number | null;
  accountName?: string | null;
  bankAccountName?: string | null;
  supplierName?: string | null;
  factorySupplierName?: string | null;
  employeeFirstName?: string | null;
  employeeLastName?: string | null;
  fixedAssetName?: string | null;
  customerName?: string | null;
}

export interface AccountLists {
  ledgerAccounts: { id: number; name: string }[];
  bankAccounts: { id: number; bankName: string }[];
  suppliers: { id: number; legalName: string }[];
  factorySuppliersList: { id: number; name: string }[];
  employees: { id: number; firstName: string; lastName: string }[];
  fixedAssets: { id: number; name: string }[];
  customers: { id: number; legalName: string }[];
}

const FIELDS = {
  customer: "customerId",
  bank: "bankAccountId",
  ledger: "ledgerAccountId",
  supplier: "supplierId",
  factorySupplier: "factorySupplierId",
  employee: "employeeId",
  fixedAsset: "fixedAssetId",
} as const;
export type SavedAccountType = keyof typeof FIELDS;

// Customer lines can carry a ledger id too. The payment account gives the customer precedence,
// the other lines the ledger, and a journal line its bank.
const ORDERS: Record<"payment" | "line" | "journal", readonly SavedAccountType[]> = {
  payment: ["customer", "bank", "ledger", "supplier", "factorySupplier", "employee", "fixedAsset"],
  line: ["ledger", "bank", "supplier", "factorySupplier", "employee", "fixedAsset", "customer"],
  journal: ["bank", "ledger", "supplier", "factorySupplier", "employee", "fixedAsset", "customer"],
};

const fullName = (first?: string | null, last?: string | null) => [first, last].filter(Boolean).join(" ");

const byId = <T extends { id: number }>(rows: T[], id: number) => rows.find((row) => row.id === id);

const LISTED: Record<SavedAccountType, (lists: AccountLists, id: number) => string | undefined> = {
  customer: (lists, id) => byId(lists.customers, id)?.legalName,
  bank: (lists, id) => byId(lists.bankAccounts, id)?.bankName,
  ledger: (lists, id) => byId(lists.ledgerAccounts, id)?.name,
  supplier: (lists, id) => byId(lists.suppliers, id)?.legalName,
  factorySupplier: (lists, id) => byId(lists.factorySuppliersList, id)?.name,
  employee: (lists, id) => {
    const employee = byId(lists.employees, id);
    return employee && fullName(employee.firstName, employee.lastName);
  },
  fixedAsset: (lists, id) => byId(lists.fixedAssets, id)?.name,
};

const SAVED: Record<SavedAccountType, (line: SavedLineAccount) => string | null | undefined> = {
  customer: (line) => line.customerName,
  bank: (line) => line.bankAccountName,
  ledger: (line) => (line.accountName === "Unknown Account" ? "" : line.accountName),
  supplier: (line) => line.supplierName,
  factorySupplier: (line) => line.factorySupplierName,
  employee: (line) => fullName(line.employeeFirstName, line.employeeLastName),
  fixedAsset: (line) => line.fixedAssetName,
};

function accountOf(line: SavedLineAccount, order: readonly SavedAccountType[]) {
  for (const accountType of order) {
    const accountId = line[FIELDS[accountType]];
    if (accountId) return { accountType, accountId };
  }
  return null;
}

/** The account a saved line is on, named from the lists or, when they do not have it, from the line. */
export function savedLineAccount(line: SavedLineAccount, lists: AccountLists, order: keyof typeof ORDERS) {
  const account = accountOf(line, ORDERS[order]);
  if (!account) return { accountType: order === "payment" ? "bank" : "ledger", accountId: 0, accountName: "" } as const;
  const { accountType, accountId } = account;
  return { ...account, accountName: LISTED[accountType](lists, accountId) || SAVED[accountType](line) || "" };
}

/**
 * Whether every line can be shown without waiting for the account lists. A bank line still
 * waits for the bank list: the form shows its bank, and the line carries only its account name.
 */
export function savedLinesAreNamed(lines: SavedLineAccount[], bankAccountsFetched: boolean): boolean {
  return lines.every((line) => {
    if (line.bankAccountId && !bankAccountsFetched) return false;
    return ORDERS.payment.every((type) => !line[FIELDS[type]] || !!SAVED[type](line));
  });
}

/** Whether two saved lines are on the same account (fixed assets are never a payment account). */
export function sharesAccount(a: SavedLineAccount, b: SavedLineAccount): boolean {
  return ORDERS.line.some((type) => type !== "fixedAsset" && !!a[FIELDS[type]] && a[FIELDS[type]] === b[FIELDS[type]]);
}
