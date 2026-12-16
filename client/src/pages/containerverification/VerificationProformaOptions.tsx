// Extracted from ./ContainerVerification.tsx
import { SelectContent, SelectItem } from "@/components/ui/select";
import { Star } from "lucide-react";
import { useContainerVerificationData } from "./useContainerVerificationData";

export function VerificationProformaOptions({
  proformas,
}: Pick<ReturnType<typeof useContainerVerificationData>, "proformas">) {
  return (
    <SelectContent>
      {proformas.map((p) => (
        <SelectItem key={p.id} value={String(p.id)}>
          <span className="flex items-center gap-1.5">
            {p.isStarred && <Star className="h-3 w-3 fill-amber-400 text-amber-400 shrink-0" />}
            {p.reference}
          </span>
        </SelectItem>
      ))}
    </SelectContent>
  );
}
