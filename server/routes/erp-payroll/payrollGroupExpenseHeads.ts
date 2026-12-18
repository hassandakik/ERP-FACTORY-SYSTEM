// Per employee-group expense ledger accounts used by payroll postings. The
// "__default__" group (an employee in no active group) uses the plain account.

type AccountIdentity = { code: string; name: string };

function groupExpenseAccountIdentity(
  group: string,
  account: { defaultCode: string; codePrefix: string; baseName: string }
): AccountIdentity {
  const isDefault = group === "__default__";
  const code = isDefault
    ? account.defaultCode
    : `${account.codePrefix}${group
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "_")
        .substring(0, 25)}`;
  const name = isDefault ? account.baseName : `${account.baseName} - ${group}`;
  return { code, name };
}

/** BONUS_EXPENSE, or BONUS_EXP_<GROUP> ("Bonus Expense - <group>"). */
export function bonusExpenseAccountIdentity(group: string): AccountIdentity {
  return groupExpenseAccountIdentity(group, {
    defaultCode: "BONUS_EXPENSE",
    codePrefix: "BONUS_EXP_",
    baseName: "Bonus Expense",
  });
}

/** SALARY_EXPENSE, or SAL_EXP_<GROUP> ("Salary Expense - <group>"). */
export function salaryExpenseAccountIdentity(group: string): AccountIdentity {
  return groupExpenseAccountIdentity(group, {
    defaultCode: "SALARY_EXPENSE",
    codePrefix: "SAL_EXP_",
    baseName: "Salary Expense",
  });
}
