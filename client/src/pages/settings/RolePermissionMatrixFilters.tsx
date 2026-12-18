// Extracted from ./RolePermissionMatrix.tsx
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseQueryResult } from "@tanstack/react-query";

export type Catalog = { companyId: number; editableRoles: string[]; mode: string; enforced: boolean };

export function describeAction(action: string): string {
  return action.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const groups = ["erp", "factory", "retail", "properties", "system"] as const;

export function RolePermissionMatrixFilters({
  role,
  setRole,
  catalog,
  group,
  setGroup,
  search,
  setSearch,
}: {
  role: string;
  setRole: Dispatch<SetStateAction<string>>;
  catalog: UseQueryResult<Catalog, Error>;
  group: string;
  setGroup: Dispatch<SetStateAction<string>>;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
}) {
  return (
    <div className="grid min-w-0 gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        Role template
        <Select value={role} onValueChange={setRole} disabled={!catalog.data}>
          <SelectTrigger className="h-11" aria-label="Role template">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(catalog.data?.editableRoles ?? []).map((value) => (
              <SelectItem key={value} value={value}>
                {value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        Module
        <Select value={group} onValueChange={setGroup}>
          <SelectTrigger className="h-11" aria-label="Module">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All modules</SelectItem>
            {groups.map((value) => (
              <SelectItem key={value} value={value}>
                {describeAction(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        Search resources
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder="Search module, page, action"
          aria-label="Search resources"
        />
      </label>
    </div>
  );
}
