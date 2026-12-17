import { useParams } from "wouter";

export function resolveDispatchRole(
  user: { currentCompanyId?: number | null; currentRole?: string | null; role?: string | null } | undefined
) {
  const role = (user?.currentRole ?? user?.role ?? "").toLowerCase();
  const canViewFinancialDashboard = ["admin", "owner", "developer"].includes(role);
  const canDeleteDispatch = ["admin", "owner", "developer"].includes(role);
  const canEdit = !["View Only", "Create Only"].includes(user?.currentRole ?? user?.role ?? "");
  return { canViewFinancialDashboard, canDeleteDispatch, canEdit };
}

export function useDispatchRoute() {
  const { orderId: orderIdText, dispatchId: dispatchIdText } = useParams<{ orderId: string; dispatchId?: string }>();
  const orderId = Number(orderIdText);
  const dispatchId = dispatchIdText ? Number(dispatchIdText) : null;
  const validOrder = Number.isSafeInteger(orderId) && orderId > 0;
  const validDispatch = dispatchId === null || (Number.isSafeInteger(dispatchId) && dispatchId > 0);
  return { orderId, dispatchId, validOrder, validDispatch };
}
