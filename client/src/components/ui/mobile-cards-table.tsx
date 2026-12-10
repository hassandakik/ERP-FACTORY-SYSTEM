import * as React from "react";

import { useMobileCardTable } from "./mobile-card-table";

type MobileCardsTableProps = React.TableHTMLAttributes<HTMLTableElement> & {
  /** Keep the table side by side on phones (matrices, statements). Defaults to cards. */
  mobileLayout?: "cards" | "scroll";
};

/**
 * Drop-in `<table>` that reads as phone cards on ERP, Factory and Properties phone layouts
 * (`useMobileCardTable`), for raw table markup that does not use the shared `<Table>`.
 * Tablet, desktop and print keep the ordinary table.
 */
export const MobileCardsTable = React.forwardRef<HTMLTableElement, MobileCardsTableProps>(function MobileCardsTable(
  { mobileLayout = "cards", ...props },
  ref
) {
  const { tableProps } = useMobileCardTable(mobileLayout === "cards");
  const setCardTable = tableProps.ref;
  const setRef = React.useCallback(
    (node: HTMLTableElement | null) => {
      setCardTable(node);
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as React.MutableRefObject<HTMLTableElement | null>).current = node;
    },
    [ref, setCardTable]
  );
  return <table {...props} ref={setRef} data-mobile-cards={tableProps["data-mobile-cards"]} />;
});
