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
  charges: never[];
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
