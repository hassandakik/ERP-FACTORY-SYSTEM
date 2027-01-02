import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/page-state";
import { UserPlus } from "lucide-react";
import { UserFigures, useOnlineUserIds } from "./UserFigures";
import { UserListTable } from "./UserListTable";
import { UserManagementDrawer } from "./UserManagementDrawer";
import { AddUserDialog } from "./AddUserDialog";
import { useSettingsUsers } from "./useSettingsUsers";
import type { Company } from "@shared/schema";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

interface UsersSectionProps {
  appMode?: string;
}

export function UsersSection({ appMode }: UsersSectionProps) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);

  const { users, failed, isLoading, refetch } = useSettingsUsers(appMode);
  // Always the current row, so the drawer compares against what is saved now.
  const selectedUser = users.find((user) => user.id === selectedUserId);

  const { data: companies = [] } = useQuery<Company[]>({
    queryKey: [API.companies.list.path],
  });

  const onlineIds = useOnlineUserIds();
  const closeDrawer = () => setSelectedUserId(null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        {/* The Users & Permissions hub owns the section title; this panel keeps only its guidance. */}
        <p className="text-muted-foreground" data-testid="text-users-intro">
          {t("settings-users.selectAUserTo")}
        </p>
        <Button onClick={() => setAddDialogOpen(true)} data-testid="button-add-user">
          <UserPlus className="h-4 w-4 me-2" />
          {t("settings-users.addUser")}
        </Button>
      </div>

      {!failed && !isLoading && users.length > 0 && <UserFigures users={users} onlineIds={onlineIds} />}

      {failed ? (
        <ErrorState onAction={refetch} actionLabel={t("settings-users.tryAgain")} className="py-12" />
      ) : (
        <UserListTable
          users={users}
          isLoading={isLoading}
          selectedUserId={selectedUserId}
          onlineIds={onlineIds}
          onSelectUser={(user) => setSelectedUserId(user.id)}
        />
      )}

      {/* The drawer renders nothing until a user is selected. */}
      {selectedUser && (
        <UserManagementDrawer
          user={selectedUser}
          open
          onClose={closeDrawer}
          companies={companies}
          onUserDeleted={closeDrawer}
        />
      )}

      <AddUserDialog open={addDialogOpen} onOpenChange={setAddDialogOpen} />
    </div>
  );
}
