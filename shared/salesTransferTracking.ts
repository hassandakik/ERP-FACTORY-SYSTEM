export type TransferRecord = {
  id: string;
  number: string;
  properties: string;
  destination: string;
  currency: string;
  firstPo: string | null;
  secondPo: string | null;
  container: string | null;
  status: string;
  revisions: {
    version: number;
    action: string;
    state: string;
    date: string;
    recorded: string;
    actor: string;
    reason: string;
    quantity: string | null;
    goods: string;
    charges: string;
    vouchers: number[];
  }[];
  receipts: {
    id: string;
    active: boolean;
    date: string;
    location: number;
    local: string;
    inventoryValue: string;
    cost: string;
    voucher: number;
  }[];
};
export type HistoryPage = { source: number; orders: TransferRecord[]; more: boolean };
