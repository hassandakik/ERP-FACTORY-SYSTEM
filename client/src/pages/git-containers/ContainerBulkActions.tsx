import { Loader2, MessageCircle, Upload, Download, ChevronDown, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

interface ContainerBulkActionsProps {
  className?: string;
  allowPrivilegedActions?: boolean;
  waSending: boolean;
  onImportClick: () => void;
  onSendWhatsApp: () => void;
  onPrint: () => void;
}

export function ContainerBulkActions({
  waSending,
  allowPrivilegedActions = true,
  onImportClick,
  onSendWhatsApp,
  onPrint,
  className,
}: ContainerBulkActionsProps) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="default" data-testid="button-otw-actions">
            {t("git-containers.actions")}
            <ChevronDown className="h-3.5 w-3.5 ms-1 opacity-50" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {allowPrivilegedActions && (
            <DropdownMenuItem onClick={onImportClick} data-testid="menu-import-excel">
              <Upload className="h-4 w-4 me-2" />
              {t("git-containers.importTrackingExcel")}
            </DropdownMenuItem>
          )}
          {allowPrivilegedActions && (
            <DropdownMenuItem asChild data-testid="menu-download-template">
              <a href="/api/git/containers/import-template.xlsx" target="_blank">
                <Download className="h-4 w-4 me-2" />
                {t("git-containers.downloadExcel")}
              </a>
            </DropdownMenuItem>
          )}
          {allowPrivilegedActions && <DropdownMenuSeparator />}
          {allowPrivilegedActions && (
            <DropdownMenuItem onClick={onSendWhatsApp} disabled={waSending} data-testid="menu-send-whatsapp">
              {waSending ? (
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
              ) : (
                <MessageCircle className="h-4 w-4 me-2" />
              )}
              {t("git-containers.sendWhatsappGroup")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={onPrint} data-testid="menu-print-pdf">
            <FileSpreadsheet className="h-4 w-4 me-2" />
            {t("git-containers.exportPdfPrint")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
