import { ArrowLeft, Loader2, Save, ArrowRight, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";

import type { PosUser, TransferDetail } from "../types";
import { formatDate } from "../utils";
import { ItemSearchPanel } from "./ItemSearchPanel";
import { useEditableTransferDetailState } from "./useEditableTransferDetailState";
import { EditableTransferDetailSection } from "./EditableTransferDetailSection";
import { TransferRevisionHistory } from "./TransferRevisionHistory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export // ─── Editable detail view ─────────────────────────────────────────────────────
function EditableTransferDetail(props: {
  detail: TransferDetail;
  posUser: PosUser;
  voucherId: number;
  onBack: () => void;
}) {
  const { t } = useModuleTranslation(posCatalog);

  const {
    addExtraItem,
    deltaRefs,
    deltas,
    detail,
    extraItems,
    focusRelative,
    getDeltaNum,
    handleSave,
    hasChanges,
    myItems,
    normalizeDelta,
    note,
    onBack,
    openPanel,
    panelActiveIdx,
    panelMatches,
    panelOpen,
    panelSearch,
    removeExtra,
    revisionMutation,
    searchBarRef,
    setDeltaVal,
    setNote,
    setPanelActiveIdx,
    setPanelOpen,
    setPanelSearch,
    totalItems,
    updateExtraQty,
  } = useEditableTransferDetailState(props);

  return (
    <div className="flex flex-col h-full">
      {/* ── Header ── */}
      <EditableTransferHeader detail={detail} onBack={onBack} />

      {/* ── Main content ── */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left: scrollable content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Table */}
          <EditableTransferDetailSection
            addExtraItem={addExtraItem}
            deltaRefs={deltaRefs}
            deltas={deltas}
            extraItems={extraItems}
            focusRelative={focusRelative}
            getDeltaNum={getDeltaNum}
            hasChanges={hasChanges}
            myItems={myItems}
            normalizeDelta={normalizeDelta}
            openPanel={openPanel}
            panelActiveIdx={panelActiveIdx}
            panelMatches={panelMatches}
            panelOpen={panelOpen}
            panelSearch={panelSearch}
            removeExtra={removeExtra}
            searchBarRef={searchBarRef}
            setDeltaVal={setDeltaVal}
            setPanelActiveIdx={setPanelActiveIdx}
            setPanelOpen={setPanelOpen}
            setPanelSearch={setPanelSearch}
            totalItems={totalItems}
            updateExtraQty={updateExtraQty}
          />

          {/* Notes + Save */}
          <div className="flex flex-col sm:flex-row gap-3 items-start">
            <Textarea
              placeholder={t("pos.editableTransferDetail.notesOptional")}
              aria-label={t("pos.editableTransferDetail.revisionNotes")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className="resize-none text-sm flex-1"
              data-testid="textarea-revision-note"
            />
            <Button
              type="button"
              onClick={handleSave}
              disabled={!hasChanges || revisionMutation.isPending}
              className="w-full sm:w-auto shrink-0"
              data-testid="button-save-revision"
            >
              {revisionMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 me-1.5 animate-spin" />
                  {t("pos.editableTransferDetail.saving")}
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 me-1.5" />
                  {t("pos.editableTransferDetail.saveRevision")}
                </>
              )}
            </Button>
          </div>

          {/* Revision history */}
          {(detail.revisions?.length ?? 0) > 0 && <TransferRevisionHistory revisions={detail.revisions} />}
        </div>

        {/* Spacer: reserves room for the fixed panel on desktop so content doesn't slide under it */}
        {panelOpen && <div className="hidden sm:block w-64 shrink-0" />}
      </div>

      {/* Fixed item-search panel — right panel on sm+, bottom sheet on mobile */}
      {panelOpen && (
        <>
          {/* Desktop: fixed right panel */}
          <div className="hidden sm:flex fixed end-0 top-12 bottom-0 w-64 z-30 bg-card border-s flex-col shadow-md overflow-hidden">
            <ItemSearchPanel
              matches={panelMatches}
              activeIdx={panelActiveIdx}
              locationName={detail.sourceLocationName}
              onActiveChange={setPanelActiveIdx}
              onPick={addExtraItem}
              onClose={() => {
                setPanelOpen(false);
                setPanelSearch("");
              }}
            />
          </div>
          {/* Mobile: bottom sheet */}
          <div
            className="sm:hidden fixed inset-x-0 bottom-[var(--mobile-bottom-nav-height,0px)] z-40 bg-card border-t flex flex-col shadow-lg pb-[env(safe-area-inset-bottom)]"
            style={{ height: "55dvh" }}
          >
            <ItemSearchPanel
              matches={panelMatches}
              activeIdx={panelActiveIdx}
              locationName={detail.sourceLocationName}
              onActiveChange={setPanelActiveIdx}
              onPick={addExtraItem}
              onClose={() => {
                setPanelOpen(false);
                setPanelSearch("");
              }}
            />
          </div>
          {/* Mobile backdrop: a pointer shortcut for the panel's own close control, so it is not a tab stop. */}
          <button
            type="button"
            tabIndex={-1}
            aria-label={t("pos.editableTransferDetail.closeItemPanel")}
            className="sm:hidden fixed inset-0 z-30 bg-black/30"
            onClick={() => {
              setPanelOpen(false);
              setPanelSearch("");
            }}
          />
        </>
      )}
    </div>
  );
}

function EditableTransferHeader({ detail, onBack }: { detail: TransferDetail; onBack: () => void }) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
      <Button
        variant="ghost"
        size="icon"
        onClick={onBack}
        aria-label={t("pos.editableTransferDetail.backToOrders")}
        data-testid="button-back-to-list"
      >
        <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
      </Button>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground">{formatDate(detail.voucherDate)}</span>
          {detail.inventoryApplied && (
            <Badge
              variant="secondary"
              className="text-xs gap-1 text-success-soft-foreground bg-success-soft"
            >
              <Lock className="h-3 w-3" />
              {t("pos.editableTransferDetail.applied")}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className="text-sm text-muted-foreground">{detail.sourceLocationName}</span>
          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0 rtl:-scale-x-100" />
          <span className="text-sm font-semibold">{detail.destinationLocationName}</span>
        </div>
      </div>
    </div>
  );
}
