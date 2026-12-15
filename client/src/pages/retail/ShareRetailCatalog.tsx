import { useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useCompany } from "@/contexts/CompanyContext";
import { requestRetailCatalogShareToken } from "@/lib/api/retailCatalogShare";

export function ShareRetailCatalog({ companyId }: { companyId: number }) {
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [message, setMessage] = useState("");
  if (!companyId || !["Owner", "Admin"].includes(selectedCompany?.role ?? "")) return null;

  async function showLink() {
    setOpen(true);
    setMessage("");
    if (link) return;
    try {
      const token = await requestRetailCatalogShareToken(companyId);
      if (!token) throw new Error();
      setLink(window.location.origin + "/catalog/index.html#" + token);
    } catch {
      setMessage("Could not create the link. Check your connection and company-wide access.");
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Link copied");
    } catch {
      setMessage("Select the link above and copy it manually.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" className="h-11 gap-2" onClick={showLink}>
        <Share2 className="h-4 w-4" /> Share catalog
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share inventory</DialogTitle>
          <DialogDescription>
            Anyone with this link can see active products, photos and availability across all locations for 90 days,
            including new items. Prices, costs and quantities stay private.
          </DialogDescription>
        </DialogHeader>
        {link ? (
          <>
            <p
              aria-label="Catalog link"
              className="w-full select-all break-all rounded border bg-background p-2 font-mono text-sm"
            >
              {link}
            </p>
            <div className="flex gap-2">
              <Button onClick={copyLink}>Copy link</Button>
              <Button asChild variant="outline">
                <a href={link} target="_blank" rel="noreferrer">
                  Preview
                </a>
              </Button>
            </div>
          </>
        ) : (
          !message && <p>Creating link…</p>
        )}
        <p role="status">{message}</p>
      </DialogContent>
    </Dialog>
  );
}
