import type { UniversalExcelColumn } from "@shared/universal-excel/engine";

const historicalMoney = { currencyCode: "USD", minimumFractionDigits: 2, maximumFractionDigits: 6 };
const nativeMoney = { minimumFractionDigits: 2, maximumFractionDigits: 6 };

/** Native and historical-base amounts must never be converted using today's rate. */
export const historicalLedgerExportColumns = {
  columnTypes: {
    "Native Debit": "money",
    "Native Credit": "money",
    "Historical Base Debit": "money",
    "Historical Base Credit": "money",
    "Balance (Historical Base)": "money",
    "Historical Exchange Rate": "decimal",
  } satisfies Readonly<Record<string, UniversalExcelColumn["type"]>>,
  columnFormats: {
    "Native Debit": { currencyKey: "Currency", numberFormatOptions: nativeMoney },
    "Native Credit": { currencyKey: "Currency", numberFormatOptions: nativeMoney },
    "Historical Base Debit": { numberFormatOptions: historicalMoney },
    "Historical Base Credit": { numberFormatOptions: historicalMoney },
    "Balance (Historical Base)": { numberFormatOptions: historicalMoney },
    "Historical Exchange Rate": {
      numberFormat: "exchange-rate",
      numberFormatOptions: { minimumFractionDigits: 6, maximumFractionDigits: 10 },
    },
  } satisfies Readonly<
    Record<string, Pick<UniversalExcelColumn, "numberFormat" | "numberFormatOptions" | "currencyKey">>
  >,
};
