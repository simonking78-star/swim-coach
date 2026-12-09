import { pdfSafe } from "./feedbackPdf";
import { todayLocal, fmtDate } from "./util";
import {
  bandTitle, byEvent, fmtLongDate, fmtSecs, fmtWeek, gapText, levelText, notRaced, posText, repsDone,
  squadGap, squadTimesTitle, testResultText, SQUAD_LEVELS, type ResultsSummary
} from "./profileResults";
import { FIELD_LABEL, QUESTIONS, TECH_AREAS, WELFARE_BANNER, fillPrompt, filledTech, monthLabelLong, type MonthlyLog, type PublishedLog, type TextField } from "./monthlyLog";

// Results tab → Download PDF (spec §8): the RRSC-branded layout of the rrsc-swimmer-feedback skill.
// Club logo, red #9B1C17 headings and table headers, footer with the club name. Built only from what
// the server already returned for this user, so it follows the same visibility rules as the page.

type RGB = [number, number, number];
const RED: RGB = [155, 28, 23], TEXT: RGB = [26, 35, 50], DIM: RGB = [91, 107, 127], RULE: RGB = [200, 206, 214], SHADE: RGB = [248, 240, 239], WHITE: RGB = [255, 255, 255], GREY: RGB = [201, 209, 219];

async function logoData(): Promise<string | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}rrsc-logo.jpeg`);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result as string); fr.onerror = () => r(null); fr.readAsDataURL(blob); });
  } catch { return null; }
}

export async function buildResultsPdf(s: ResultsSummary, club: string, logs: (PublishedLog | MonthlyLog)[], opts: { withForm: boolean }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight();
  const mL = 40, W = pageW - mL * 2, topY = 48, bottomY = pageH - 50;
  const first = pdfSafe(s.swimmer.first_name);
  const rrsc = /redhill/i.test(club);
  const clubName = rrsc ? "Redhill and Reigate Swimming Club" : pdfSafe(club);
  let y = 0;
  const font = (size: number, bold = false, color: RGB = TEXT) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...color); };
  const need = (h: number) => { if (y + h > bottomY) { doc.addPage(); y = topY; } };
  const para = (text: string, size = 10, color: RGB = TEXT, bold = false) => {
    font(size, bold, color);
    for (const line of doc.splitTextToSize(pdfSafe(text), W) as string[]) { need(size * 1.4); doc.text(line, mL, y + size); y += size * 1.4; }
    y += 4;
  };
  const head = (title: string) => {
    need(60); y += 8;
    font(14, true, RED); doc.text(pdfSafe(title), mL, y + 12); y += 18;
    doc.setDrawColor(...RED); doc.setLineWidth(1); doc.line(mL, y, pageW - mL, y); y += 10;
  };
  const table = (cols: { h: string; w: number; right?: boolean }[], rows: string[][]) => {
    const pad = 5, fs = 9;
    const scale = W / cols.reduce((t, c) => t + c.w, 0);
    const ws = cols.map(c => c.w * scale);
    const header = () => {
      need(40);
      doc.setFillColor(...RED); doc.rect(mL, y, W, 18, "F"); font(fs, true, WHITE);
      let x = mL; cols.forEach((c, i) => { doc.text(pdfSafe(c.h), c.right ? x + ws[i] - pad : x + pad, y + 12.5, { align: c.right ? "right" : "left" }); x += ws[i]; });
      y += 18;
    };
    header();
    rows.forEach((r, ri) => {
      const cells = r.map((v, i) => doc.splitTextToSize(pdfSafe(v), ws[i] - pad * 2) as string[]);
      const h = Math.max(...cells.map(c => c.length)) * fs * 1.3 + 7;
      if (y + h > bottomY) { doc.addPage(); y = topY; header(); }
      if (ri % 2) { doc.setFillColor(...SHADE); doc.rect(mL, y, W, h, "F"); }
      let x = mL;
      cells.forEach((lines, i) => {
        font(fs, i === 0, TEXT);
        lines.forEach((ln, k) => doc.text(ln, cols[i].right ? x + ws[i] - pad : x + pad, y + 11 + k * fs * 1.3, { align: cols[i].right ? "right" : "left" }));
        x += ws[i];
      });
      y += h;
      doc.setDrawColor(...RULE); doc.setLineWidth(0.4); doc.line(mL, y, pageW - mL, y);
    });
    y += 10;
  };

  // ---- header --------------------------------------------------------------------------------
  const logo = rrsc ? await logoData() : null;
  if (logo) doc.addImage(logo, "JPEG", pageW - mL - 56, 22, 56, 54);
  font(20, true, RED); doc.text(pdfSafe(s.swimmer.full_name), mL, 48);
  font(10, false, DIM);
  doc.text(pdfSafe([s.swimmer.squad, s.swimmer.year_of_birth ? `Born ${s.swimmer.year_of_birth}` : null, `Data as of ${fmtLongDate(s.as_of)}`].filter(Boolean).join("   ·   ")), mL, 66);
  y = 90;

  // ---- 1. where the swimmer sits now -------------------------------------------------------------
  head(`Where ${first} sits now`);
  font(9.5, false, TEXT);
  let px = mL;
  s.pathway.forEach((p, i) => {
    const label = pdfSafe(p.name) + (i < s.pathway.length - 1 ? "  >  " : "");
    const on = p.id === s.swimmer.squad_id;
    font(9.5, on, on ? RED : DIM);
    const w = doc.getTextWidth(label);
    if (px + w > pageW - mL) { px = mL; y += 13; }
    doc.text(label, px, y + 10); px += w;
  });
  y += 22;
  const a = s.attendance, r = s.ranking;
  const bestT = s.tests.slice().sort((x, z) => x.squad_pos / x.squad_n - z.squad_pos / z.squad_n)[0];
  table([{ h: "Measure", w: 34 }, { h: first, w: 33 }, { h: "Squad comparison", w: 33 }], [
    ["Attendance, last 90 days", a.recorded ? `${a.attended} of ${a.recorded} recorded (${a.pct}%)` : "None recorded", a.squad_pct != null ? `Squad ${a.squad_pct}%; ${posText(a.squad_pos, a.squad_n, a.squad_ties)}` : "-"],
    ["Best ranking points, last 12 months", r.points != null ? `${r.points}${r.event ? ` (${r.event})` : ""}` : "No ranked swims", r.pos != null ? `${posText(r.pos, r.n, r.ties)} with results` : "-"],
    ["Test sets recorded", String(s.tests.length), bestT ? `${posText(bestT.squad_pos, bestT.squad_n, bestT.squad_ties)}${bestT.squad ? ` (${bestT.squad})` : ""}` : "-"],
    ["Monthly logs published", String(s.logs.published), s.logs.latest ? `Latest ${monthLabelLong(s.logs.latest)}` : "-"]
  ]);

  // ---- 2. attendance ----------------------------------------------------------------------------
  head("Attendance");
  para(a.recorded ? `${a.attended} of ${a.recorded} recorded sessions attended (${a.pct}%), ${fmtWeek(a.from)} to ${fmtWeek(a.to)}.` : `No sessions recorded between ${fmtWeek(a.from)} and ${fmtWeek(a.to)}.`);
  const reg = a.register;
  if (reg) {
    para("Register check (coaches only)", 10.5, RED, true);
    if (!reg.has_timetable) para("Timetable not set up for this squad, so expected sessions can't be counted.");
    else {
      const low = reg.expected ? Math.round((100 * a.attended) / reg.expected) : null;
      table([{ h: "", w: 40 }, { h: "Expected", w: 20, right: true }, { h: "Recorded", w: 20, right: true }, { h: "Missing", w: 20, right: true }], [
        [`${s.swimmer.squad ?? "Squad"} sessions`, String(reg.expected), String(reg.registers), String(reg.missing)]
      ]);
      if (reg.missing > 0 && low != null) para(`With ${reg.missing} registers missing, ${first}'s true attendance is between ${low}% (missed every unrecorded session) and ${a.pct ?? 0}% (attended them at the recorded rate).`);
      if (reg.short_weeks.length) para("Weeks with missing or short registers: " + reg.short_weeks.map(w => `w/c ${fmtWeek(w.week)} (${w.recorded} of ${w.expected})`).join(", ") + ".", 9, DIM);
    }
  }

  // ---- 3. personal bests ------------------------------------------------------------------------
  head("Personal bests");
  const pbs = s.pbs.slice().sort(byEvent);
  if (!pbs.length) para("No personal bests on record.");
  else table([{ h: "Event", w: 24 }, { h: "Course", w: 10 }, { h: "Time", w: 12, right: true }, { h: "Meet", w: 32 }, { h: "Date", w: 13 }, { h: "Points", w: 9, right: true }],
    pbs.map(p => [p.event, p.course, p.time, p.meet ?? "-", fmtDate(p.date), p.points != null ? String(p.points) : "-"]));

  // ---- 4. test sets -----------------------------------------------------------------------------
  head("Test set positions");
  if (!s.tests.length) para("No test sets recorded yet.");
  else table([{ h: "Test", w: 22 }, { h: "Date", w: 11 }, { h: "Level", w: 9 }, { h: "Result", w: 26 }, { h: "Points", w: 8, right: true }, { h: "Squad", w: 14 }, { h: "Club", w: 10 }],
    s.tests.map(t => [t.name, fmtDate(t.date), levelText(t), testResultText(t), t.points != null ? String(t.points) : "-",
      `${posText(t.squad_pos, t.squad_n, t.squad_ties)}${t.squad ? ` (${t.squad})` : ""}`, posText(t.club_pos, t.club_n, t.club_ties)]));
  for (const t of s.tests.filter(t => (t.max_level ?? 0) > 1 && t.bands?.length && t.level_no != null)) {
    const bands = t.bands!.slice().sort((p, q) => (p.sort_order ?? 99) - (q.sort_order ?? 99));
    const max = t.max_level!, rowH = 14, labW = 60, cell = (W - labW) / max;
    need(40 + bands.length * rowH + 20);
    font(10, true, TEXT); doc.text(pdfSafe(bandTitle(first, s.swimmer.squad, t)), mL, y + 10); y += 24;
    const gy = y;
    bands.forEach((b, i) => {
      const own = b.squad === s.swimmer.squad;
      font(8.5, own, own ? RED : DIM); doc.text(pdfSafe(b.squad), mL + labW - 6, gy + i * rowH + 9.5, { align: "right" });
      doc.setFillColor(...(own ? RED : GREY)); doc.roundedRect(mL + labW + (b.from - 1) * cell + 1, gy + i * rowH + 2, (b.to - b.from + 1) * cell - 2, rowH - 4, 2, 2, "F");
    });
    const rd = repsDone(t);
    const mx = mL + labW + (t.level_no! - 1) * cell + cell * (rd ? rd.done / Math.max(1, rd.total) : 0.5);
    doc.setDrawColor(...TEXT); doc.setLineWidth(1.4); doc.line(mx, gy - 4, mx, gy + bands.length * rowH);
    font(8, false, DIM);
    for (let i = 1; i <= max; i++) doc.text(max > 8 ? `L${i}` : `Level ${i}`, mL + labW + (i - 0.5) * cell, gy + bands.length * rowH + 10, { align: "center" });
    y = gy + bands.length * rowH + 22;
  }
  if (s.untested.length) para("Not yet tested: " + s.untested.map(u => `${u.name} (${u.code})`).join(", ") + ".", 9, DIM);

  // ---- 5. squad consideration times ---------------------------------------------------------------
  head("Against the squad consideration times");
  const st = s.squad_times;
  if (!st || !st.available) para(st?.reason === "no_standards" ? "No squad consideration times are loaded for this club." : `Squad times need ${first}'s sex and year of birth on record.`);
  else {
    const gaps = (st.rows ?? []).slice().sort(byEvent).map(row => squadGap(row, st.own_level));
    if (!gaps.length) para("No swims on record to compare yet.");
    else {
      para(squadTimesTitle(first, st, gaps), 10.5, TEXT, true);
      // dot chart: x = % slower than Surrey CT, faster to the right
      const rowsC = gaps.filter(g => g.pctSlower != null);
      const pcts = Object.fromEntries((st.levels ?? []).map(l => [l.level, l.pct]));
      const lo = Math.ceil((Math.max(45, ...rowsC.map(g => g.pctSlower as number)) + 5) / 10) * 10;
      const rowH = 32, ch = rowsC.length * rowH + 50;
      need(ch + 20);
      const X = (p: number) => mL + (1 - p / lo) * W;
      const marks = [{ key: "Surrey CT", pct: 0 }, ...SQUAD_LEVELS.filter(l => pcts[l] != null).map(l => ({ key: l as string, pct: pcts[l] }))].sort((p, q) => p.pct - q.pct);
      const cy = y + 34;
      marks.forEach((m, i) => {
        const own = m.key === st.own_level, ct = m.pct === 0;
        font(7.5, own || ct, own ? RED : ct ? TEXT : DIM);
        doc.text(m.key, X(m.pct), y + 8 + (i % 3) * 9, { align: ct ? "right" : "center" });
      });
      rowsC.forEach((g, i) => {
        const ry = cy + i * rowH;
        font(8.5, true, TEXT);
        const lab = pdfSafe(`${g.row.event} ${g.row.course}  ${g.row.time}  (${fmtDate(g.row.date)})   `);
        doc.text(lab, mL, ry + 9);
        font(8.5, true, (g.gap ?? 1) <= 0 ? [46, 125, 50] : RED); doc.text(pdfSafe(gapText(g, st.own_level)), mL + doc.getTextWidth(lab) + 2, ry + 9);
        doc.setDrawColor(...RULE); doc.setLineWidth(3); doc.line(mL, ry + 20, pageW - mL, ry + 20);
        for (const m of marks) {
          const own = m.key === st.own_level, ct = m.pct === 0;
          doc.setDrawColor(...(own ? RED : ct ? TEXT : DIM)); doc.setLineWidth(own || ct ? 1.2 : 0.6);
          doc.setLineDashPattern(ct ? [] : [2, 2], 0); doc.line(X(m.pct), ry + 14, X(m.pct), ry + 26);
        }
        doc.setLineDashPattern([], 0);
        doc.setFillColor(...RED); doc.circle(X(Math.min(g.pctSlower as number, lo)), ry + 20, 3.5, "F");
      });
      font(7.5, false, DIM);
      for (let t = 0; t <= lo; t += 10) doc.text(`${t}%`, X(t), cy + rowsC.length * rowH + 6, { align: t === 0 ? "right" : t === lo ? "left" : "center" });
      y = cy + rowsC.length * rowH + 22;
      table([{ h: "Event", w: 24 }, { h: first, w: 12, right: true }, ...SQUAD_LEVELS.map(l => ({ h: l, w: 12, right: true })), { h: "Surrey CT", w: 14, right: true }],
        gaps.map(g => [`${g.row.event} ${g.row.course}`, g.row.time, ...SQUAD_LEVELS.map(l => fmtSecs(g.row.squads?.[l])), fmtSecs(g.row.ct_s)]));
      const missing = notRaced(st);
      para(`Squad times are the Surrey County Age Group Championships ${st.year} Consideration Time plus ${(st.levels ?? []).map(l => `${l.pct}% (${l.level})`).join(", ")}, for ${st.gender === "Male" ? "boys" : "girls"} aged ${st.age} on 31 December ${st.year}, rounded to the hundredth. SC swims are compared with SC times and LC with LC.${missing.length ? ` Not raced yet: ${missing.join(", ")}.` : ""}`, 8.5, DIM);
    }
  }

  // ---- 6. coach's monthly log (published only) ------------------------------------------------------
  const latest = logs[0];
  head("Coach's monthly log");
  if (!latest) para("No monthly log entries published yet.");
  else {
    para(`${monthLabelLong(latest.month)}${latest.coach_name ? ` · ${latest.coach_name}` : ""}`, 10, DIM);
    const fields: TextField[] = ["attendance_consistency", "effort_focus", "response_to_feedback", "goals_competition", "readiness_to_move_up", "next_focus", "parents_help"];
    fields.forEach((f, i) => {
      if (i === 1 && filledTech(latest.technique).length) {   // the form's order: question 1, technique, 3–8
        para("Technique", 10, RED, true);
        table([{ h: "Area", w: 24 }, { h: "Strengths", w: 38 }, { h: "Main thing to work on", w: 38 }],
          filledTech(latest.technique).map(t => [t.label, t.v.strengths || "-", t.v.work_on || "-"]));
      }
      const v = ((latest as unknown as Record<string, string | null>)[f] ?? "").trim();
      if (v) { para(FIELD_LABEL[f], 10, RED, true); para(v); }
    });
  }

  // ---- 7. coach feedback form (coaches, optional) ----------------------------------------------------
  if (opts.withForm) {
    doc.addPage(); y = topY;
    head("Coach feedback form");
    para(`Coach: ____________________   Squad: ${s.swimmer.squad ?? "________"}   Month: ____________`, 10);
    for (const q of QUESTIONS) {
      if (q.n === 9) { para(WELFARE_BANNER, 9.5, RED, true); }
      para(`${q.n}. ${fillPrompt(q.prompt, s.swimmer.first_name, s.swimmer.gender)}${q.coachOnly ? " (coaches only)" : ""}`, 10, TEXT, true);
      if (q.field === "technique") {
        table([{ h: "Area", w: 30 }, { h: "Strengths", w: 35 }, { h: "Main thing to work on", w: 35 }], TECH_AREAS.map(t => [t.label, "\n\n", ""]));
      } else {
        need(54);
        doc.setDrawColor(...RULE); doc.setLineWidth(0.5);
        for (let k = 0; k < 3; k++) { doc.line(mL, y + 16 + k * 16, pageW - mL, y + 16 + k * 16); }
        y += 58;
      }
    }
  }

  // ---- footer on every page ----------------------------------------------------------------------
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...RED); doc.setLineWidth(0.8); doc.line(mL, pageH - 34, pageW - mL, pageH - 34);
    font(8.5, true, RED); doc.text(clubName, mL, pageH - 20);
    font(8.5, false, DIM); doc.text(`Page ${p} of ${pages}`, pageW - mL, pageH - 20, { align: "right" });
  }

  const slug = pdfSafe(s.swimmer.full_name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const filename = `swimmer-results-${slug || "swimmer"}-${todayLocal().date}.pdf`;
  const file = new File([doc.output("blob")], filename, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: `${s.swimmer.full_name} - results` }); return; }
    catch (e) { if ((e as Error).name === "AbortError") return; console.error(e); }
  }
  doc.save(filename);
}
