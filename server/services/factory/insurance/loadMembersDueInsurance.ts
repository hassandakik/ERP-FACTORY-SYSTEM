import { db } from "../../../db";
import { insuranceMembers, insuranceMemberMonthlyAmounts } from "@shared/schema";
import { and, eq } from "drizzle-orm";

interface LoadMembersDueInsuranceInput {
  companyId: number;
  periodStart: string;
  periodEnd: string;
}

export async function loadMembersDueInsurance({ companyId, periodStart, periodEnd }: LoadMembersDueInsuranceInput) {
  const members = await db
    .select({
      id: insuranceMembers.id,
      name: insuranceMembers.name,
      startDate: insuranceMembers.startDate,
      amount: insuranceMembers.amount,
      ledgerAccountId: insuranceMembers.ledgerAccountId,
    })
    .from(insuranceMembers)
    .where(and(eq(insuranceMembers.companyId, companyId), eq(insuranceMembers.active, true)));
  const monthlyAmounts = await db
    .select({
      memberId: insuranceMemberMonthlyAmounts.memberId,
      amount: insuranceMemberMonthlyAmounts.amount,
    })
    .from(insuranceMemberMonthlyAmounts)
    .where(
      and(
        eq(insuranceMemberMonthlyAmounts.companyId, companyId),
        eq(insuranceMemberMonthlyAmounts.monthStart, periodStart)
      )
    );
  const monthlyAmountByMember = new Map(monthlyAmounts.map((row) => [row.memberId, row.amount]));
  const eligibleMembers = members.filter((member) => member.startDate <= periodEnd);
  return { eligibleMembers, monthlyAmountByMember };
}
