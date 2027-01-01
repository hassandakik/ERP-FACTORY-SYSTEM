import type { UseFormReturn } from "react-hook-form";
import { useSaveAction } from "@/hooks/use-save-action";
import { refreshSettingsUsers } from "./useSettingsUsers";
import { UserPlus } from "lucide-react";
import { z } from "zod";
import { factoryApiRequest } from "@/lib/factoryApi";
import { usePasswordConfirmedAction } from "@/hooks/use-password-confirmed-action";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { optionalText, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Switch } from "@/components/ui/switch";
import { PASSWORD_TOO_SHORT_MESSAGE, isPasswordTooShort } from "@shared/passwordPolicy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, settingsUsersText } from "@/i18n/catalog/settings-users";

interface AddUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const userSchema = z.object({
  username: requiredText(),
  password: z.string().refine((value) => !isPasswordTooShort(value), PASSWORD_TOO_SHORT_MESSAGE),
  displayName: optionalText(),
  hasErpAccess: z.boolean(),
  hasFactoryAccess: z.boolean(),
});
type UserValues = z.infer<typeof userSchema>;
const EMPTY: UserValues = { username: "", password: "", displayName: "", hasErpAccess: true, hasFactoryAccess: true };

const ACCESS = [
  {
    name: "hasErpAccess",
    title: "ERP",
    get hint() {
      return settingsUsersText("settings-users.accountingSales");
    },
    testId: "switch-add-erp-access",
  },
  {
    name: "hasFactoryAccess",
    get title() {
      return settingsUsersText("settings-users.factory");
    },
    get hint() {
      return settingsUsersText("settings-users.productionBales");
    },
    testId: "switch-add-factory-access",
  },
] as const;

/** User name and password of the new user. */
function NewUserLoginFields({ form }: { form: UseFormReturn<UserValues> }) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <FormTextField
        control={form.control}
        name="username"
        label={t("settings-users.username")}
        required
        testId="input-add-username"
        inputProps={{ placeholder: t("settings-users.eGJohnDoe") }}
      />
      <FormTextField
        control={form.control}
        name="password"
        label={t("settings-users.password")}
        required
        testId="input-add-password"
        inputProps={{
          type: "password",
          placeholder: t("settings-users.min4Characters"),
          autoComplete: "new-password",
        }}
      />
    </div>
  );
}

/** Lets the new user into one of the two apps. */
function AccessSwitch({ access, form }: { access: (typeof ACCESS)[number]; form: UseFormReturn<UserValues> }) {
  return (
    <div className="flex items-center justify-between rounded-md border p-3">
      <div>
        <p className="text-sm font-medium" id={`add-user-${access.name}`}>
          {access.title}
        </p>
        <p className="text-xs text-muted-foreground">{access.hint}</p>
      </div>
      <Switch
        checked={form.watch(access.name)}
        onCheckedChange={(value) => form.setValue(access.name, value, { shouldDirty: true })}
        aria-labelledby={`add-user-${access.name}`}
        data-testid={access.testId}
      />
    </div>
  );
}

export function AddUserDialog({ open, onOpenChange }: AddUserDialogProps) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const { requestPasswordConfirmation, PasswordConfirmationDialog } = usePasswordConfirmedAction();
  const form = useFormDialogForm(userSchema, EMPTY);

  const createMutation = useSaveAction({
    mutationFn: async (data: UserValues) => {
      const res = await factoryApiRequest("POST", "/api/factory/users", data);
      return res.json();
    },
    success: (_result, data) => ({
      title: t("settings-users.userCreated"),
      description: t("settings-users.hasBeenAdded", { username: String(data.username) }),
    }),
    onSaved: () => {
      refreshSettingsUsers();
      onOpenChange(false);
    },
    errorTitle: t("settings-users.saveFailed"),
  });

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        form={form}
        title={
          <span className="flex items-center gap-2">
            <UserPlus className="h-5 w-5" />
            {t("settings-users.addNewUser")}
          </span>
        }
        description={t("settings-users.createALoginAccount")}
        resetValues={EMPTY}
        onSubmit={(values) => requestPasswordConfirmation(() => createMutation.mutate(values), "Create User")}
        pending={createMutation.isPending}
        submit={{
          pendingLabel: t("settings-users.creating"),
          label: t("settings-users.createUser"),
          testId: "button-create-user-submit",
        }}
        otherErrors="caller"
        contentClassName="max-w-md"
      >
        <NewUserLoginFields form={form} />
        <FormTextField
          control={form.control}
          name="displayName"
          label={t("settings-users.displayName")}
          testId="input-add-display-name"
          inputProps={{ placeholder: t("settings-users.nameShownInThe") }}
        />
        <div className="space-y-2 pt-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("settings-users.appAccess")}
          </p>
          <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
            {ACCESS.map((access) => (
              <AccessSwitch key={access.name} access={access} form={form} />
            ))}
          </div>
        </div>
      </FormDialog>
      {PasswordConfirmationDialog}
    </>
  );
}
