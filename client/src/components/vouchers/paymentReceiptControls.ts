import type { FxWalletSummary } from "./FxWalletPayment";
import { vouchersText } from "@/i18n/catalog/vouchers";

export function invalidDraftRate(fxOptionalDraft: boolean, fxWallet: FxWalletSummary | undefined) {
  return (
    fxOptionalDraft &&
    (!fxWallet?.synchronized || Number(fxWallet.state.eur) <= 0 || Number(fxWallet.state.totalBookUsd) <= 0)
  );
}

export function missingPaymentInput(
  paymentAccountId: number,
  total: number,
  fxWalletsLoading: boolean,
  isFxPayment: boolean,
  fxUnsupportedEntries: boolean
) {
  return paymentAccountId === 0 || total === 0 || !!fxWalletsLoading || (isFxPayment && fxUnsupportedEntries);
}

export function actionAvailability(
  paymentAccountId: number,
  hasAnyEntry: boolean,
  hasExport: boolean,
  accountLabel: string
) {
  const canRunActions = paymentAccountId !== 0;
  const canPrint = canRunActions && hasAnyEntry;
  const canExport = canRunActions && hasAnyEntry && hasExport;

  // Tooltip reason for disabled print/export
  const printDisabledReason = !canRunActions
    ? vouchersText("vouchers.selectAccountFirst", { accountLabel })
    : vouchersText("vouchers.addAtLeastOne4");
  return { canPrint, canExport, printDisabledReason };
}

export function paymentLabels(isPayment: boolean, payFromActive: boolean, activeRowIndex: number | null) {
  const accountLabel = isPayment ? vouchersText("vouchers.payFrom") : vouchersText("vouchers.receiveInto");
  const accountPlaceholder = vouchersText(isPayment ? "vouchers.payFromHint" : "vouchers.receiveIntoHint");
  const accountTestId: "input-pay-from" | "input-receive-in" = isPayment ? "input-pay-from" : "input-receive-in";

  // Active target label shown in the account sidebar / drawer
  const activeTargetLabel: string | undefined = payFromActive
    ? accountLabel
    : activeRowIndex !== null
      ? vouchersText("vouchers.row", { value: String(activeRowIndex + 1) })
      : undefined;
  return { accountLabel, accountPlaceholder, accountTestId, activeTargetLabel };
}

export function requiresEuroAccount(
  isFxPayment: boolean,
  total: number,
  directEurPayment: boolean,
  fxRateValue: number
) {
  const fxEurRequired =
    isFxPayment && total > 0 ? (directEurPayment ? total : fxRateValue > 0 ? total / fxRateValue : 0) : 0;
  return fxEurRequired;
}
