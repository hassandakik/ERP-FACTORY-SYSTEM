/** The person using the page under test. */
import { waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

export type PageUser = ReturnType<typeof userEvent.setup>;

const isBlocked = (element: Element) => getComputedStyle(element).pointerEvents === "none";

/**
 * An opening dialog first blocks the whole page, and accepts clicks one render
 * later. A person cannot click in that moment, but a test can, and then fails
 * now and then. So a click on a blocked element waits for it to accept clicks.
 * An element that stays blocked still fails with user-event's own message.
 */
export function setupPageUser(): PageUser {
  const user = userEvent.setup({ delay: null });
  const click = async (element: Element) => {
    if (isBlocked(element)) {
      await waitFor(() => {
        if (isBlocked(element)) throw new Error("still blocked");
      }).catch(() => undefined);
    }
    await user.click(element);
  };
  return { ...user, click };
}
