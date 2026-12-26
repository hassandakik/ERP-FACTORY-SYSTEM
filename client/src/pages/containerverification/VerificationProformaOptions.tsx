// Extracted from ./ContainerVerification.tsx
import { SelectContent, SelectItem } from "@/components/ui/select";
import { Star } from "lucide-react";
import { useContainerVerificationData } from "./useContainerVerificationData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerverificationCatalog } from "@/i18n/catalog/containerverification";

export function VerificationProformaOptions({
  proformas,
}: Pick<ReturnType<typeof useContainerVerificationData>, "proformas">) {
  return (
    <SelectContent>
      {proformas.map((p) => (
        <SelectItem key={p.id} value={String(p.id)}>
          <span className="flex items-center gap-1.5">
            {p.isStarred && <Star className="h-3 w-3 fill-warning text-warning shrink-0" />}
            {p.reference}
          </span>
        </SelectItem>
      ))}
    </SelectContent>
  );
}

type SupplierNames = { legalName?: string | null; name?: string | null; code?: string | null };

/** The suppliers to choose from, with the container's own supplier when the list does not hold it. */
export function VerificationSupplierOptions({
  suppliers,
  isMissing,
  selectedId,
  selected,
}: Pick<ReturnType<typeof useContainerVerificationData>, "suppliers"> & {
  isMissing: boolean;
  selectedId: string;
  selected: SupplierNames | null | undefined;
}) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <SelectContent>
      {isMissing && (
        <SelectItem value={selectedId}>
          {selected?.legalName ||
            selected?.name ||
            selected?.code ||
            t("containerverification.supplier2", { selectedId })}
        </SelectItem>
      )}
      {suppliers.map((s) => (
        <SelectItem key={s.id} value={String(s.id)}>
          {s.legalName || s.code}
        </SelectItem>
      ))}
    </SelectContent>
  );
}
