import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { useCompanyScopedSelection } from "@/hooks/useCompanyScopedSelection";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, Pencil, Trash2, Image } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { confirmDestructive } from "@/components/ConfirmHost";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";
import { saveErrorToast } from "@/lib/saveErrorToast";

interface CustomerOption {
  id: number;
  active: boolean;
  legalName: string;
}

interface CustomerLogo {
  id: number;
  name: string;
}

export default function CustomerLogosSettings() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useCompanyScopedSelection(selectedCompany?.id);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  useEffect(() => {
    setRenamingId(null);
    setRenameValue("");
  }, [selectedCompany?.id]);

  const { data: allCustomers = [] } = useQuery<CustomerOption[]>({
    queryKey: companyQueryKey(API.factory.customers.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: () => apiRequest("GET", API.factory.customers.path).then((r) => r.json()),
  });

  const logosKey = companyQueryKey(API.factory.customers.path, selectedCompany?.id, selectedCustomerId, "logos");
  const {
    data: logosData,
    isLoading,
    isError,
    refetch,
  } = useQuery<CustomerLogo[]>({
    queryKey: logosKey,
    queryFn: () => apiRequest("GET", `/api/factory/customers/${selectedCustomerId}/logos`).then((r) => r.json()),
    enabled: Boolean(selectedCompany?.id) && !!selectedCustomerId,
  });
  const logos = logosData ?? [];

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("image", file);
      formData.append("name", file.name.replace(/\.[^.]+$/, ""));
      const resp = await fetch(`/api/factory/customers/${selectedCustomerId}/logos`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      if (!resp.ok) throw new Error((await resp.json()).message);
      return resp.json();
    },
    onSuccess: () => {
      toast({ title: t("factory-setup.logoUploaded") });
      void queryClient.invalidateQueries({ queryKey: logosKey });
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.uploadFailed") }),
  });

  const renameMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      const resp = await fetch(`/api/factory/customer-logos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name }),
      });
      if (!resp.ok) throw new Error((await resp.json()).message);
      return resp.json();
    },
    onSuccess: () => {
      toast({ title: t("factory-setup.logoRenamed") });
      setRenamingId(null);
      void queryClient.invalidateQueries({ queryKey: logosKey });
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.renameFailed") }),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteRequest,
    onSuccess: () => {
      toast({ title: t("factory-setup.logoRemoved") });
      void queryClient.invalidateQueries({ queryKey: logosKey });
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.deleteFailed") }),
  });

  const activeCustomers = allCustomers.filter((c) => c.active);

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Image className="h-6 w-6 text-muted-foreground" />
        <PageHeader title={t("factory-setup.customerLogos")} />
      </div>
      <p className="text-sm text-muted-foreground">{t("factory-setup.uploadLogosPerCustomer")}</p>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("factory-setup.selectCustomer")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Select
            value={selectedCustomerId}
            onValueChange={(v) => {
              setSelectedCustomerId(v);
              setRenamingId(null);
            }}
          >
            <SelectTrigger data-testid="select-logo-customer">
              <SelectValue placeholder={t("factory-setup.chooseACustomerTo")} />
            </SelectTrigger>
            <SelectContent>
              {activeCustomers.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.legalName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {selectedCustomerId && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <CardTitle className="text-base">
                {t("factory-setup.logosFor")}{" "}
                {activeCustomers.find((c) => String(c.id) === selectedCustomerId)?.legalName}
              </CardTitle>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadMutation.isPending}
                data-testid="button-upload-logo"
              >
                <Upload className="h-3.5 w-3.5 me-1.5" />
                {uploadMutation.isPending ? t("factory-setup.uploading") : t("factory-setup.uploadLogo")}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadMutation.mutate(file);
                  e.target.value = "";
                }}
              />
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <LoadingState title={t("factory-setup.loadingLogos")} />
            ) : isError && !logosData ? (
              <ErrorState onAction={() => void refetch()} actionLabel={t("factory-setup.tryAgain")} />
            ) : logos.length === 0 ? (
              <EmptyState
                icon={Image}
                title={t("factory-setup.noLogosUploadedYet")}
                description={t("factory-setup.clickUploadLogoTo")}
              />
            ) : (
              <div className="space-y-2">
                {logos.map((logo) => (
                  <div
                    key={logo.id}
                    className="flex items-center gap-3 p-3 rounded-md border"
                    data-testid={`row-logo-${logo.id}`}
                  >
                    <img
                      src={`/api/factory/customer-logos/${logo.id}/image`}
                      alt={logo.name}
                      className="h-12 w-20 object-contain rounded-sm shrink-0"
                    />
                    {renamingId === logo.id ? (
                      <div className="flex items-center gap-2 flex-1 flex-wrap">
                        <Input
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="h-8 text-sm flex-1 min-w-0"
                          autoFocus
                          data-testid={`input-rename-logo-${logo.id}`}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && renameValue.trim())
                              renameMutation.mutate({ id: logo.id, name: renameValue.trim() });
                            if (e.key === "Escape") setRenamingId(null);
                          }}
                        />
                        <Button
                          size="sm"
                          onClick={() => renameMutation.mutate({ id: logo.id, name: renameValue.trim() })}
                          disabled={!renameValue.trim() || renameMutation.isPending}
                          data-testid={`button-save-rename-${logo.id}`}
                        >
                          {t("factory-setup.save")}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setRenamingId(null)}>
                          {t("factory-setup.cancel")}
                        </Button>
                      </div>
                    ) : (
                      <>
                        <span className="flex-1 text-sm font-medium truncate" data-testid={`text-logo-name-${logo.id}`}>
                          {logo.name}
                        </span>
                        <Button
                          aria-label={t("factory-setup.edit")}
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setRenamingId(logo.id);
                            setRenameValue(logo.name);
                          }}
                          data-testid={`button-rename-logo-${logo.id}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          aria-label={t("factory-setup.delete")}
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={voidAsync(async () => {
                            if (await confirmDestructive(t("factory-setup.delete"))) deleteMutation.mutate(logo.id);
                          })}
                          disabled={deleteMutation.isPending}
                          data-testid={`button-delete-logo-${logo.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

async function deleteRequest(id: number) {
  const resp = await fetch(`/api/factory/customer-logos/${id}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!resp.ok) throw new Error((await resp.json()).message);
  return resp.json();
}
