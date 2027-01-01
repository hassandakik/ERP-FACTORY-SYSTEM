import { describe, expect, it } from "vitest";

import { findHandBuiltUsd } from "../scripts/lib/handBuiltUsd.mjs";

const lines = (source: string) => findHandBuiltUsd(source, "client/src/pages/Page.tsx");

describe("hand-built dollar amounts", () => {
  it("counts a dollar sign joined to any value in a text", () => {
    expect(lines('const total = "$" + report.totals.sales;')).toEqual([1]);
    expect(lines('const total = "$ " + fmtAmount(sum);')).toEqual([1]);
    expect(lines("const total = `$${sum}`;")).toEqual([1]);
    expect(lines("const total = `$ ${formatFixed(sum)} Cr`;")).toEqual([1]);
    expect(lines('const range = "$" + money(min) + (max > min ? " – $" + money(max) : "");')).toEqual([1, 1]);
  });

  it("counts a dollar sign before a value on a page", () => {
    expect(lines("const a = <span>$ {money(total)}</span>;")).toEqual([1]);
    expect(lines("const a = <span>− ${dollars(total)}</span>;")).toEqual([1]);
    expect(lines("const a = <p>Total $ <strong>{total}</strong></p>;")).toEqual([1]);
    expect(lines('const a = <strong>\n  {"$"}\n  {amount}\n</strong>;')).toEqual([1]);
  });

  it("follows the dollar sign through a condition, a fallback and a constant", () => {
    expect(lines('const a = <b>{code === "ZMW" ? "K" : "$"} {formatNumber(total)}</b>;')).toEqual([1]);
    expect(lines('const unit = company.currency || "$";\nconst text = `${unit} ${total}`;')).toEqual([2]);
    expect(
      lines('const prefix = code !== "USD" ? `${code} ` : "$";\nconst a = <b>\n  {prefix}\n  {money(total)}\n</b>;')
    ).toEqual([2]);
  });

  it("leaves a dollar sign without an amount after it", () => {
    expect(lines("const a = <div><span>$</span><Input value={price} /></div>;")).toEqual([]);
    expect(lines('const symbol = code === "USD" ? "$" : code;')).toEqual([]);
    expect(lines('const a = <th>{code === "USD" ? "$" : code} per kg</th>;')).toEqual([]);
    expect(lines('const options = "$" + " USD";')).toEqual([]);
    expect(lines("const a = <b>{formatUsd(total)}</b>;")).toEqual([]);
    expect(lines("// `$${total}`\nconst a = 1;")).toEqual([]);
  });

  it("does not take an Excel cell reference for money", () => {
    expect(lines("const range = `$A$5:$A$${lastRow}`;")).toEqual([]);
    expect(lines("const cost = `A$${lastRow}`;")).toEqual([1]);
  });
});
