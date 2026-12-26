/** One line of the location voucher ledger: a transaction, the opening balance, or a month heading. */
import type { DisplayRow, Transaction } from "./LocationVouchersTypes";
import type { useLocationVouchersState } from "./useLocationVouchersState";

export function LocationVoucherRow({
  txn,
  index,
  navIndex,
  isSelected,
  formatAmount,
  formatDate,
  formatNumber,
  getTransactionEditUrl,
  getVchTypeBadge,
  handleParticularsClick,
  posUser,
}: Pick<
  ReturnType<typeof useLocationVouchersState>,
  | "formatAmount"
  | "formatDate"
  | "formatNumber"
  | "getTransactionEditUrl"
  | "getVchTypeBadge"
  | "handleParticularsClick"
  | "posUser"
> & {
  txn: DisplayRow;
  index: number;
  /** Position among the rows the arrow keys move through; -1 for the opening balance. */
  navIndex: number;
  isSelected: boolean;
}) {
  // Month separator row
  if (txn._isSeparator) {
    return <MonthSeparatorRow posUser={posUser} txn={txn} />;
  }
  return (
    <tr
      data-testid={`row-txn-${index}`}
      className={`border-b transition-colors ${txn.isOpeningBalance ? "bg-muted/30 font-medium" : isSelected ? "bg-primary/10 ring-1 ring-inset ring-primary" : "hover:bg-muted/30"}`}
      data-row-index={navIndex >= 0 ? navIndex : undefined}
    >
      <td className="px-4 py-2.5 border-e tabular-nums text-muted-foreground text-xs">
        {txn.isOpeningBalance ? "" : formatDate(txn.date)}
      </td>
      <ParticularsCell
        txn={txn}
        getTransactionEditUrl={getTransactionEditUrl}
        handleParticularsClick={handleParticularsClick}
        index={index}
      />
      <VoucherTypeCell getVchTypeBadge={getVchTypeBadge} txn={txn} />
      <InwardCells formatAmount={formatAmount} formatNumber={formatNumber} posUser={posUser} txn={txn} />
      <OutwardCells formatAmount={formatAmount} formatNumber={formatNumber} posUser={posUser} txn={txn} />
      <ClosingCells formatAmount={formatAmount} formatNumber={formatNumber} posUser={posUser} txn={txn} />
    </tr>
  );
}

type MovementCellsProps = Pick<
  ReturnType<typeof useLocationVouchersState>,
  "formatAmount" | "formatNumber" | "posUser"
> & { txn: DisplayRow };

function MonthSeparatorRow({ posUser, txn }: Pick<MovementCellsProps, "posUser" | "txn">) {
  return (
    <tr className="bg-primary/10 border-b border-t">
      <td colSpan={posUser ? 6 : 12} className="px-4 py-1.5">
        <span className="text-xs font-bold uppercase tracking-wider text-primary">{txn._separatorLabel}</span>
      </td>
    </tr>
  );
}

function InwardCells({ formatAmount, formatNumber, posUser, txn }: MovementCellsProps) {
  return (
    <>
      <td className="text-end px-2 py-2.5 tabular-nums border-e font-medium text-success-soft-foreground">
        {formatNumber(txn.inwardQty, 0)}
      </td>
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums text-muted-foreground">{formatAmount(txn.inwardRate)}</td>
      )}
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums border-e text-muted-foreground">
          {formatAmount(txn.inwardValue)}
        </td>
      )}
    </>
  );
}

function OutwardCells({ formatAmount, formatNumber, posUser, txn }: MovementCellsProps) {
  return (
    <>
      <td className="text-end px-2 py-2.5 tabular-nums border-e font-medium text-destructive-soft-foreground">
        {formatNumber(txn.outwardQty, 0)}
      </td>
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums text-muted-foreground">
          {formatAmount(txn.isPOS && txn.posSellingRate ? txn.posSellingRate : txn.outwardRate)}
        </td>
      )}
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums border-e text-muted-foreground">
          {formatAmount(txn.isPOS && txn.posSellingValue ? txn.posSellingValue : txn.outwardValue)}
        </td>
      )}
    </>
  );
}

function ClosingCells({ formatAmount, formatNumber, posUser, txn }: MovementCellsProps) {
  return (
    <>
      <td className="text-end px-2 py-2.5 tabular-nums font-semibold text-foreground">
        {formatNumber(txn.closingQty, 0)}
      </td>
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums text-muted-foreground">{formatAmount(txn.closingRate)}</td>
      )}
      {!posUser && <td className="text-end px-2 py-2.5 tabular-nums font-medium">{formatAmount(txn.closingValue)}</td>}
    </>
  );
}

function VoucherTypeCell({
  getVchTypeBadge,
  txn,
}: {
  getVchTypeBadge: ReturnType<typeof useLocationVouchersState>["getVchTypeBadge"];
  txn: DisplayRow;
}) {
  return (
    <td className="px-4 py-2.5 border-e">
      <span
        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getVchTypeBadge(txn.vchType)}`}
      >
        {txn.vchType}
      </span>
    </td>
  );
}

function ParticularsCell({
  txn,
  getTransactionEditUrl,
  handleParticularsClick,
  index,
}: {
  txn: DisplayRow;
  getTransactionEditUrl: (txn: Transaction) => string | null;
  handleParticularsClick: (txn: Transaction) => void;
  index: number;
}) {
  return (
    <td className={`px-4 py-2.5 border-e ${txn.isOpeningBalance ? "font-semibold" : ""}`}>
      {getTransactionEditUrl(txn) ? (
        <button
          onClick={() => handleParticularsClick(txn)}
          className="text-start text-primary hover:underline cursor-pointer"
          data-testid={`link-particulars-${index}`}
        >
          {txn.particulars}
        </button>
      ) : (
        txn.particulars
      )}
    </td>
  );
}
