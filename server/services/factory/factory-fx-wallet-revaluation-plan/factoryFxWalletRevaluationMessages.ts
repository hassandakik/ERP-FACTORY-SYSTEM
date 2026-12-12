/** Messages for the automatic Factory EUR wallet revaluation workflow. */
export const FACTORY_FX_RATE_REQUIRED = "A positive saved EUR rate is required";
export const FACTORY_FX_FUTURE_REVALUATION = "A future FX revaluation cannot be replaced";
export const FACTORY_FX_DUPLICATE_REVALUATION = "Multiple active FX revaluations for the same wallet and date";
export const FACTORY_FX_LEDGER_MISMATCH =
  "FX wallet and original USD ledger do not reconcile; no automatic voucher was posted";
export const FACTORY_FX_INVALID_AMOUNT = "Invalid FX revaluation amount or rate";
export const FACTORY_FX_COUNTER_IS_WALLET = "FX counter account cannot be the wallet";
export const FACTORY_FX_CUTOFF_MISMATCH = "FX revaluation cutoff mismatch";
export const FACTORY_FX_WALLET_MISSING = "FX wallet disappeared during revaluation";
export const FACTORY_FX_CONFIRMED_RATE_REQUIRED = "Save a confirmed EUR rate before changing a revalued wallet";
export const FACTORY_FX_LEDGER_UNAVAILABLE = "FX agent ledger not available";
export const FACTORY_FX_REPLACEMENT_CHANGED = "FX revaluation replacement changed";
export const FACTORY_FX_GAIN_LOSS_ACCOUNT_UNAVAILABLE =
  "FX Revaluation Gain/Loss account is unavailable or incorrectly classified";
export const FACTORY_FX_UNEXPECTED_REPLAY = "Unexpected replay of an FX replacement journal";

export function factoryWalletRevaluationNarration(walletName: string, rateUsdPerEur: string | number): string {
  return `Automatic EUR wallet revaluation: ${walletName} at ${rateUsdPerEur} USD/EUR`;
}
