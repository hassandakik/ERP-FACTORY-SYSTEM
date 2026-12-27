import { CodeLabel } from "@/components/CodeLabel";

interface StatementLineStatusProps {
  line: {
    status: string;
    reviewCategory: string | null;
    matchedVoucherId: number | null;
    matchedVoucherNumber: string | null;
  };
  voucherPath: (voucherId: number) => string;
}

/** A bank line's status, its review reason and the voucher it matches. */
export function StatementLineStatus({ line, voucherPath }: StatementLineStatusProps) {
  return (
    <>
      <CodeLabel code={line.status} />
      {line.reviewCategory && (
        <div className="text-muted-foreground">
          <CodeLabel code={line.reviewCategory} />
        </div>
      )}
      {line.matchedVoucherId && (
        <div>
          <a className="underline" href={voucherPath(line.matchedVoucherId)}>
            {line.matchedVoucherNumber}
          </a>
        </div>
      )}
    </>
  );
}
