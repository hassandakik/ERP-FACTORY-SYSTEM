import type * as React from "react";

import type { DataTableRowProps } from "./data-table-model";

export interface DataTableRowHandlers<Row> {
  clickable: boolean;
  isSelected: (row: Row) => boolean;
  /** Attributes shared by a desktop row and a phone card. */
  rowAttributes: (row: Row, index: number) => DataTableRowProps;
}

const ROW_SELECTOR = "[data-data-table-row]";

/** Moves focus between rows of the same table or card list with the arrow, Home and End keys. */
function focusSibling(current: HTMLElement, key: string): boolean {
  const container = current.parentElement;
  if (!container) return false;
  const rows = Array.from(container.querySelectorAll<HTMLElement>(`:scope > ${ROW_SELECTOR}`));
  const position = rows.indexOf(current);
  let target: HTMLElement | undefined;
  if (key === "ArrowDown") target = rows[position + 1];
  else if (key === "ArrowUp") target = rows[position - 1];
  else if (key === "Home") target = rows[0];
  else if (key === "End") target = rows[rows.length - 1];
  if (!target) return false;
  target.focus();
  return true;
}

export function buildRowHandlers<Row>({
  onRowClick,
  isRowSelected,
  rowProps,
}: {
  onRowClick?: (row: Row, index: number) => void;
  isRowSelected?: (row: Row) => boolean;
  rowProps?: (row: Row, index: number) => DataTableRowProps;
}): DataTableRowHandlers<Row> {
  const clickable = Boolean(onRowClick);
  const isSelected = (row: Row) => Boolean(isRowSelected?.(row));
  return {
    clickable,
    isSelected,
    rowAttributes(row, index) {
      const custom = rowProps?.(row, index) ?? {};
      if (!clickable && !isRowSelected) return custom;
      const selected = isSelected(row);
      const attributes: DataTableRowProps = {
        ...custom,
        "data-data-table-row": "",
        "data-state": selected ? "selected" : custom["data-state"],
        "aria-selected": isRowSelected ? selected : undefined,
      };
      if (!clickable) return attributes;
      return {
        ...attributes,
        tabIndex: custom.tabIndex ?? 0,
        onClick: (event: React.MouseEvent<HTMLTableRowElement>) => {
          custom.onClick?.(event);
          if (!event.defaultPrevented) onRowClick?.(row, index);
        },
        onKeyDown: (event: React.KeyboardEvent<HTMLTableRowElement>) => {
          custom.onKeyDown?.(event);
          if (event.defaultPrevented || event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onRowClick?.(row, index);
          } else if (focusSibling(event.currentTarget, event.key)) {
            event.preventDefault();
          }
        },
      };
    },
  };
}
