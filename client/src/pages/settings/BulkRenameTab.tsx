import type { DataTableColumn } from "@/components/ui/data-table";
import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable } from "@/components/ui/data-table";

import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { RefreshCw, Loader2 } from "lucide-react";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { renderReplacementPreview } from "./renderReplacementPreview";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

type BulkRenameRow = { id: number; code: string; name: string };

const ITEM_CODE_TO_CURRENT_NAME_COLUMNS: DataTableColumn<BulkRenameRow>[] = [
  {
    id: "itemCode",
    get header() {
      return settingsDataToolsText("settings-data-tools.itemCode");
    },
    cellProps: (item) => ({ "data-testid": `text-item-code-${item.id}` }),
    phone: "title",
    cell: (item) => item.code,
  },
  {
    id: "currentName",
    get header() {
      return settingsDataToolsText("settings-data-tools.currentName");
    },
    cellProps: (item) => ({ "data-testid": `text-item-name-${item.id}` }),
    cell: (item) => item.name,
  },
];

function bulkRenameTabColumns({
  selectedIds,
  toggleItem,
  renderPreviewName,
}: {
  selectedIds: Set<number>;
  toggleItem: (id: number) => Promise<void>;
  renderPreviewName: (name: string) => string | React.JSX.Element;
}): DataTableColumn<BulkRenameRow>[] {
  return [
    {
      id: "select",
      header: "",
      label: settingsDataToolsText("settings-data-tools.select"),
      headerClassName: "w-10",
      phone: "field",
      cell: (item) => (
        <Checkbox
          aria-label={item.name}
          checked={selectedIds.has(item.id)}
          onCheckedChange={voidAsync(() => toggleItem(item.id))}
          data-testid={`checkbox-item-${item.id}`}
        />
      ),
    },
    ...ITEM_CODE_TO_CURRENT_NAME_COLUMNS,
    {
      id: "previewNewName",
      header: settingsDataToolsText("settings-data-tools.previewNewName"),
      cellProps: (item) => ({ "data-testid": `text-item-preview-${item.id}` }),
      cell: (item) => renderPreviewName(item.name),
    },
  ];
}

/** Asks before the new names are saved. */
function ApplyRenameDialog({
  selectedIds,
  isApplying,
  findText,
  replaceWith,
  handleApply,
}: {
  selectedIds: Set<number>;
  isApplying: boolean;
  findText: string;
  replaceWith: string;
  handleApply: () => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button disabled={selectedIds.size === 0 || isApplying} data-testid="button-apply-rename">
          {isApplying ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : null}
          {t("settings-data-tools.applyChanges")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tNode("settings-data-tools.renameItems", { size: selectedIds.size })}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("settings-data-tools.thisWillReplaceWith", {
              findText,
              replaceWith,
              size: selectedIds.size,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-rename">{t("settings-data-tools.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={voidAsync(handleApply)} data-testid="button-confirm-rename">
            {t("settings-data-tools.confirmRename")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function BulkRenameTab() {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  const { toast } = useToast();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [findText, setFindText] = useState("");
  const [replaceWith, setReplaceWith] = useState("");
  const [wholeWordOnly, setWholeWordOnly] = useState(false);
  const [caseInsensitive, setCaseInsensitive] = useState(true);
  const [matchingItems, setMatchingItems] = useState<{ id: number; code: string; name: string }[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isSearching, setIsSearching] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  const buildRegex = () => {
    if (!findText.trim()) return null;
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = wholeWordOnly ? `\\b${escaped}\\b` : escaped;
    const flags = caseInsensitive ? "gi" : "g";
    return new RegExp(pattern, flags);
  };

  const handleSearch = async () => {
    if (!findText.trim()) {
      toast({
        title: t("settings-data-tools.searchFailed"),
        description: t("settings-data-tools.pleaseEnterTextTo"),
        variant: "destructive",
      });
      return;
    }
    setIsSearching(true);
    try {
      const res = await fetch(API.stockItems.light.path, { credentials: "include" });
      if (!res.ok) throw new Error(settingsDataToolsText("settings-data-tools.failedToFetchStock"));
      const allItems = await res.json();
      const regex = buildRegex();
      if (!regex) return;
      const matches = allItems
        // search, not test: a global pattern's test() resumes from the previous match and skips items
        .filter((item: { name: string }) => item.name.search(regex) !== -1)
        .map((item: { id: number; code?: string | null; name: string }) => ({
          id: item.id,
          code: item.code || "",
          name: item.name,
        }));
      setMatchingItems(matches);
      setSelectedIds(new Set(matches.map((m: { id: number }) => m.id)));
      if (matches.length === 0) {
        toast({ title: t("settings-data-tools.noMatches"), description: t("settings-data-tools.noStockItemsMatched") });
      }
    } catch (err) {
      toast({
        title: t("settings-data-tools.searchFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsSearching(false);
    }
  };

  const renderPreviewName = (name: string) => renderReplacementPreview(name, buildRegex(), replaceWith);

  const handleApply = async () => {
    if (selectedIds.size === 0) return;
    setIsApplying(true);
    try {
      const res = await modeApiRequest("POST", "/api/stock-items/bulk-rename", {
        findText,
        replaceWith,
        itemIds: Array.from(selectedIds),
        wholeWordOnly,
        caseInsensitive,
      });
      const data = await res.json();
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      toast({
        title: t("settings-data-tools.bulkRenameComplete"),
        description: t("settings-data-tools.itemSRenamedSuccessfully", { updated: String(data.updated) }),
      });
      if (data.failures && data.failures.length > 0) {
        toast({
          title: t("settings-data-tools.someItemsFailed"),
          description: data.failures
            .map(
              (f: {
                name: string | number | bigint | boolean | null | undefined;
                reason: string | number | bigint | boolean | null | undefined;
              }) => `${f.name}: ${f.reason}`
            )
            .join(", "),
          variant: "destructive",
        });
      }
      setMatchingItems([]);
      setSelectedIds(new Set());
      setFindText("");
      setReplaceWith("");
    } catch (err) {
      toast({
        title: t("settings-data-tools.renameFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsApplying(false);
    }
  };

  const toggleItem = async (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = async () => setSelectedIds(new Set(matchingItems.map((m) => m.id)));
  const clearAll = async () => setSelectedIds(new Set());

  return (
    <Card>
      <CardHeader>
        <CardTitle data-testid="text-bulk-rename-title">{t("settings-data-tools.bulkRenameStockItems")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="bulk-find-text">{t("settings-data-tools.findText")}</Label>
            <Input
              id="bulk-find-text"
              value={findText}
              onChange={(e) => setFindText(e.target.value)}
              placeholder={t("settings-data-tools.textToFindIn")}
              data-testid="input-bulk-find-text"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bulk-replace-with">{t("settings-data-tools.replaceWith")}</Label>
            <Input
              id="bulk-replace-with"
              value={replaceWith}
              onChange={(e) => setReplaceWith(e.target.value)}
              placeholder={t("settings-data-tools.replacementText")}
              data-testid="input-bulk-replace-with"
            />
          </div>
        </div>
        <div className="flex items-center gap-6 flex-wrap">
          <div className="flex items-center gap-2">
            <Checkbox
              id="bulk-whole-word"
              checked={wholeWordOnly}
              onCheckedChange={(checked) => setWholeWordOnly(checked === true)}
              data-testid="checkbox-whole-word"
            />
            <Label htmlFor="bulk-whole-word" className="cursor-pointer">
              {t("settings-data-tools.wholeWordOnly")}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="bulk-case-insensitive"
              checked={caseInsensitive}
              onCheckedChange={(checked) => setCaseInsensitive(checked === true)}
              data-testid="checkbox-case-insensitive"
            />
            <Label htmlFor="bulk-case-insensitive" className="cursor-pointer">
              {t("settings-data-tools.caseInsensitive")}
            </Label>
          </div>
          <Button
            onClick={voidAsync(handleSearch)}
            disabled={isSearching || !findText.trim()}
            data-testid="button-bulk-search"
          >
            {isSearching ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : <RefreshCw className="h-4 w-4 me-2" />}
            {t("settings-data-tools.search")}
          </Button>
        </div>

        {matchingItems.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm text-muted-foreground" data-testid="text-match-count">
                {tNode("settings-data-tools.itemSFoundSelected", {
                  count: matchingItems.length,
                  size: selectedIds.size,
                })}
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={voidAsync(selectAll)} data-testid="button-select-all">
                  {t("settings-data-tools.selectAll")}
                </Button>
                <Button size="sm" variant="outline" onClick={voidAsync(clearAll)} data-testid="button-clear-all">
                  {t("settings-data-tools.clearAll")}
                </Button>
              </div>
            </div>
            <DataTable
              columns={bulkRenameTabColumns({ selectedIds, toggleItem, renderPreviewName })}
              rows={matchingItems}
              rowKey={(item) => item.id}
              maxHeight="24rem"
            />
            <div className="flex justify-end">
              <ApplyRenameDialog
                selectedIds={selectedIds}
                isApplying={isApplying}
                findText={findText}
                replaceWith={replaceWith}
                handleApply={handleApply}
              />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
