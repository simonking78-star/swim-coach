import { useMemo, useState, type ReactNode } from "react";

// Click-to-sort table headers for hand-written tables (A-128). The first click sorts
// ascending, the second descending, the third returns to the page's own order.
// Blanks always sort last. Sorting only reorders rows: it adds no labels.
export type SortVal = string | number | null | undefined;
export interface SortState { key: string; dir: 1 | -1; }

export function useSort<T>(rows: T[], getters: Record<string, (r: T) => SortVal>, initial: SortState | null = null) {
  const [sort, setSort] = useState<SortState | null>(initial);
  const sorted = useMemo(() => {
    const get = sort && getters[sort.key];
    if (!sort || !get) return rows;
    return rows.slice().sort((a, b) => {
      const x = get(a), y = get(b);
      const bx = x == null || x === "", by = y == null || y === "";
      if (bx || by) return bx && by ? 0 : bx ? 1 : -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sort.dir;
    });
    // getters are recreated each render; the sort only depends on the key and rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);
  const click = (key: string) => setSort(s => (!s || s.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));
  return { sorted, sort, click, setSort };
}

/** A sortable column header. */
export function SortTh({ k, sort, onSort, className, children, label }: {
  k: string; sort: SortState | null; onSort: (k: string) => void; className?: string; children: ReactNode; label?: string;
}) {
  const on = sort?.key === k;
  return (
    <th scope="col" className={className} aria-sort={on ? (sort!.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className="st-sort" onClick={() => onSort(k)} aria-label={label}>
        {children}<span aria-hidden="true" className="st-arrow">{on ? (sort!.dir === 1 ? "▲" : "▼") : ""}</span>
      </button>
    </th>
  );
}
