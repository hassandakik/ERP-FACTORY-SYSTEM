import { Link2, Link2Off } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

/**
 * Per-cell link menu. Read-only viewers only get "Jump to source page"; the
 * link/unlink/copy actions only change the local sheet (saved by the page).
 */
export function StatusCellLinkMenu({
  rowIdx,
  colIdx,
  isLinked,
  isBroken,
  linkInfo,
  canEdit,
  sourceSheetIdx,
  onJumpToSource,
  onOpenLinkDialog,
  onUnlink,
  onCopyAsManual,
}: {
  rowIdx: number;
  colIdx: number;
  isLinked: boolean;
  /** True when the link is broken or circular. */
  isBroken: boolean;
  linkInfo: string | null;
  canEdit: boolean;
  sourceSheetIdx: number;
  onJumpToSource: (sheetIdx: number) => void;
  onOpenLinkDialog: () => void;
  onUnlink: () => void;
  onCopyAsManual: () => void;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div
      className={`absolute top-0.5 end-0.5 z-10 transition-opacity ${isLinked ? "opacity-100" : "opacity-0 group-hover/cell:opacity-100"}`}
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="p-0.5 rounded-sm hover:bg-muted/60"
            onClick={(e) => e.stopPropagation()}
            data-testid={`sb-button-cell-menu-${rowIdx}-${colIdx}`}
            title={
              isLinked
                ? t("factory-setup.linkedFrom", { linkInfo: String(linkInfo ?? "…") })
                : t("factory-setup.linkThisCell")
            }
          >
            {isBroken ? (
              <Link2Off className="h-2.5 w-2.5 text-destructive-soft-foreground" />
            ) : isLinked ? (
              <Link2 className="h-2.5 w-2.5 text-brand-soft-foreground" />
            ) : (
              <Link2 className="h-2.5 w-2.5 text-muted-foreground" />
            )}
          </button>
        </DropdownMenuTrigger>
        <JumpToSourcePageSection
          isLinked={isLinked}
          linkInfo={linkInfo}
          canEdit={canEdit}
          sourceSheetIdx={sourceSheetIdx}
          onJumpToSource={onJumpToSource}
          onOpenLinkDialog={onOpenLinkDialog}
          onUnlink={onUnlink}
          onCopyAsManual={onCopyAsManual}
        />
      </DropdownMenu>
    </div>
  );
}

function JumpToSourcePageSection({
  isLinked,
  linkInfo,
  canEdit,
  sourceSheetIdx,
  onJumpToSource,
  onOpenLinkDialog,
  onUnlink,
  onCopyAsManual,
}: {
  isLinked: boolean;
  linkInfo: string | null;
  canEdit: boolean;
  sourceSheetIdx: number;
  onJumpToSource: (sheetIdx: number) => void;
  onOpenLinkDialog: () => void;
  onUnlink: () => void;
  onCopyAsManual: () => void;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <DropdownMenuContent align="end" className="text-xs min-w-[160px]">
      {isLinked && linkInfo && (
        <>
          <div className="px-2 py-1.5 text-xs text-muted-foreground max-w-[200px] leading-tight">{linkInfo}</div>
          <DropdownMenuSeparator />
        </>
      )}
      {!canEdit ? (
        sourceSheetIdx !== -1 && (
          <DropdownMenuItem onClick={() => onJumpToSource(sourceSheetIdx)} className="text-xs gap-2">
            {t("factory-setup.jumpToSourcePage")}
          </DropdownMenuItem>
        )
      ) : !isLinked ? (
        <DropdownMenuItem onClick={onOpenLinkDialog} className="text-xs gap-2">
          <Link2 className="h-3 w-3" />
          {t("factory-setup.linkCell2")}
        </DropdownMenuItem>
      ) : (
        <>
          <DropdownMenuItem onClick={onOpenLinkDialog} className="text-xs gap-2">
            <Link2 className="h-3 w-3" />
            {t("factory-setup.changeLink")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onUnlink} className="text-xs gap-2">
            <Link2Off className="h-3 w-3" />
            {t("factory-setup.removeLink")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onCopyAsManual} className="text-xs gap-2">
            {t("factory-setup.copyValueAsManual")}
          </DropdownMenuItem>
          {sourceSheetIdx !== -1 && (
            <DropdownMenuItem onClick={() => onJumpToSource(sourceSheetIdx)} className="text-xs gap-2">
              {t("factory-setup.jumpToSourcePage")}
            </DropdownMenuItem>
          )}
        </>
      )}
    </DropdownMenuContent>
  );
}
