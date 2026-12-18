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
  const enteredEur = String(req.body?.eurAmount || "");
  const usdAmount = String(req.body?.usdAmount || "");
  const fx = String(req.body?.rateUsdPerEur || "");
  const key = String(req.body?.requestKey || "");
  const date = String(req.body?.date || getClientDate(req));
  const targetKind = String(req.body?.targetKind || "");
  const narration = String(req.body?.narration || "").slice(0, 500);
  const sourceNarration = String(req.body?.paymentAccountNarration || "").slice(0, 500);
  const beneficiaryNarration = String(req.body?.beneficiaryNarration || "").slice(0, 500);
  const draftVoucherId = req.body?.draftVoucherId === undefined ? null : Number(req.body.draftVoucherId);
  const invalidSettlementInput = () => {
    const invalidDraftInput = () =>
      !cid ||
      (draftVoucherId !== null && (!Number.isSafeInteger(draftVoucherId) || draftVoucherId < 1)) ||
      (draftVoucherId !== null && (!paymentVoucher || !directEurPayment)) ||
      !Number.isSafeInteger(walletId) ||
      walletId < 1 ||
      !Number.isSafeInteger(targetId) ||
      targetId < 1 ||
      !/^[A-Za-z0-9._:-]{8,100}$/.test(key) ||
      !["EUR", "USD"].includes(targetCurrency) ||
      (!paymentVoucher && (targetCurrency !== "USD" || !/^\d+(?:\.\d{1,6})?$/.test(enteredEur)));
    return (
      invalidDraftInput() ||
      (directEurPayment &&
        (!/^\d+(?:\.\d{1,2})?$/.test(enteredEur) || toMoney(enteredEur).lte(0) || targetKind !== "factorySupplier")) ||
      (paymentVoucher && !directEurPayment && (!/^\d+(?:\.\d{1,2})?$/.test(usdAmount) || toMoney(usdAmount).lte(0))) ||
      (!directEurPayment && (!/^\d+(?:\.\d{1,10})?$/.test(fx) || toMoney(fx).lte(0))) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      date > getClientDate(req) ||
      !["factorySupplier", "ledger"].includes(targetKind)
    );
  };
  if (invalidSettlementInput()) return null;
  // Native EUR supplier payments are already EUR: never translate the
  // entered amount to USD or require a new negotiated payout rate.
  const resolveEur = () => {
    const eur = directEurPayment
      ? enteredEur
      : paymentVoucher
        ? toMoney(usdAmount).div(toMoney(fx)).toDecimalPlaces(6).toFixed(6)
        : enteredEur;
    if (toMoney(eur).lte(0)) throw new Error("EUR payment amount is too small");
    return eur;
  };

  return {
    cid,
    walletId,
    targetId,
    paymentVoucher,
    targetCurrency,
    directEurPayment,
    eur: resolveEur(),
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
