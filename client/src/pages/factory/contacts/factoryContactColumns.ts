import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { Contact } from "./useFactoryContactsStateModel";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * /api/factory/contacts is read page by page until the server reports no more
 * rows (completeStructuredList.ts), so rules apply only to the complete list of
 * the Factory company. Name, Role and Notes rules run after the search and
 * phone/notes filter and before the client pages. Phone Numbers is a list of
 * numbers per contact and is not a facet.
 */
export const factoryContactColumns = defineLoadedTableColumns(
  ["name", "role", "notes"] as const,
  labelSet({ name: "factory-staff.name", role: "factory-staff.role", notes: "factory-staff.notes" }, factoryStaffText),
  { name: "text", role: "text", notes: "text" },
  {
    name: (row: Contact) => text(row.name),
    role: (row: Contact) => text(row.role),
    notes: (row: Contact) => text(row.notes),
  }
);
