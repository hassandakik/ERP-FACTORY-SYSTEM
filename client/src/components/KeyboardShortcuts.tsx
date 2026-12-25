import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Keyboard } from "lucide-react";
import { ShortcutsDialogView, type ShortcutDef, type ShortcutGroup } from "./ShortcutsDialogView";
import { useKeyboardShortcutHandler } from "./useKeyboardShortcutHandler";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

const isMac = typeof navigator !== "undefined" && /Mac|iPod|iPhone|iPad/.test(navigator.platform);

const MOD_KEY = isMac ? "⌘" : "Ctrl";
const ALT = isMac ? "⌥" : "Alt";

const ERP_NAV_SHORTCUTS: ShortcutDef[] = [
  { keys: [ALT, "T"], description: "Tracking" },
  { keys: [ALT, "D"], description: "Dashboard" },
  { keys: [ALT, "A"], description: "Accounts" },
  { keys: [ALT, "V"], description: "Vouchers" },
  { keys: [ALT, "I"], description: "Inventory" },
  { keys: [ALT, "S"], description: "Settings" },
  { keys: [ALT, "P"], description: "Parties" },
  { keys: [ALT, "C"], description: "Containers" },
];

const FACTORY_NAV_SHORTCUTS: ShortcutDef[] = [
  { keys: [ALT, "O"], description: "Overview" },
  { keys: [ALT, "D"], description: "Daybook" },
  { keys: [ALT, "A"], description: "Accounts" },
  { keys: [ALT, "S"], description: "Stock Allocation" },
  { keys: [ALT, "R"], description: "Raw Materials" },
  { keys: [ALT, "B"], description: "Bale Explorer" },
  { keys: [ALT, "I"], description: "Invoicing" },
  { keys: [ALT, "L"], description: "Loading" },
  { keys: [ALT, "L", "I"], description: "Location Inventory" },
  { keys: [ALT, "C"], description: "Containers" },
  { keys: [ALT, "P"], description: "Parties" },
  { keys: [ALT, "V"], description: "Vouchers" },
];

const GLOBAL_SHORTCUTS: ShortcutGroup[] = [
  {
    label: "Mode Switching",
    shortcuts: [
      { keys: [ALT, "1"], description: "Go to ERP / Business OS" },
      { keys: [ALT, "2"], description: "Go to Factory" },
      { keys: [ALT, "3"], description: "Go to Properties" },
    ],
  },
  {
    label: "Page Actions",
    shortcuts: [
      { keys: ["N"], description: "New item (on supported pages)" },
      { keys: ["/"], description: "Focus search bar" },
      { keys: [MOD_KEY, "K"], description: "Focus search bar" },
    ],
  },
  {
    label: "Help",
    shortcuts: [{ keys: ["?"], description: "Show this shortcuts panel" }],
  },
];

function ShortcutsDialog({ open, onClose, isFactory }: { open: boolean; onClose: () => void; isFactory: boolean }) {
  const modeGroup: ShortcutGroup = isFactory
    ? { label: "Factory Quick Nav", shortcuts: FACTORY_NAV_SHORTCUTS }
    : { label: "ERP Quick Nav", shortcuts: ERP_NAV_SHORTCUTS };

  const groups = [modeGroup, ...GLOBAL_SHORTCUTS];

  return <ShortcutsDialogView open={open} onClose={onClose} groups={groups} />;
}

export function openKeyboardShortcutsDialog() {
  document.dispatchEvent(new CustomEvent("show-keyboard-shortcuts"));
}

export function KeyboardShortcutsButton() {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={openKeyboardShortcutsDialog}
      data-testid="button-keyboard-shortcuts"
      title={t("panels.keyboardShortcuts")}
    >
      <Keyboard className="h-4 w-4" />
    </Button>
  );
}

export function KeyboardShortcuts() {
  const keyboardShortcutHandler = useKeyboardShortcutHandler();
  const { open, setOpen, isFactory, clearLChord } = keyboardShortcutHandler;

  useEffect(() => () => clearLChord(), [clearLChord]);

  return <ShortcutsDialog open={open} onClose={() => setOpen(false)} isFactory={isFactory} />;
}
