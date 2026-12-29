import { describe, expect, it } from "vitest";
import { encodeCsv, encodeCsvCell } from "../csv-export";

describe("spreadsheet-safe CSV", () => {
  it("quotes commas, quotes, line breaks and null values", () => {
    expect(encodeCsv([["a,b", 'quoted "name"', "line\nbreak", null]])).toBe(
      '"a,b","quoted ""name""","line\nbreak",""',
    );
  });
  it("neutralizes formula and leading whitespace variants", () => {
    for (const value of [
      "=SUM(1,2)",
      "+formula",
      "-formula",
      "@link",
      "  =formula",
      "\tname",
      "\rname",
      "＝formula",
    ]) {
      expect(encodeCsvCell(value)).toBe('"' + "'" + value.replace(/"/g, '""') + '"');
    }
  });
  it("preserves legitimate numeric balances and Unicode names", () => {
    expect(encodeCsvCell(-250.5)).toBe('"-250.5"');
    expect(encodeCsvCell("नेपाली पसल")).toBe('"नेपाली पसल"');
    expect(encodeCsv([["header"], [3]])).toBe('"header"\r\n"3"');
  });
});
