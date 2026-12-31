import type { SplitVoucherPlan } from "@shared/schema";
import {
  buildSplitVoucherSchedule,
  splitVoucherInputSchema,
  type SplitVoucherInput,
  type SplitVoucherPeriod,
} from "@shared/splitVoucherSchedule";
import type { SplitEditorSource } from "./splitVoucherEditorSource";
type AccountOption = { id: number; name: string; code: string; accountType?: string };
export type Workspace = {
  plans: SplitVoucherPlan[];
  ledgers: AccountOption[];
  banks: AccountOption[];
  today: string;
  defaultPrepaidAccountId: number | null;
};
export type SplitEditorOptions = {
  companyId: number;
  voucherType: "Payment" | "Journal";
  editId: number | null;
  available: boolean;
  supported: boolean;
  source: SplitEditorSource;
  onSaved: () => void;
};

function schedulePreview(
  input: Pick<SplitVoucherInput, "startDate" | "endDate" | "total" | "coverageMonths">
): SplitVoucherPeriod[] {
  try {
    return buildSplitVoucherSchedule(input);
  } catch {
    return [];
  }
}

function validAccounts(data: Workspace, source: SplitEditorSource) {
  const expense = data.ledgers.find((a) => a.id === source.expenseAccountId);
  const cash = data.ledgers.find((a) => a.id === source.cashAccountId);
  const eligibleCash =
    source.cashAccountType === "bank"
      ? data.banks.some((a) => a.id === source.cashAccountId)
      : source.cashAccountType === "ledger" && ["Cash", "Bank"].includes(cash?.accountType ?? "");
  return eligibleCash && ["Expense", "Indirect Expense", "Direct Expense"].includes(expense?.accountType ?? "");
}

type State = {
  prepaid: string;
  requestId: string;
  mode: SplitVoucherInput["mode"];
  startDate: string;
  endDate: string;
  coverageMonths?: number;
};

export function buildSplitEditorInput(
  options: SplitEditorOptions,
  state: State,
  data: Workspace | undefined,
  source: SplitEditorSource
) {
  const prepaid = state.prepaid || String(data?.defaultPrepaidAccountId ?? "auto");
  const input = parsePlan(options, state, source, prepaid);
  const periods = schedulePreview({
    startDate: state.startDate,
    endDate: state.endDate,
    coverageMonths: state.coverageMonths,
    total: source.total,
  });
  const eligible = isEligiblePreview(data, source, state, periods);
  return { periods, prepaid, readyInput: eligible && input.success ? input.data : null };
}

function parsePlan(options: SplitEditorOptions, state: State, source: SplitEditorSource, prepaid: string) {
  const { companyId, voucherType } = options;
  return splitVoucherInputSchema.safeParse({
    companyId,
    voucherType,
    requestId: state.requestId,
    mode: state.mode,
    coverageMonths: state.coverageMonths,
    paymentDate: state.mode === "prepaid" ? source.date : null,
    startDate: state.startDate,
    endDate: state.endDate,
    total: source.total,
    cashAccountType: source.cashAccountType,
    cashAccountId: source.cashAccountId,
    expenseAccountId: source.expenseAccountId,
    description: source.description,
    prepaidAccountId: state.mode === "prepaid" && prepaid !== "auto" ? Number(prepaid) : null,
    ...(voucherType === "Payment" && state.mode === "scheduled" ? { scheduledPaymentVoucher: true } : {}),
  });
}
function isEligiblePreview(
  data: Workspace | undefined,
  source: SplitEditorSource,
  state: State,
  periods: SplitVoucherPeriod[]
) {
  if (!data || !source.supported || !periods.length || !validAccounts(data, source)) return false;
  return state.mode === "scheduled" || (source.date <= data.today && source.date <= periods[0].date);
}
