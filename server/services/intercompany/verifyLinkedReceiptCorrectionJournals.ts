type Charge = { kind: string; amount: string; creditAccountId: number };
type Line = {
  ledgerAccountId: number; code: string; accountType: string; debit: string; credit: string;
  companyId: number; active: boolean; ledgerOnly: boolean;
};
type CandidateJournal = {
  id: number; companyId: number; date: string; available: boolean; sourceModule: string;
  total: string; type: string; currency: string; lines: readonly Line[];
};

const periodicCode = new Map([["duties","DUTIES"],["transport","TRANSPORT"],["additional","ADDITIONAL_CHARGES"]]);
const expenseTypes = new Set(["Expense","Direct Expense","Indirect Expense"]);
const reviewedLiabilityTypes = new Set(["Liability","Current Liability","Loans"]);
const id = (val: number) => Number.isSafeInteger(val) && val > 0;

function cents(value: string) {
  const match = /^(\d{1,18})\.(\d{2})$/.exec(value);
  if (!match) throw new Error("Invalid exact linked journal money");
  return BigInt(match[1] + match[2]);
}

function requireLine(
  lines: Line[], predicate: (line: Line) => boolean, amount: bigint, side: "debit" | "credit",
) {
  const at = lines.findIndex(line => predicate(line) && cents(line[side]) === amount &&
    cents(line[side === "debit" ? "credit" : "debit"]) === 0n);
  if (at === -1) throw new Error("Linked receipt journal does not have the verified original accounts and amounts");
  lines.splice(at,1);
}

type ReceiptEvidence = {
  companyId: number; date: string; basis: "git" | "historical-periodic";
  landedCost: string; inventoryAccountId: number; gitAccountId: number;
  receiptVoucherId: number | null; localVoucherId: number | null; localChargeTotal: string;
  charges: readonly Charge[]; receipt: CandidateJournal | null;
  /** One Payment per charge (by position), or a single legacy Journal. */
  local: readonly CandidateJournal[]; localVoucherIds: readonly number[]; localSplit: boolean;
};

function validateReceiptIdentity(input: ReceiptEvidence) {
  if (!id(input.companyId) || !id(input.inventoryAccountId) || !id(input.gitAccountId) ||
    input.inventoryAccountId === input.gitAccountId ||
    (input.receiptVoucherId != null && input.localVoucherIds.includes(input.receiptVoucherId))) {
    throw new Error("Invalid or duplicated linked receipt ledger identities");
  }
}

function validateChargeEvidence(input: ReceiptEvidence, localTotal: bigint) {
  if (input.charges.reduce((sum,charge)=>sum+cents(charge.amount),0n) !== localTotal) {
    throw new Error("Local charge evidence does not reconcile with the journal");
  }
  if (input.localSplit) {
    if (input.local.length !== input.charges.length || input.localVoucherIds.length !== input.charges.length ||
      input.localVoucherIds[0] !== input.localVoucherId) {
      throw new Error("Local charge payments do not match the charge evidence");
    }
  } else if (input.local.length !== 1 || input.localVoucherIds.length !== 1) {
    throw new Error("Missing linked local charge journal");
  }
}

/** Only ledger-only journals bound to the receipt can be compensated. This
 * early cohort does not cancel cash transactions or restate asset payments. */
export function verifyLinkedReceiptCorrectionJournals(input: ReceiptEvidence) {
  const results: CandidateJournal[] = [];
  function load(j: CandidateJournal | null | undefined, expectedId: number | null, total: bigint, count: number, type = "Journal") {
    if (!j || !id(j.id) || j.id !== expectedId || j.companyId !== input.companyId || j.date !== input.date ||
      j.available !== true || j.type !== type || j.currency !== "USD" ||
      j.sourceModule !== "INTERCOMPANY_CONTAINER" || cents(j.total) !== total ||
      j.lines.length !== count ||
      j.lines.some(line => !id(line.ledgerAccountId) || line.companyId !== input.companyId ||
        line.active !== true || line.ledgerOnly !== true)) {
      throw new Error("Missing, changed or unsupported linked receipt journal");
    }
    results.push(j);
    return [...j.lines];
  }

  validateReceiptIdentity(input);
  const landed = cents(input.landedCost);
  if (landed <= 0n) throw new Error("Invalid linked receipt landed cost");
  if (input.basis === "git") {
    const lines = load(input.receipt,input.receiptVoucherId,landed,2);
    requireLine(lines, line=>line.ledgerAccountId === input.inventoryAccountId,landed,"debit");
    requireLine(lines, line=>line.ledgerAccountId === input.gitAccountId,landed,"credit");
  } else if (input.basis !== "historical-periodic" || input.receipt || input.receiptVoucherId !== null) {
    throw new Error("Periodic receipt cannot reverse a GIT journal");
  }
  const localTotal = cents(input.localChargeTotal);
  if (localTotal === 0n) {
    if (input.local.length || input.localVoucherId !== null || input.charges.length) {
      throw new Error("Unexpected linked local charge journal");
    }
    return results;
  }
  validateChargeEvidence(input, localTotal);
  const legacyLines = input.localSplit ? [] : load(input.local[0],input.localVoucherId,localTotal,input.charges.length*2);
  for (const [position, charge] of input.charges.entries()) {
    const kind = periodicCode.get(charge.kind);
    const amount = cents(charge.amount);
    if (!kind || amount === 0n || [input.inventoryAccountId,input.gitAccountId].includes(charge.creditAccountId)) {
      throw new Error("Unsupported local charge evidence");
    }
    const localLines = input.localSplit
      ? load(input.local[position],input.localVoucherIds[position],amount,2,"Payment")
      : legacyLines;
    requireLine(localLines,line=>line.ledgerAccountId === charge.creditAccountId &&
      reviewedLiabilityTypes.has(line.accountType),amount,"credit");
    requireLine(localLines,line=>input.basis === "git"
      ? line.ledgerAccountId === input.inventoryAccountId
      : line.code === kind && expenseTypes.has(line.accountType),amount,"debit");
  }
  return results;
}
