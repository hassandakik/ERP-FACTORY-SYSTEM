import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { ExistingRecordChangeAccess } from "../../../hooks/useExistingRecordChangeAccess";
import { useQuery } from "@tanstack/react-query";
import type { Product } from "./ContainerExtraItemsArticleSearch";
import { API } from "@/lib/api/endpoints";

export function evaluateExtraItemPrice(
  selectedProduct: Product | undefined,
  price: string | undefined,
  priceInput: string
) {
  const selling = Number(selectedProduct?.sellingPrice ?? 0);
  const suggestedPrice = Number(price ?? 0) > 0 ? Number(price) : selling > 0 ? selling : 0;
  const manualPriceValid =
    !priceInput.trim() || (/^\d+(?:\.\d{1,4})?$/.test(priceInput.trim()) && Number(priceInput) <= 99999999);
  return { selling, suggestedPrice, manualPriceValid };
}

export function useExtraItemAccess(
  recordChanges: ExistingRecordChangeAccess,
  status: string | null | undefined,
  open: boolean,
  orderId: string | number | null | undefined,
  customerId: number | null | undefined
) {
  const { data: user } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path], retry: false });
  const authorized = recordChanges.allowed && hasRolePermission(user?.role, "company.privileged");
  const editable = ["DRAFT", "LOADING", "PENDING_VERIFICATION", "VERIFIED"].includes(status || "");
  const enabled = open && authorized && !!orderId && !!customerId;
  return { authorized, editable, enabled };
}
