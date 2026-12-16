import { and, eq, sql } from "drizzle-orm";
import { factoryBaleProducts, customerProformaLines } from "@shared/schema";
import { sumMoney, toMoney } from "../../../../lib/money";

import type { DbTransaction } from "../../../../db";
import { refuse, type lockCorrectionInputsTx } from "./finalized-reference-eligibility";
const normalized = (code: string | null | undefined) =>
  String(code ?? "")
    .trim()
    .toUpperCase();

type Inputs = Awaited<ReturnType<typeof lockCorrectionInputsTx>>;
async function resolveArticleTx(tx: DbTransaction, inputs: Inputs) {
  const { cid, bale, existing, lines } = inputs;
  const [product] = bale.productId
    ? await tx
        .select()
        .from(factoryBaleProducts)
        .where(and(eq(factoryBaleProducts.companyId, cid), eq(factoryBaleProducts.id, bale.productId)))
    : [];
  const code = existing?.articleCode || bale.articleCode || product?.articleCode;
  if (!code?.trim()) refuse("REF is missing an article code.");
  const matches = lines.filter((l) => normalized(l.articleCode) === normalized(code));
  if (matches.length > 1) refuse("Duplicate invoice article lines must be reconciled first.");
  const line = matches[0];
  const article = line?.articleCode || code.trim();
  return articleNames(line, article, bale, product);
}
type Article = Awaited<ReturnType<typeof resolveArticleTx>>;
function verifyHistoricalPrice({ assignments, correction }: Inputs, { line, article }: Article) {
  const oldGroup = assignments.filter((a) => normalized(a.articleCode) === normalized(article));
  const oldWeight = sumMoney(oldGroup.map((a) => a.weight));
  const mode = line?.pricingMode ?? "per_bale";
  const rate = toMoney(line?.pricePerKg);
  if (line) {
    const oldTotal = historicalTotal();
    function historicalTotal() {
      if (mode !== "per_bale" && mode !== "per_kg") refuse("Unknown historical pricing mode.");
      return mode === "per_kg" ? oldWeight.times(rate).toDecimalPlaces(2) : sumMoney(oldGroup.map((a) => a.priceUsed));
    }
    if (
      oldGroup.length !== line.qty ||
      !oldWeight.eq(toMoney(line.totalWeight)) ||
      !oldTotal.eq(toMoney(line.totalPrice)) ||
      (mode === "per_kg" && !rate.gt(0))
    ) {
      refuse("Historical article pricing or weight does not reconcile. Review before changing.");
    }
  } else if (oldGroup.length || correction.action === "remove") {
    refuse("Existing REF has no matching invoice line.");
  }
  return { oldGroup, oldWeight, mode, rate };
}
async function resolveRateTx(
  tx: DbTransaction,
  { cid, oid, correction, order }: Inputs,
  { line, article }: Article,
  { mode, rate }: ReturnType<typeof verifyHistoricalPrice>
) {
  let defaultPrice = line?.pricePerBale;
  if (correction.action === "add" && !line && order.proformaIdUsed) {
    const proforma = await tx
      .select()
      .from(customerProformaLines)
      .where(
        and(
          eq(customerProformaLines.proformaId, order.proformaIdUsed),
          sql`UPPER(TRIM(${customerProformaLines.articleCode})) = ${normalized(article)}`
        )
      );
    if (proforma.length > 1) refuse("Multiple proforma prices exist for this article. Review first.");
    const extra = await tx.execute(sql`
          SELECT price_per_bale::text AS price FROM customer_order_extra_expected_lines
           WHERE company_id = ${cid} AND order_id = ${oid}
             AND UPPER(TRIM(article_code)) = ${normalized(article)}
        `);
    if (extra.rows.length > 1) refuse("Multiple loading-specific prices exist for this article.");
    if (extra.rows.length) defaultPrice = String(extra.rows[0].price);
    else if (proforma[0]) {
      mode = proforma[0].pricingMode;
      rate = toMoney(proforma[0].pricePerKg);
      defaultPrice = proforma[0].pricePerBale;
    }
  }
  return { mode, rate, defaultPrice };
}
function priceReference(
  { existing, bale, correction }: Inputs,
  { line }: Article,
  { mode, rate, defaultPrice }: Awaited<ReturnType<typeof resolveRateTx>>
) {
  let used = toMoney(existing?.priceUsed);
  if (correction.action === "add") {
    if (mode === "per_kg") {
      rate = confirmedRate(correction, line, rate);
      used = toMoney(bale.weightKg).times(rate).toDecimalPlaces(2);
    } else if (mode === "per_bale") {
      if (correction.unitPrice == null && !defaultPrice)
        refuse("Enter the agreed selling price per bale for this new article.");
      used = toMoney(correction.unitPrice ?? defaultPrice).toDecimalPlaces(2);
    } else refuse("Unknown pricing mode.");
    if (used.lt(0) || !toMoney(bale.weightKg).gt(0)) refuse("Invalid price or physical weight.");
  }
  return { mode, rate, used };
}
export async function priceCorrectionTx(tx: DbTransaction, inputs: Inputs) {
  const { bale, existing, correction } = inputs;
  const resolved = await resolveArticleTx(tx, inputs);
  const { article, line, name, nameAr } = resolved;
  const history = verifyHistoricalPrice(inputs, resolved);
  const { oldWeight, oldGroup } = history;
  const pricing = await resolveRateTx(tx, inputs, resolved, history);
  const { mode, rate, used } = priceReference(inputs, resolved, pricing);
  const qty = oldGroup.length + (correction.action === "add" ? 1 : -1);
  const weight =
    correction.action === "add" ? oldWeight.plus(toMoney(bale.weightKg)) : oldWeight.minus(toMoney(existing?.weight));
  const value =
    mode === "per_kg"
      ? weight.times(rate).toDecimalPlaces(2)
      : sumMoney(oldGroup.map((a) => a.priceUsed)).plus(correction.action === "add" ? used : used.negated());
  if (weight.lt(0) || value.lt(0)) refuse("Correction would produce invalid invoice totals.");

  return { article, line, mode, rate, used, name, nameAr, qty, weight, value };
}
function articleNames(
  line: Inputs["lines"][number],
  article: string,
  bale: Inputs["bale"],
  product: typeof factoryBaleProducts.$inferSelect | undefined
) {
  const name = line?.baleName || bale.productName || product?.name || article;
  const nameAr = line?.baleNameAr || bale.productNameAr || product?.nameAr || null;
  return { line, article, name, nameAr };
}
function confirmedRate(correction: Inputs["correction"], line: Article["line"], rate: ReturnType<typeof toMoney>) {
  if (correction.unitPrice != null) {
    const supplied = toMoney(correction.unitPrice);
    if (line && !supplied.eq(rate)) refuse("Existing per-kg invoice rates cannot be changed through a REF correction.");
    rate = supplied;
  }
  if (!rate.gt(0)) refuse("Enter the confirmed price per kg.");
  return rate;
}
