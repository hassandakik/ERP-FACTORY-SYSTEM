declare module "hmd-system-connector/security/operations" {
  import type { SecurityKernel } from "hmd-system-connector/security";
  export function createOperationService(
    config: Record<string, unknown>
  ): Pick<SecurityKernel, "requestApproval" | "reviewApproval" | "decideApproval" | "execute">;
}
declare module "hmd-system-connector/mcp/registry" {
  import type { McpToolDefinition } from "hmd-system-connector/mcp";
  import type { OperationDescriptor } from "hmd-system-connector/security";
  import type { createOperationService } from "hmd-system-connector/security/operations";
  // The isolated fixture uses these properties for tamper and replay assertions.
  interface FixturePreview {
    previewId: string;
    plan: {
      request: {
        requestKey: string;
        reason: string;
        locationId: number;
        quantity: string;
        items: { quantity: string }[];
        lines: { amount: string }[];
        localCharges: { amount: string }[];
      };
      effect: { stock: unknown[]; journals: unknown[]; originalStock: unknown[]; retirements: unknown[] };
      document: { items: { quantity: string }[]; charges: { documentCharges: string } };
      canonicalPlan: {
        originalVouchers: { voucherId: number }[];
        journal: { targetId: number; amount: string }[];
        orders: { poNumber: string; itemsTotal: string; charges: { freight: string }; grandTotal: string }[];
        rows: { afterValue: string }[];
        inventoryValue: string;
        destinationOrder: { grandTotal: string };
        mappings: unknown[];
        sourceOrderNumbers: string[];
        chargeJournals: unknown[];
      };
    };
  }
  export function buildMcpRegistry<C>(
    definitions: readonly McpToolDefinition<C>[],
    version: string,
    pageSize?: number
  ): {
    operations: readonly OperationDescriptor<C>[];
    call(
      service: ReturnType<typeof createOperationService>,
      token: string,
      name: string,
      args: Record<string, unknown>
    ): Promise<{
      status: string;
      data: Record<string, unknown> &
        FixturePreview & { matchId: number; revision: string; notes: string; total: string };
      approvalId: string;
      receiptId: string;
      replayed: boolean;
    }>;
  };
}
