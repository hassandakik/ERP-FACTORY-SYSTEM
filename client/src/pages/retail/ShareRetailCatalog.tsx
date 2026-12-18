import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { apiGetEndpoint } from "@/lib/api/request";
import { voidAsync } from "@/lib/voidAsync";

const shareLinkSchema = z.object({ link: z.string() });

const SHARE_DESCRIPTION =
  "Anyone with this link can see active products, photos and availability across all locations for 90 days, " +
  "including new items. Prices, costs and quantities stay private.";

function tokenOf(response: unknown): unknown {
  return response && typeof response === "object" && "token" in response ? response.token : undefined;
}

/** Issues the signed read-only catalog link of the company named in X-Share-Catalog. */
async function requestCatalogLink(companyId: number) {
  const token = tokenOf(
    await apiGetEndpoint(API.retailCatalog.shareLink, {
      cache: "no-store",
      headers: { "X-Share-Catalog": String(companyId) },
    })
  );
  if (typeof token !== "string" || !token.startsWith(companyId + ".")) throw new Error();
  return window.location.origin + "/catalog/index.html#" + token;
}

export function ShareRetailCatalog({ companyId }: { companyId: number }) {
  const { t } = useModuleTranslation(retailCatalog);
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [message, setMessage] = useState("");
  const form = useFormDialogForm(shareLinkSchema, { link: "" });
  // The link arrives after the dialog opens; show it in the read-only field once it does.
  useEffect(() => {
    if (link) form.reset({ link });
  }, [form, link]);
  if (!companyId || !["Owner", "Admin"].includes(selectedCompany?.role ?? "")) return null;

  async function showLink() {
    setOpen(true);
    setMessage("");
    if (link) return;
    try {
      setLink(await requestCatalogLink(companyId));
    } catch {
      setMessage("Could not create the link. Check your connection and company-wide access.");
    }
  }

  async function copyLink(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("Link copied");
    } catch {
      setMessage("Select the link above and copy it manually.");
    }
  }

  return (
    <>
      <Button variant="outline" className="h-11 gap-2" onClick={voidAsync(showLink)}>
        <Share2 className="h-4 w-4" /> {t("retail.share.shareCatalog")}
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        form={form}
        title={t("retail.share.shareInventory")}
        description={SHARE_DESCRIPTION}
        resetValues={() => ({ link })}
        onSubmit={(values) => copyLink(values.link)}
        submitLabel="Copy link"
        hideSubmit={!link}
        hideCancel
        confirmDiscard={false}
        extraActions={
          link ? (
            <Button asChild variant="outline">
              <a href={link} target="_blank" rel="noreferrer">
                {t("retail.share.preview")}
              </a>
            </Button>
          ) : null
        }
      >
        {link ? (
          <FormTextField
            control={form.control}
            name="link"
            label={<span className="sr-only">{t("retail.share.catalogLink")}</span>}
            inputProps={{ readOnly: true, onFocus: (event) => event.target.select() }}
          />
        ) : (
          !message && <p>{t("retail.share.creatingLink")}</p>
        )}
        <p role="status">{message}</p>
      </FormDialog>
    </>
  );
}
