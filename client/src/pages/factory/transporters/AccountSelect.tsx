// Extracted from ./FactoryTransportersPaymentDialog.tsx

export const API = "/api/factory/transporters";

export type LedgerAccount = { id: number; name: string; accountType: string };

export type Transporter = {
  id: number;
  name: string;
  phone?: string;
  notes?: string;
  totalCharged: number;
  totalPaid: number;
  outstanding: number;
};

type Transaction = {
  id: number;
  txType: "charge" | "payment";
  amount: string;
  txDate: string;
  description?: string;
  runningBalance: number;
};

export type TransporterDetail = Transporter & { transactions: Transaction[] };
