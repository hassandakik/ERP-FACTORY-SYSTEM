// Extracted from ./containerOffloadLifecycleGuard.ts
import type { Request, Response } from "express";
import {
  collectContainerOffloadAdditionalChargeLedgerIds,
  collectContainerOffloadLedgerIds,
} from "../../services/containers/containerOffloadLifecyclePolicy";
import type { PoolClient } from "pg";

interface LedgerSnapshot {
  id: number;
  account_type: string | null;
  name: string | null;
}

const OFFICE_INVALID_ACCOUNT_TYPES = new Set([
  "Expense",
  "Direct Expense",
  "Indirect Expense",
  "Income",
  "Liability",
  "Current Liability",
  "Profit",
  "Government Taxes",
  "COGS",
]);

export async function validateContainerOffloadRequest({
  res,
  release,
  client,
  containerId,
  companyId,
  locationId,
  req,
}: OffloadRequestContext) {
  res.once("finish", () => void release(true));
  res.once("close", () => void release(false));

  const containerResult = await client.query<{ id: number; status: string; company_id: number }>(
    `SELECT id, status, company_id
       FROM containers
       WHERE id = $1 AND company_id = $2
       LIMIT 1
       FOR KEY SHARE`,
    [containerId, companyId]
  );
  const container = containerResult.rows[0];
  if (!container) {
    res.status(404).json({ message: "Container not found for the selected company" });
    return { done: true as const, value: undefined };
  }
  const hasContainerOffloadable = () => container.status !== "OTW" && container.status !== "OFFLOADED";
  if (hasContainerOffloadable()) {
    res.status(409).json({
      code: "CONTAINER_NOT_OFFLOADABLE",
      message: `Container status ${container.status} cannot be offloaded.`,
    });
    return { done: true as const, value: undefined };
  }
  const locationResult = await client.query<{ id: number }>(
    `SELECT id
       FROM locations
       WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL
       LIMIT 1
       FOR SHARE`,
    [locationId, companyId]
  );
  if (!locationResult.rows[0]) {
    res.status(400).json({ message: "Invalid location for the selected company" });
    return { done: true as const, value: undefined };
  }

  const purchaseOrders = await client.query<{
    id: number;
    freight_paid_by: string | null;
    freight_own_account_id: number | null;
    freight_parent_account_id: number | null;
  }>(
    `SELECT id, freight_paid_by, freight_own_account_id, freight_parent_account_id
       FROM purchase_orders
       WHERE container_id = $1 AND company_id = $2
       ORDER BY id
       FOR SHARE`,
    [containerId, companyId]
  );

  if (purchaseOrders.rows.length === 0) {
    res.status(400).json({ message: "Container has no purchase orders to offload" });
    return { done: true as const, value: undefined };
  }

  const purchaseOrderIds = purchaseOrders.rows.map((row) => Number(row.id));
  const lineItems = await client.query<{ id: number }>(
    `SELECT id
       FROM po_line_items
       WHERE po_id = ANY($1::int[])
       ORDER BY id
       FOR SHARE`,
    [purchaseOrderIds]
  );
  if (lineItems.rows.length === 0) {
    res.status(400).json({ message: "Container purchase orders have no line items" });
    return { done: true as const, value: undefined };
  }
  const resolveBody = () => req.body ?? {};
  const requestedLedgerIds = collectContainerOffloadLedgerIds(resolveBody());
  let ledgerSnapshots: LedgerSnapshot[] = [];
  if (requestedLedgerIds.length > 0) {
    const ledgerResult = await client.query<LedgerSnapshot>(
      `SELECT id, account_type, name
         FROM ledger_accounts
         WHERE company_id = $1
           AND id = ANY($2::int[])
           AND deleted_at IS NULL
         ORDER BY id
         FOR SHARE`,
      [companyId, requestedLedgerIds]
    );
    ledgerSnapshots = ledgerResult.rows;
    const foundIds = new Set(ledgerSnapshots.map((row) => Number(row.id)));
    const missingId = requestedLedgerIds.find((id) => !foundIds.has(id));
    if (missingId) {
      res.status(400).json({ message: `Ledger account #${missingId} not found for the selected company` });
      return { done: true as const, value: undefined };
    }
  }
  const accountById = new Map(ledgerSnapshots.map((row) => [Number(row.id), row]));
  const parseOfficeChargesResult = parseOfficeCharges(req, accountById, res);
  if (parseOfficeChargesResult !== undefined) return parseOfficeChargesResult;
  const additionalLedgerIds = new Set(collectContainerOffloadAdditionalChargeLedgerIds(req.body ?? {}));
  for (const ledgerId of additionalLedgerIds) {
    const account = accountById.get(ledgerId);
    if (!account) continue;
    const hasAdditionalChargesCannotCredit = () => account.account_type === "Direct Expense" || account.account_type === "Indirect Expense";
    if (hasAdditionalChargesCannotCredit()) {
      const buildContainerOffloadRequestResponse = () => ({
        message: `Additional charges cannot credit the "${account.name ?? `ID ${ledgerId}`}" expense account.`,
      });
      res.status(400).json(buildContainerOffloadRequestResponse());
      return { done: true as const, value: undefined };
    }
  }
  return { done: false as const, purchaseOrders };
}

function parseOfficeCharges(req: Request, accountById: Map<number, LedgerSnapshot>, res: Response) {
  const officeCharges = Number(req.body?.officeCharges ?? 0);
  const officeChargesAccountId = Number(req.body?.officeChargesAccountId);
  if (Number.isFinite(officeCharges) && officeCharges > 0 && Number.isInteger(officeChargesAccountId)) {
    const account = accountById.get(officeChargesAccountId);
    if (!account || OFFICE_INVALID_ACCOUNT_TYPES.has(account.account_type ?? "")) {
      res.status(400).json({
        message: `Office charges account "${account?.name ?? `ID ${officeChargesAccountId}`}" has an invalid account type. It must be an Asset-type account.`,
      });
      return { done: true as const, value: undefined };
    }
  }
}

type OffloadRequestContext = {
  res: Response;
  release: (commit: boolean) => Promise<void>;
  client: PoolClient;
  containerId: number;
  companyId: number;
  locationId: number;
  req: Request;
};
