import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { prefetchBannersForPrint } from "@/lib/labelHtml";
import { openLabelPrintWindows } from "@/lib/labelPrintWindows";
import type { useBalesHistoryModel } from "../useBalesHistoryModel";

type Model = ReturnType<typeof useBalesHistoryModel>;

export function BalesHistoryDialog3({ model }: { model: Model }) {
  const {
    designColors,
    designPickerOpen,
    setDesignPickerOpen,
    pendingReprintLabels,
    setPendingReprintLabels,
    openBrowserReprint,
  } = model;
  return (
    <Dialog
      open={designPickerOpen}
      onOpenChange={(open) => {
        if (!open) {
          setDesignPickerOpen(false);
          setPendingReprintLabels(null);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Choose Label Design</DialogTitle>
          <DialogDescription>Select a brand color for the A4 label header banner.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 py-2">
          {designColors.map((opt) => (
            <button
              key={opt.value}
              data-testid={`button-design-${opt.value}`}
              className="flex flex-col items-center gap-2 p-3 rounded-md border hover-elevate cursor-pointer"
              onClick={() => {
                setDesignPickerOpen(false);
                if (pendingReprintLabels) {
                  const labels = pendingReprintLabels;
                  setPendingReprintLabels(null);
                  openBrowserReprint(labels, opt.value);
                }
              }}
            >
              {opt.previewUrl ? (
                <img src={opt.previewUrl} className="w-full h-16 rounded-md object-cover" alt={opt.label} />
              ) : (
                <span className="w-full h-16 rounded-md bg-muted flex items-center justify-center text-xs text-muted-foreground">
                  No image uploaded
                </span>
              )}
              <span className="text-sm font-medium">{opt.label}</span>
            </button>
          ))}
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setDesignPickerOpen(false);
              setPendingReprintLabels(null);
            }}
          >
            Cancel
          </Button>
          <Button
            variant="secondary"
            data-testid="button-design-none"
            onClick={() => {
              setDesignPickerOpen(false);
              if (pendingReprintLabels) {
                const labels = pendingReprintLabels;
                setPendingReprintLabels(null);
                prefetchBannersForPrint();
                openLabelPrintWindows(labels);
              }
            }}
          >
            No Banner (Blank)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
