// Extracted from ./useFactoryContactsState.tsx
import type { TableColumnOption } from "@/components/TableViewOptions";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";

interface PhoneEntry {
  label: string;
  number: string;
}

export interface Contact {
  id: number;
  companyId: number;
  name: string;
  role: string | null;
  numbers: PhoneEntry[];
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export const EMPTY_FORM = {
  name: "",
  role: "",
  numbers: [
    {
      get label() {
        return factoryStaffText("factory-staff.mobile");
      },
      number: "",
    },
  ] as PhoneEntry[],
  notes: "",
};

export const CONTACT_COLUMNS: TableColumnOption[] = [
  {
    key: "name",
    get label() {
      return factoryStaffText("factory-staff.name");
    },
    required: true,
  },
  {
    key: "role",
    get label() {
      return factoryStaffText("factory-staff.role");
    },
  },
  {
    key: "phones",
    get label() {
      return factoryStaffText("factory-staff.phoneNumbers");
    },
    required: true,
  },
  {
    key: "notes",
    get label() {
      return factoryStaffText("factory-staff.notes");
    },
  },
  {
    key: "actions",
    get label() {
      return factoryStaffText("factory-staff.actions");
    },
    required: true,
  },
];

export type ContactFilter = "all" | "has-phone" | "has-notes" | "missing-phone" | "missing-notes";
