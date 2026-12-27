import type { DbTransaction } from "../../../db";
import { writeDaybookEntry } from "../helpers/factoryRecordHelpers";
import { toMoney } from "../../../lib/money";
import { parseMixBatchCreateRequest } from "../../../routes/factory/mix-batches/parseMixBatchCreateRequest";
import { insertMixBatchTx } from "../../../routes/factory/mix-batches/insertMixBatchTx";
import { consumeMixBatchSourcesTx } from "../../../routes/factory/mix-batches/consumeMixBatchSourcesTx";

export async function createMixTx(
  tx: DbTransaction,
  mixBatchCreateRequest: Extract<ReturnType<typeof parseMixBatchCreateRequest>, { done: false }>,
  actor: { today: string; userId: string; username: string }
) {
  const {
    companyId,
    supplierSources,
    onHandOnly,
    openingBatchId,
    name,
    notes,
    sources,
    batchSources,
    operatorUser,
    batchDate,
    hasOpeningBatch,
    weightOf,
  } = mixBatchCreateRequest;

  const mixBatch = await insertMixBatchTx(
    { companyId, hasOpeningBatch, openingBatchId, supplierSources, onHandOnly, weightOf, batchDate },
    tx,
    actor
  );
  const { batchCode, mixCost, sourceRecords } = mixBatch;

  const result = await consumeMixBatchSourcesTx(
    {
      sources,
      onHandOnly,
      companyId,
      weightOf,
      batchSources,
      batchDate,
      name,
      notes,
      operatorUser,
      mixCost,
      sourceRecords,
      batchCode,
    },
    tx,
    actor
  );

  const mbToday = actor.today;
  const mbTxDate = batchDate || mbToday;
  await writeDaybookEntry(tx, {
    companyId,
    txDate: mbTxDate,
    txType: "MIX_BATCH_CREATED",
    referenceId: result.id,
    referenceTable: "factory_mix_batches",
    description: `Mix batch created: ${result.batchCode}${result.name ? ` – ${result.name}` : ""} (${toMoney(result.totalWeightKg).toFixed(1)} kg)`,
    amountCurrency: toMoney(result.totalCost).toNumber(),
    amountUsd: toMoney(result.totalCost).toNumber(),
  });
  return result;
}
