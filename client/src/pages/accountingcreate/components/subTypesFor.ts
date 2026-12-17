// Extracted from ./LedgerAccountForm.tsx
// Get available subtypes based on account type
export function subTypesFor(accountType: string | undefined) {
  switch (accountType) {
    case "Income":
      return ["Direct Income", "Indirect Income"];
    case "Expense":
      return ["Direct Expense", "Indirect Expense"];
    case "Liability":
      return ["Current Liability", "Long-term Liability", "Loans Payable", "Output Tax", "Tax Payable"];
    case "Asset":
      return ["Current Asset", "Fixed Asset", "Input Tax", "Tax Receivable"];
    default:
      return [];
  }
}
