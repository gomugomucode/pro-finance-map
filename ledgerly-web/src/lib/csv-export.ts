/** Spreadsheet-safe CSV. Quote and escape every field; neutralize formula-like user text.
 * Numeric fields remain numeric, including legitimate negative accounting balances. */
export function encodeCsvCell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  const safe =
    typeof value === "string" &&
    (/^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u.test(text) || /^[\t\r\n]/.test(text))
      ? "'" + text
      : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function encodeCsv(rows: readonly (readonly (string | number | null | undefined)[])[]) {
  return rows.map((row) => row.map(encodeCsvCell).join(",")).join("\r\n");
}

export function downloadCsvFile(
  filename: string,
  rows: readonly (readonly (string | number | null | undefined)[])[],
) {
  const blob = new Blob(["\uFEFF", encodeCsv(rows)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
