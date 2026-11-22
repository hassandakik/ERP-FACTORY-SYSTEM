// Extracted from ./UserAccessOverrides.tsx
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseQueryResult } from "@tanstack/react-query";

type Member = { userId: string; role: string };

export type Directory = { companyId: number; users: Member[]; mode: "shadow"; enforced: false };

export function formatAction(action: string) {
  return action.replace(/_/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export function UserAccessOverridesSection1({
  userId,
  setUserId,
  members,
  companyId,
  module,
  setModule,
  filter,
  setFilter,
}: {
  userId: string;
  setUserId: Dispatch<SetStateAction<string>>;
  members: UseQueryResult<Directory, Error>;
  companyId: number | undefined;
  module: string;
  setModule: Dispatch<SetStateAction<string>>;
  filter: string;
  setFilter: Dispatch<SetStateAction<string>>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="space-y-1 text-sm font-medium">
        Company member
        <Select
          value={userId}
          onValueChange={setUserId}
          disabled={!members.data || members.data.companyId !== companyId}
        >
          <SelectTrigger aria-label="Company member">
            <SelectValue placeholder="Choose a user" />
          </SelectTrigger>
          <SelectContent>
            {members.data?.users?.map((member) => (
              <SelectItem key={member.userId} value={member.userId}>
                {member.userId} — {member.role}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="space-y-1 text-sm font-medium">
        Module
        <Select value={module} onValueChange={setModule}>
          <SelectTrigger aria-label="Override module">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All modules</SelectItem>
            {["erp", "factory", "retail", "properties", "system"].map((item) => (
              <SelectItem key={item} value={item}>
                {formatAction(item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="space-y-1 text-sm font-medium">
        Search
        <Input
          aria-label="Search override resources"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Find a resource"
        />
      </label>
    </div>
  );
}
