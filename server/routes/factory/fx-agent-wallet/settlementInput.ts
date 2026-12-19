import type { Request } from "express";
import { getClientDate } from "../../../lib/dateUtils";
import { toMoney } from "../../../lib/money";
export function readSettlement(req: Request) {
  const resolveCompany = () => Number(req.session.factoryCompanyId || req.session.currentCompanyId || 0);
  const cid = resolveCompany();
  const walletId = Number(req.params.id),
    targetId = Number(req.body?.targetId);
  const paymentVoucher = req.body?.paymentVoucher === true;
  const targetCurrency = String(req.body?.targetCurrency || "USD").toUpperCase();
  const directEurPayment = paymentVoucher && targetCurrency === "EUR";
  const enteredEur = settlementText(req.body?.eurAmount);
  const usdAmount = settlementText(req.body?.usdAmount);
  const fx = settlementText(req.body?.rateUsdPerEur);
  const key = settlementText(req.body?.requestKey);
  const date = String(req.body?.date || getClientDate(req));
  const targetKind = settlementText(req.body?.targetKind);
  const narration = settlementText(req.body?.narration).slice(0, 500);
  const sourceNarration = settlementText(req.body?.paymentAccountNarration).slice(0, 500);
  const beneficiaryNarration = settlementText(req.body?.beneficiaryNarration).slice(0, 500);
  const draftVoucherId = req.body?.draftVoucherId === undefined ? null : Number(req.body.draftVoucherId);
  if (
    !validSettlementIdentity({
      cid,
      draftVoucherId,
      paymentVoucher,
      directEurPayment,
      walletId,
      targetId,
      key,
      targetCurrency,
    })
  )
    return null;
  if (
    invalidSettlementAmounts({
      paymentVoucher,
      directEurPayment,
      targetCurrency,
      enteredEur,
      usdAmount,
      fx,
      targetKind,
    })
  )
    return null;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    date > getClientDate(req) ||
    !["factorySupplier", "ledger"].includes(targetKind)
  )
    return null;

  return {
    cid,
    walletId,
    targetId,
    paymentVoucher,
    targetCurrency,
    directEurPayment,
    eur: resolveSettlementEur({ directEurPayment, paymentVoucher, enteredEur, usdAmount, fx }),
    usdAmount,
    fx,
    key,
    date,
    targetKind,
    narration,
    sourceNarration,
    beneficiaryNarration,
    draftVoucherId,
  };
}

function settlementText(value: unknown) {
  return String(value || "");
}

function validId(id: number) {
  return Number.isSafeInteger(id) && id >= 1;
}

function validSettlementIdentity(input: {
  cid: number;
  draftVoucherId: number | null;
  paymentVoucher: boolean;
  directEurPayment: boolean;
  walletId: number;
  targetId: number;
  key: string;
  targetCurrency: string;
}) {
  const { cid, draftVoucherId, paymentVoucher, directEurPayment, walletId, targetId, key, targetCurrency } = input;
  return (
    !!cid &&
    !invalidDraft(draftVoucherId, paymentVoucher, directEurPayment) &&
    validId(walletId) &&
    validId(targetId) &&
    /^[A-Za-z0-9._:-]{8,100}$/.test(key) &&
    ["EUR", "USD"].includes(targetCurrency)
  );
}

function resolveSettlementEur(input: {
  directEurPayment: boolean;
  paymentVoucher: boolean;
  enteredEur: string;
  usdAmount: string;
  fx: string;
}) {
  const { directEurPayment, paymentVoucher, enteredEur, usdAmount, fx } = input;
  // Native EUR supplier payments do not use a negotiated USD rate.
  const eur =
    paymentVoucher && !directEurPayment
      ? toMoney(usdAmount).div(toMoney(fx)).toDecimalPlaces(6).toFixed(6)
      : enteredEur;
  if (toMoney(eur).lte(0)) throw new Error("EUR payment amount is too small");
  return eur;
}

function invalidDraft(draftVoucherId: number | null, paymentVoucher: boolean, directEurPayment: boolean) {
  return draftVoucherId !== null && (!validId(draftVoucherId) || !paymentVoucher || !directEurPayment);
}

function invalidSettlementAmounts(input: {
  paymentVoucher: boolean;
  directEurPayment: boolean;
  targetCurrency: string;
  enteredEur: string;
  usdAmount: string;
  fx: string;
  targetKind: string;
}) {
  const { paymentVoucher, directEurPayment, targetCurrency, enteredEur, usdAmount, fx, targetKind } = input;
  if (!paymentVoucher && (targetCurrency !== "USD" || !/^\d+(?:\.\d{1,6})?$/.test(enteredEur))) return true;
  if (directEurPayment) return invalidPayoutAmount(enteredEur) || targetKind !== "factorySupplier";
  if (paymentVoucher && invalidPayoutAmount(usdAmount)) return true;
  return !/^\d+(?:\.\d{1,10})?$/.test(fx) || toMoney(fx).lte(0);
}

function invalidPayoutAmount(amount: string) {
  return !/^\d+(?:\.\d{1,2})?$/.test(amount) || toMoney(amount).lte(0);
}
