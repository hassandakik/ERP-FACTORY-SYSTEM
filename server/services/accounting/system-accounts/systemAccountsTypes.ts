// Extracted from ./systemAccounts.ts

export interface SystemAccountDefinition {
  code: string;
  name: string;
  accountType: string;
  /** Sub type a new account is created with (an existing account's is never changed). */
  subType?: string;
  /** Created for every company; the others are created when their posting path first needs them. */
  required: boolean;
  purpose: string;
}
