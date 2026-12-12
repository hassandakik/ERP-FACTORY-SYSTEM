/**
 * Transactional, idempotent provisioning for a Properties -> ERP container
 * trading pair. This only provisions master data and the mapping policy:
 * it never writes voucher entries, stock, opening balances, or cash.
 */
import { eq } from "drizzle-orm";
import { intercompanyAuditEvents, intercompanyRelationshipPolicies } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../../db";
import { logAudit } from "../../../routes/helpers/_helpers";
import { eligibleDestinations, withinTrustedPair } from "../containerTradingImport";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { tradingProvisioningMessages } from "./tradingProvisioningMessages";
import { propertiesSupplierCode, uniquePropertiesSupplier } from "./tradingProvisioningPlan";
import {
  provisionTradingRelationshipAccounts,
  invalid,
  supplierForPolicy,
  type SupplierRow,
} from "./provisionTradingRelationshipAccounts";

export async function autoProvisionTradingRelationship(args: {
  sourceCompanyId: number;
  destinationCompanyId: number;
  userId: string;
  username: string;
  role: string;
}) {
  const { sourceCompanyId, destinationCompanyId, userId, username, role } = args;
  const allowed = await eligibleDestinations(sourceCompanyId, userId, role);
  if (!allowed.some((company) => company.id === destinationCompanyId)) {
    throw new TradingImportError(403, "Destination company is not authorized", "INTERCOMPANY_DESTINATION_FORBIDDEN");
  }

  return withinTrustedPair(sourceCompanyId, [destinationCompanyId], () =>
    db.transaction(async (tx) => {
      const tradingRelationshipAccounts = await provisionTradingRelationshipAccounts(
        tx,
        sourceCompanyId,
        destinationCompanyId
      );
      if (tradingRelationshipAccounts.done) return tradingRelationshipAccounts.value;
      const { source, existing, suppliers, resolved, created, reusedAccounts } = tradingRelationshipAccounts;

      let destinationSupplier: SupplierRow | undefined;
      if (existing?.destinationSupplierId != null) {
        destinationSupplier = supplierForPolicy(suppliers, existing, source.name);
      } else {
        try {
          destinationSupplier = uniquePropertiesSupplier(suppliers, source.name);
        } catch (error) {
          throw invalid(error instanceof Error ? error.message : tradingProvisioningMessages.ambiguousSupplier);
        }
      }

      let createdSupplier = false;
      if (!destinationSupplier) {
        const code = propertiesSupplierCode(sourceCompanyId, destinationCompanyId);
        const collision = suppliers.find((entry) => entry.code === code);
        if (collision) {
          throw invalid("Reserved Properties supplier code is already used by another supplier: " + code);
        }
        const [supplier] = await tx
          .insert(companyScopedSuppliers)
          .values({
            companyId: destinationCompanyId,
            code,
            legalName: source.name,
            email: "",
            openingBalance: "0",
            active: true,
          })
          .returning();
        destinationSupplier = supplier;
        createdSupplier = true;
      }

      const mapping = {
        ...resolved,
        destinationSupplierId: destinationSupplier.id,
      };

      const [policy] = existing
        ? await tx
            .update(intercompanyRelationshipPolicies)
            .set({
              ...mapping,
              tradeEnabled: true,
              baseCurrency: "USD",
              version: existing.version + 1,
              updatedAt: new Date(),
            })
            .where(eq(intercompanyRelationshipPolicies.id, existing.id))
            .returning()
        : await tx
            .insert(intercompanyRelationshipPolicies)
            .values({
              sourceCompanyId,
              destinationCompanyId,
              relationshipType: "container_trade",
              tradeEnabled: true,
              baseCurrency: "USD",
              ...mapping,
            })
            .returning();

      for (const account of created) {
        await logAudit(
          {
            userId,
            username,
            companyId: account.companyId,
            action: "create",
            tableName: "ledger_accounts",
            recordId: account.id,
            recordIdentifier: account.code,
            changes: {
              name: { old: null, new: account.name },
              code: { old: null, new: account.code },
              accountType: { old: null, new: account.accountType },
              openingBalance: { old: null, new: "0" },
            },
          },
          tx
        );
      }
      if (createdSupplier) {
        await logAudit(
          {
            userId,
            username,
            companyId: destinationCompanyId,
            action: "create",
            tableName: "suppliers",
            recordId: destinationSupplier.id,
            recordIdentifier: destinationSupplier.legalName,
            changes: {
              name: { old: null, new: destinationSupplier.legalName },
              code: { old: null, new: destinationSupplier.code },
              openingBalance: { old: null, new: "0" },
            },
          },
          tx
        );
      }
      await tx.insert(intercompanyAuditEvents).values({
        eventKey: `ic-container-partner:${policy.id}:${policy.version}`,
        relationshipId: policy.id,
        sourceCompanyId,
        actorUserId: userId,
        eventType: "trading-relationship-auto-provisioned",
        sourceReference: "Owner/Developer automatic company-pair setup",
        payload: {
          destinationCompanyId,
          version: policy.version,
          accountMapping: mapping,
          createdAccountIds: created.map((account) => account.id),
          reusedAccounts,
          createdSupplier,
          supplierId: destinationSupplier.id,
          noOpeningBalancesOrVouchersPosted: true,
        },
      });

      return {
        relationshipId: policy.id,
        sourceCompanyId,
        destinationCompanyId,
        tradeEnabled: true,
        status: "configured" as const,
        createdAccounts: created.length,
        reusedAccounts,
        createdSupplier,
        supplierId: destinationSupplier.id,
      };
    })
  );
}
