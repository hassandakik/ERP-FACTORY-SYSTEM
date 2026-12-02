// Location and payment-method selects shared by the desktop checkout strip and the mobile sale settings.
import { MapPin } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Location } from "./posTypes";

interface PosLocationSelectProps {
  locations: Location[];
  value: Location | null | undefined;
  onChange: (location: Location) => void;
  label: string;
  testId: string;
  className: string;
  iconClassName: string;
  disabled?: boolean;
}

export function PosLocationSelect({ locations, value, onChange, label, testId, ...look }: PosLocationSelectProps) {
  return (
    <Select
      value={value?.id?.toString()}
      disabled={look.disabled}
      onValueChange={(id) => {
        const location = locations.find((candidate) => candidate.id.toString() === id);
        if (location) onChange(location);
      }}
    >
      <SelectTrigger className={look.className} data-testid={testId} aria-label={label}>
        <MapPin className={look.iconClassName} />
        <SelectValue placeholder="Location" />
      </SelectTrigger>
      <SelectContent>
        {locations.map((location) => (
          <SelectItem key={location.id} value={location.id.toString()}>
            {location.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface PosPaymentMethodSelectProps {
  value: string;
  onChange: (type: "bank" | "cash") => void;
  /** POS cashiers keep the method their shop is set up with. */
  locked: boolean;
  label: string;
  testId: string;
  className: string;
}

export function PosPaymentMethodSelect({
  value,
  onChange,
  locked,
  label,
  testId,
  className,
}: PosPaymentMethodSelectProps) {
  return (
    <Select
      value={value}
      onValueChange={locked ? undefined : (type) => (type === "bank" || type === "cash") && onChange(type)}
      disabled={locked}
    >
      <SelectTrigger className={className} data-testid={testId} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="cash">Cash</SelectItem>
        <SelectItem value="bank">Bank</SelectItem>
      </SelectContent>
    </Select>
  );
}
