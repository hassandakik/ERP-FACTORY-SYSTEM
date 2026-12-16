import { useMutation } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { z } from "zod";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import { usePasswordConfirmedAction } from "@/hooks/use-password-confirmed-action";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { optionalText, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Switch } from "@/components/ui/switch";
import { PASSWORD_TOO_SHORT_MESSAGE, isPasswordTooShort } from "@shared/passwordPolicy";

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
  { name: "hasErpAccess", title: "ERP", hint: "Accounting & sales", testId: "switch-add-erp-access" },
  { name: "hasFactoryAccess", title: "Factory", hint: "Production & bales", testId: "switch-add-factory-access" },
] as const;

export function AddUserDialog({ open, onOpenChange }: AddUserDialogProps) {
  const { toast } = useToast();
  const { requestPasswordConfirmation, PasswordConfirmationDialog } = usePasswordConfirmedAction();
  const form = useFormDialogForm(userSchema, EMPTY);

  const createMutation = useMutation({
    mutationFn: async (data: UserValues) => {
      const res = await factoryApiRequest("POST", "/api/factory/users", data);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to create user");
      }
      return res.json();
    },
    onSuccess: (_result, data) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/users"] });
      toast({ title: "User created", description: `${data.username} has been added` });
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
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
            Add New User
          </span>
        }
        description="Create a login account. You can configure permissions after creation."
        resetValues={EMPTY}
        onSubmit={(values) => requestPasswordConfirmation(() => createMutation.mutate(values), "Create User")}
        pending={createMutation.isPending}
        pendingLabel="Creating…"
        submitLabel="Create User"
        otherErrors="caller"
        contentClassName="max-w-md"
        submitTestId="button-create-user-submit"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <FormTextField
            control={form.control}
            name="username"
            label="Username"
            required
            testId="input-add-username"
            inputProps={{ placeholder: "e.g. john.doe" }}
          />
          <FormTextField
            control={form.control}
            name="password"
            label="Password"
            required
            testId="input-add-password"
            inputProps={{ type: "password", placeholder: "Min 4 characters", autoComplete: "new-password" }}
          />
        </div>
        <FormTextField
          control={form.control}
          name="displayName"
          label="Display Name"
          testId="input-add-display-name"
          inputProps={{ placeholder: "Name shown in the system (e.g. Warehouse Manager)" }}
        />
        <div className="space-y-2 pt-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">App Access</p>
          <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
            {ACCESS.map((access) => (
              <div key={access.name} className="flex items-center justify-between rounded-md border p-3">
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
            ))}
          </div>
        </div>
      </FormDialog>
      {PasswordConfirmationDialog}
    </>
  );
}
