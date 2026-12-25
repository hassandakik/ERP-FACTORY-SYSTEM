/** A click in a page test waits for a dialog that is still opening, and still fails on a blocked button. */
import { useEffect, useState } from "react";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { setupPageUser } from "./pageUser";

function Opening({ opens, onSave }: { opens: boolean; onSave: () => void }) {
  const [blocked, setBlocked] = useState(true);
  useEffect(() => {
    if (!opens) return;
    const timer = setTimeout(() => setBlocked(false), 20);
    return () => clearTimeout(timer);
  }, [opens]);
  return (
    <div style={{ pointerEvents: blocked ? "none" : "auto" }}>
      <button onClick={onSave}>Save</button>
    </div>
  );
}

it("clicks once the dialog accepts clicks", async () => {
  const onSave = vi.fn();
  render(<Opening opens onSave={onSave} />);
  await setupPageUser().click(screen.getByRole("button"));
  expect(onSave).toHaveBeenCalledOnce();
});

it("fails on a button that stays blocked", async () => {
  const onSave = vi.fn();
  render(<Opening opens={false} onSave={onSave} />);
  await expect(setupPageUser().click(screen.getByRole("button"))).rejects.toThrow("pointer-events: none");
  expect(onSave).not.toHaveBeenCalled();
});
