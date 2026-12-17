import type { OfflineColdStartTicket } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";

/** Chooses a prepared company and opens its saved data with the offline passphrase. */
export function OfflineSavedWorkspaceUnlock({
  tickets,
  selected,
  passphrase,
  busy,
  error,
  onSelect,
  onPassphraseChange,
  onUnlock,
}: {
  tickets: readonly OfflineColdStartTicket[];
  selected: string;
  passphrase: string;
  busy: boolean;
  error: string;
  onSelect: (key: string) => void;
  onPassphraseChange: (value: string) => void;
  onUnlock: () => void;
}) {
  return (
    <form
      className="space-y-3 max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        onUnlock();
      }}
    >
      <h1 className="text-xl font-semibold">Open a prepared company</h1>
      <select
        className="w-full border rounded p-2 bg-background"
        value={selected}
        disabled={busy}
        onChange={(e) => onSelect(e.target.value)}
      >
        {tickets.map((ticket) => (
          <option key={ticket.key} value={ticket.key}>
            Company {ticket.companyId} · {formatDateTime(ticket.verifiedAt)}
          </option>
        ))}
      </select>
      <Input
        type="password"
        autoComplete="off"
        value={passphrase}
        onChange={(e) => onPassphraseChange(e.target.value)}
        placeholder="Offline passphrase"
      />
      <Button disabled={busy || !selected || !passphrase} type="submit">
        {busy ? "Unlocking…" : "Open saved data"}
      </Button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
