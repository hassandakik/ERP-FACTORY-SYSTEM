import type { PoolClient } from "pg";
import { chargeInput, chargeTotals, cost, kinds, type Charge, type InputCharge } from "@shared/salesTransferCharges";
import { DraftError, payees } from "./draftCatalog";

export function normalize(input: InputCharge[] | undefined, stage: "source" | "properties"): Charge[] {
  const result = chargeInput.safeParse(input ?? []);
  if (!result.success) throw new DraftError("Check charge amounts, types and accounts.");
  return result.data.map((c) => ({
    charge_id: c.id.toLowerCase(),
    account_id: c.accountId,
    stage,
    amount: cost("0", [c]),
    narration: c.type + (c.note ? " · " + c.note : ""),
  }));
}
export async function credits(db: PoolClient, company: number, charges: Charge[]) {
  if (!charges.length) return [];
  const ids = [...new Set(charges.map((c) => c.account_id))];
  if ((await payees(db, company, ids)).length !== ids.length)
    throw new DraftError("Choose active payable accounts in this company.");
  return charges.map((c) => ({ ledgerAccountId: c.account_id, credit: c.amount, narration: c.narration }));
}
export function totals(goods: string, charges: Charge[]) {
  const amounts = chargeTotals(charges);
  const extra = cost("0", charges);
  const landed = cost(goods, charges);
  if (
    landed.length > 21 ||
    cost(
      "0",
      amounts.map((amount) => ({ amount })),
    ) !== extra
  )
    throw new DraftError("Check transfer cost and charge categories.");
  return { amounts, extra, landed };
}
export async function applyCharges(
  db: PoolClient,
  po: number,
  company: number,
  goods: string,
  charges: Charge[],
  existing: Charge[],
) {
  if (!charges.length) return;
  const { amounts, extra, landed } = totals(goods, charges);
  const {
    rows: [target],
  } = await db.query<{ container_id: number }>(
    `UPDATE purchase_orders SET freight=$3,surcharge=$4,fumigation=$5,document_charges=$6,
 native_freight=$3,native_surcharge=$4,native_fumigation=$5,native_document_charges=$6
 WHERE id=$1 AND company_id=$2 AND items_total=$7 RETURNING container_id`,
    [po, company, ...amounts, goods],
  );
  if (!target) throw new DraftError("Missing charge target.");
  await db.query("UPDATE containers SET charges_total=$1,grand_total=$2 WHERE id=$3 AND company_id=$4", [
    extra,
    landed,
    target.container_id,
    company,
  ]);
  const prior = chargeTotals(existing);
  for (const [i, type] of kinds.entries()) {
    if (amounts[i] === prior[i]) continue;
    if (prior[i] === "0.00")
      await db.query("INSERT INTO container_charges(container_id,charge_type,amount) VALUES($1,$2,$3)", [
        target.container_id,
        type,
        amounts[i],
      ]);
    else if (
      (
        await db.query(
          "UPDATE container_charges SET amount=$3 WHERE container_id=$1 AND charge_type=$2 AND amount=$4",
          [target.container_id, type, amounts[i], prior[i]],
        )
      ).rowCount !== 1
    )
      throw new DraftError("The container charges changed.");
  }
}
