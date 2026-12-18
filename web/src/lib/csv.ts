// CSV download shared by DataTable and the Statistics tables (A-128).
// UTF-8 with a byte-order mark so Excel reads accents; cells that start with = + - @
// are prefixed with ' so a spreadsheet never runs a typed-in name or meet as a formula.
export type CsvCell = string | number | null | undefined;

export function csvCell(v: CsvCell): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: CsvCell[][]): string {
  return [header, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n");
}

export function downloadCsv(name: string, header: string[], rows: CsvCell[][]) {
  const blob = new Blob(["\uFEFF" + toCsv(header, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\w .-]+/g, "").trim().replace(/\s+/g, "-") || "export"}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
