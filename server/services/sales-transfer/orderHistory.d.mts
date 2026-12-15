import type { PoolClient } from "pg";

export interface DraftCommand {
  action: "save";
  orderId: string;
  route: {
    source: number;
    properties: number;
    destination: number;
    number: string;
    currency: string;
    entireLocationId: number | null;
  };
  expectedVersion: number;
  requestKey: string;
  effectiveDate: string;
  basis: "periodic" | "perpetual";
  supplierId: number;
  actorId: string;
  reason: string;
  goodsValue: string;
  lines: {
    location_id: number;
    stock_item_id: number;
    quantity: string;
    average_rate: string;
    relieved_value: string;
  }[];
  charges: import("@shared/salesTransferCharges").Charge[];
}

export function appendSalesTransferTx(
  tx: PoolClient,
  command: DraftCommand,
  guards: { authorize: (client: PoolClient, input: DraftCommand) => boolean },
): Promise<{ version: number; state: string; replayed: boolean }>;
export function readSalesTransferTx(
  tx: PoolClient,
  sourceId: number,
  orderId: string,
  version?: number | null,
): Promise<unknown>;

export type ConfirmationCommand = Omit<DraftCommand, "action" | "lines"> & {
  action: "confirm";
  lines: Array<DraftCommand["lines"][number] & { properties_item_id: number }>;
};
export type TransferLink =
  | { stage: "source"; voucher_id: number }
  | { stage: "source"; movement_id: number }
  | { stage: "properties"; po_id: number };
export function appendSalesTransferTx(
  tx: PoolClient,
  command: ConfirmationCommand,
  guards: {
    authorize: (client: PoolClient, input: ConfirmationCommand) => boolean;
    post: (client: PoolClient, input: ConfirmationCommand, version: number) => Promise<TransferLink[]>;
  },
): Promise<{ version: number; state: string; replayed: boolean }>;

export type ResaleCommand = Omit<ConfirmationCommand, "action" | "lines"> & {
  action: "resell";
  lines: Array<ConfirmationCommand["lines"][number] & { destination_item_id: number }>;
};
export type ResaleLink =
  | { stage: "destination"; po_id: number }
  | { stage: "destination"; trade_id: number }
  | { stage: "properties" | "destination"; voucher_id: number };
export function appendSalesTransferTx(
  tx: PoolClient,
  command: ResaleCommand,
  guards: {
    authorize: (client: PoolClient, input: ResaleCommand) => boolean;
    post: () => Promise<ResaleLink[]>;
  },
): Promise<{ version: number; state: string; replayed: boolean }>;

export type ReverseCommand = Omit<DraftCommand, "action" | "lines"> & {
  action: "reverse";
  lines: Array<ConfirmationCommand["lines"][number] & { destination_item_id: number | null }>;
  mode: "reverse" | "replace";
  evidence: string;
};
export type ReversalLink = TransferLink | ResaleLink;
export function appendSalesTransferTx(
  tx: PoolClient,
  command: ReverseCommand,
  guards: {
    authorize: () => boolean;
    post: () => Promise<ReversalLink[]>;
  },
): Promise<{ version: number; state: string; replayed: boolean }>;
