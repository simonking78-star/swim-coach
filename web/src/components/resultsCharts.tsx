import { bandTitle, fmtSecs, gapText, levelText, repsDone, SQUAD_LEVELS, type SquadGap, type SquadTimes, type ResultsTest } from "../lib/profileResults";
import { fmtDate } from "../lib/util";
import { useMinWidth } from "../lib/device";

// Results tab graphics, drawn as SVG so they scale from phone to desktop and print cleanly.
export const CLUB_RED = "#9B1C17";
const GREY = "#c9d1db", INK = "#1a2332", DIM = "#5b6b7f";

/** Level graphic for a test with more than one level: squad bands (Platinum on top, Bronze at the
 *  bottom), the swimmer's own band in club red, and a marker inside their level. */
export function LevelGraphic({ test, first, squad }: { test: ResultsTest; first: string; squad: string | null }) {
  const wide = useMinWidth(700);
  const max = test.max_level ?? 0;
  const bands = (test.bands ?? []).slice().sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99)); // top squad first
  if (max < 2 || !bands.length || test.level_no == null) return null;
  const r = repsDone(test);
  const W = wide ? 640 : 380, padL = wide ? 78 : 62, padR = 10, rowH = 22, top = 34, axisH = 26;
  const cell = (W - padL - padR) / max;
  const x = (lv: number) => padL + (lv - 1) * cell;
  const H = top + bands.length * rowH + axisH + 6;
  const mx = x(test.level_no) + cell * (r ? Math.min(1, r.done / Math.max(1, r.total)) : 0.5);
  const label = `${first}: ${levelText(test)}${r ? `, ${r.done} of ${r.total} reps` : ""}`;
  const title = bandTitle(first, squad, test);
  return (
    <figure className="res-fig">
      <figcaption className="res-fig-title">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. Squad bands: ${bands.map(b => `${b.squad} levels ${b.from} to ${b.to}`).join("; ")}.`}>
        {Array.from({ length: max }, (_, i) => (
          <rect key={i} x={x(i + 1)} y={top - 4} width={cell} height={bands.length * rowH + 4} fill={i % 2 ? "#f4f6f9" : "#fff"} />
        ))}
        {bands.map((b, i) => {
          const own = b.squad === squad;
          const y = top + i * rowH;
          return (
            <g key={b.squad}>
              <text x={padL - 8} y={y + rowH / 2 + 4} textAnchor="end" fontSize="12" fontWeight={own ? 700 : 400} fill={own ? CLUB_RED : DIM}>{b.squad}</text>
              <rect x={x(b.from) + 2} y={y + 4} width={(b.to - b.from + 1) * cell - 4} height={rowH - 8} rx="4" fill={own ? CLUB_RED : GREY} />
            </g>
          );
        })}
        <line x1={mx} x2={mx} y1={top - 10} y2={top + bands.length * rowH} stroke={INK} strokeWidth="2" />
        <circle cx={mx} cy={top - 10} r="4" fill={INK} />
        <text x={Math.min(Math.max(mx, padL + 70), W - 80)} y={14} textAnchor="middle" fontSize="12" fontWeight="700" fill={INK}>{label}</text>
        {Array.from({ length: max }, (_, i) => (
          <text key={i} x={x(i + 1) + cell / 2} y={top + bands.length * rowH + 16} textAnchor="middle" fontSize="11" fill={DIM}>{max > 8 || !wide ? `L${i + 1}` : `Level ${i + 1}`}</text>
        ))}
      </svg>
    </figure>
  );
}

/** One row per PB event: x = % slower than the Surrey CT (faster to the right), dashed squad lines,
 *  solid Surrey CT line, the swimmer's own squad line in club red, a red dot per swim.
 *  Text sits on its own line above each track so the lines never cross it. */
export function SquadTimesChart({ st, gaps, title }: { st: SquadTimes; gaps: SquadGap[]; title: string }) {
  const rows = gaps.filter(g => g.pctSlower != null);
  if (!rows.length) return null;
  const pcts = Object.fromEntries((st.levels ?? []).map(l => [l.level, l.pct]));
  const own = st.own_level;
  const lo = Math.ceil((Math.max(45, ...rows.map(g => g.pctSlower as number)) + 5) / 10) * 10; // left edge (slowest)
  const wide = useMinWidth(700);
  const W = wide ? 760 : 380, padL = 10, padR = 12, rowH = wide ? 54 : 70, top = wide ? 44 : 58, bottom = 26;
  const H = top + rows.length * rowH + bottom;
  const X = (pct: number) => padL + (1 - pct / lo) * (W - padL - padR); // pct 0 (Surrey CT) at the right
  const step = wide ? 10 : 20;
  const ticks = Array.from({ length: Math.floor(lo / step) + 1 }, (_, i) => i * step);
  // Header labels, right to left, alternating two heights so close lines (CT, 5%, 10%) don't overlap.
  const marks = [{ key: "Surrey CT", pct: 0 }, ...SQUAD_LEVELS.filter(l => pcts[l] != null).map(l => ({ key: l as string, pct: pcts[l] }))]
    .sort((a, b) => a.pct - b.pct);
  const trackY = (i: number) => top + i * rowH + (wide ? 34 : 50);
  return (
    <figure className="res-fig res-fig-st">
      <figcaption className="res-fig-title">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title + ". " + rows.map(g => `${g.row.event} ${g.row.course} ${g.row.time}: ${gapText(g, own)}`).join("; ")}>
        {marks.map((m, i) => {
          const isOwn = m.key === own, ct = m.pct === 0;
          return (
            <text key={m.key} x={X(m.pct)} y={wide ? (i % 2 ? 26 : 12) : 12 + (i % 3) * 14} textAnchor={ct ? "end" : "middle"} fontSize="11"
                  fontWeight={isOwn || ct ? 700 : 400} fill={isOwn ? CLUB_RED : ct ? INK : DIM}>{m.key}</text>
          );
        })}
        {rows.map((g, i) => {
          const y = top + i * rowH, ty = trackY(i);
          const p = Math.min(g.pctSlower as number, lo);
          return (
            <g key={i}>
              {wide ? (
                <text x={padL} y={y + 14} fontSize="12.5" fontWeight="700" fill={INK}>{g.row.event} {g.row.course} · {g.row.time}
                  <tspan fontWeight="400" fill={DIM}> · {fmtDate(g.row.date)} · </tspan>
                  <tspan fontWeight="600" fill={(g.gap ?? 1) <= 0 ? "#2e7d32" : CLUB_RED}>{gapText(g, own)}</tspan>
                </text>
              ) : (
                <>
                  <text x={padL} y={y + 14} fontSize="12.5" fontWeight="700" fill={INK}>{g.row.event} {g.row.course} · {g.row.time}
                    <tspan fontWeight="400" fill={DIM}> · {fmtDate(g.row.date)}</tspan></text>
                  <text x={padL} y={y + 31} fontSize="12" fontWeight="600" fill={(g.gap ?? 1) <= 0 ? "#2e7d32" : CLUB_RED}>{gapText(g, own)}</text>
                </>
              )}
              <line x1={padL} x2={W - padR} y1={ty} y2={ty} stroke="#e3e8ee" strokeWidth="6" strokeLinecap="round" />
              {marks.map(m => (
                <line key={m.key} x1={X(m.pct)} x2={X(m.pct)} y1={ty - 10} y2={ty + 10}
                      stroke={m.key === own ? CLUB_RED : m.pct === 0 ? INK : DIM} strokeWidth={m.pct === 0 || m.key === own ? 2 : 1}
                      strokeDasharray={m.pct === 0 ? undefined : "3 3"} />
              ))}
              <circle cx={X(p)} cy={ty} r="6.5" fill={CLUB_RED} stroke="#fff" strokeWidth="1.5" />
            </g>
          );
        })}
        {ticks.map(t => (
          <text key={t} x={X(t)} y={H - 8} textAnchor={t === 0 ? "end" : t === lo ? "start" : "middle"} fontSize="10.5" fill={DIM}>{t}%</text>
        ))}
      </svg>
      <p className="hint">% slower than the Surrey County Consideration Time — faster to the right. Dashed marks: squad times; solid: Surrey CT.</p>
    </figure>
  );
}

export const squadTimeCell = (v: number | null | undefined) => fmtSecs(v ?? null);
