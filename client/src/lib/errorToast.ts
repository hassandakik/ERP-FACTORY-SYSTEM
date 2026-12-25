/** The red toast for a refused or failed action: `toast(errorToast(t("..."), error.message))`. */
export function errorToast(title: string, description?: string) {
  return { title, description, variant: "destructive" as const };
}
