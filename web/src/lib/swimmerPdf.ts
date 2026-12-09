import { CATEGORY_LABEL, type FbEntry } from "./feedback";
import { pdfGroups, pdfSafe } from "./feedbackPdf";
import { PB_EVENTS, bestTimes, type ResultRow } from "./results";
import { fmtDate, isoAdd, todayLocal } from "./util";
import { fmtSessions, summarise } from "./attendance";
import type { AttRow } from "./swimmers";
import { VS_AGE_LABEL, fmt2, monthLabel, vsAverage, type SwimmerCompare } from "./measures";
import { STATUS_LABEL, scorePct, statusOf, type AwardIndex, type CritStatus } from "./awards";
import type { AreaRating, ReportSummary } from "./reportSummary";

// Swimmer report PDF — same layout as the current app's buildSwimmerPdf():
// 1. Attendance (30 / 90 days / all, then by month), 2. Personal best times
// (fastest on record per event and course), 3. Test sets (latest graded test set
// against the rest of the squad, the age group and the at-age benchmark),
// 4. Club Awards (Swim England Club Awards 1-6: completion per award, criteria
// for awards in progress), 5. Feedback: when the coach chose the AI parent summary,
// a one-page summary of every area (where the swimmer is, what's going well, what
// needs developing) replaces the raw notes; otherwise the notes grouped by stroke.

type RGB = [number, number, number];
interface Who { full_name: string; squad: string | null; date_of_birth: string | null; }

export async function buildSwimmerPdf(sw: Who, club: string, att: AttRow[], results: ResultRow[], feedback: FbEntry[], tests: SwimmerCompare[] = [], opts: { awards?: AwardIndex | null; swimmerId?: string; summary?: ReportSummary | null; sections?: Partial<Record<PdfSection, boolean>> } = {}) {
  const { awards = null, swimmerId, summary = null } = opts;
  // Sections the coach ticked (all when not given); numbered in order of what's included.
  const on = (k: PdfSection) => opts.sections?.[k] ?? true;
  let secNo = 0;
  const num = () => ++secNo;
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight();
  const mL = 40, W = pageW - mL * 2, topY = 50, bottomY = pageH - 48;
  const NAVY: RGB = [11, 37, 69], DIM: RGB = [91, 107, 127], TEXT: RGB = [26, 35, 50], RULE: RGB = [150, 162, 178], SHADE: RGB = [238, 243, 248], WHITE: RGB = [255, 255, 255];
  const lh = (pt: number) => pt * 1.35;
  const name = pdfSafe(sw.full_name || "Swimmer");
  const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  let y = 100;
  const need = (h: number) => { if (y + h > bottomY) { doc.addPage(); y = topY; } };
  const font = (size: number, bold: boolean, color: RGB = TEXT) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...color); };

  doc.setFillColor(...NAVY); doc.rect(0, 0, pageW, 74, "F");
  font(16, true, WHITE); doc.text(name, mL, 36);
  const bits = ["Swimmer report"];
  if (sw.squad) bits.push(pdfSafe(sw.squad));
  if (sw.date_of_birth) bits.push("Born " + sw.date_of_birth.slice(0, 4));
  bits.push(pdfSafe(club), today);
  font(9.5, false, WHITE); doc.text(bits.join("   ·   "), mL, 58);

  const sectionHead = (title: string, keep = 60) => {
    need(keep);
    doc.setDrawColor(...RULE); doc.setLineWidth(0.8); doc.line(mL, y, pageW - mL, y);
    y += 16; font(14.5, true, NAVY); doc.text(title, mL, y + 12); y += 28;
  };
  type Col = { h: string; w: number; align?: "right" };
  const table = (cols: Col[], rows: (string | number | null)[][]) => {
    const rowH = 18, x0 = mL;
    const head = () => {
      need(rowH * 2);
      doc.setFillColor(...NAVY); doc.rect(x0, y, W, rowH, "F");
      font(9, true, WHITE);
      let x = x0;
      for (const c of cols) { doc.text(c.h, c.align === "right" ? x + c.w - 6 : x + 6, y + 12.5, { align: c.align === "right" ? "right" : "left" }); x += c.w; }
      y += rowH;
    };
    head();
    let startY = y - rowH;
    rows.forEach((r, i) => {
      if (y + rowH > bottomY) { doc.addPage(); y = topY; head(); startY = y - rowH; }
      if (i % 2) { doc.setFillColor(...SHADE); doc.rect(x0, y, W, rowH, "F"); }
      let x = x0;
      r.forEach((v, j) => {
        const c = cols[j];
        font(9.5, j === 0, j === 0 ? NAVY : TEXT);
        doc.text(pdfSafe(v == null ? "" : String(v)), c.align === "right" ? x + c.w - 6 : x + 6, y + 12.5, { align: c.align === "right" ? "right" : "left" });
        x += c.w;
      });
      y += rowH;
    });
    doc.setDrawColor(...RULE); doc.setLineWidth(0.5); doc.rect(x0, startY, W, y - startY);
    y += 10;
  };
  const para = (text: string, o: { size?: number; bold?: boolean; color?: RGB; gap?: number } = {}) => {
    const { size = 10, bold = false, color = TEXT, gap = 0 } = o;
    y += gap; font(size, bold, color);
    for (const p of pdfSafe(text).split("\n")) {
      for (const t of (p.trim() ? doc.splitTextToSize(p, W) as string[] : [""])) { need(lh(size)); font(size, bold, color); doc.text(t, mL, y + size); y += lh(size); }
    }
  };

  // ---- Attendance ----
  if (on("attendance")) {
  sectionHead(`${num()}. Attendance`);
  const now = todayLocal().date;
  const since30 = isoAdd(now, -30), since90 = isoAdd(now, -90);
  // The one rule: hours (In = whole session, Partial = minutes attended) and
  // sessions attended (In 1, Partial = minutes ÷ session length). Excused not counted.
  type Col5 = Col;
  const cols5 = (first: string): Col5[] => [{ h: first, w: W * 0.32 }, { h: "Hours trained", w: W * 0.17, align: "right" }, { h: "Sessions attended", w: W * 0.19, align: "right" }, { h: "Sessions counted", w: W * 0.17, align: "right" }, { h: "Attendance", w: W * 0.15, align: "right" }];
  const row = (label: string, rows: AttRow[]) => { const t = summarise(rows); return [label, fmtSessions(t.hours), fmtSessions(t.attended), t.counted, t.pct == null ? "-" : t.pct + "%"]; };
  const in30 = att.filter(r => r.session_date >= since30), in90 = att.filter(r => r.session_date >= since90);
  table(cols5("Period"), [row("Last 30 days", in30), row("Last 90 days", in90), row("All records", att)]);
  if (att.length) {
    const byMonth: Record<string, AttRow[]> = {};
    for (const r of att) (byMonth[r.session_date.slice(0, 7)] ||= []).push(r);
    const months = Object.keys(byMonth).sort().reverse().slice(0, 12);
    para("By month (most recent first)", { size: 9, color: DIM, gap: 2 });
    y += 4;
    table(cols5("Month"), months.map(m => row(new Date(m + "-01T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }), byMonth[m])));
    const exc = summarise(att).excused;
    para(`Hours: a whole session for In, the minutes attended for Partial. Sessions: a partial counts as the part attended (minutes ÷ session length, from the timetable). Excused sessions${exc ? ` (${exc} on record)` : ""} are left out.`, { size: 8.5, color: DIM, gap: 2 });
  } else {
    para("No attendance has been recorded for this swimmer yet.", { color: DIM });
  }
  y += 8;
  }

  // ---- Personal best times ----
  if (on("pbs")) {
  sectionHead(`${num()}. Personal best times`, 150);
  const best = bestTimes(results);
  const cell = (ev: string, c: string, f: "t" | "d") => { const b = best[`${ev}|${c}`]; return b ? (f === "t" ? b.time : fmtDate(b.date)) : "-"; };
  table(
    [{ h: "Events", w: W * 0.24 }, { h: "SC", w: W * 0.17 }, { h: "SC date", w: W * 0.21 }, { h: "LC", w: W * 0.17 }, { h: "LC date", w: W * 0.21 }],
    PB_EVENTS.map(([label, ev]) => {
      const noLc = label === "100 IM" && !best[`${ev}|LC`];
      return [label, cell(ev, "SC", "t"), cell(ev, "SC", "d"), noLc ? "No event" : cell(ev, "LC", "t"), noLc ? "" : cell(ev, "LC", "d")];
    })
  );
  para("Fastest swim on record in each event and course.", { size: 8.5, color: DIM });
  y += 10;
  }

  // ---- Test sets ----
  if (on("tests")) {
  sectionHead(`${num()}. Test sets`, 150);
  if (!tests.length) {
    para("No graded test set on record.", { color: DIM });
  } else {
    for (const c of tests) {
      need(260);
      font(12, true, NAVY); doc.text(pdfSafe(`${c.code} - ${c.name}`), mL, y + 12); y += 20;
      para(`Latest: ${fmtDate(c.session_date)}  -  ${c.level_label ?? ""}${c.squad_name ? `  -  tested in ${c.squad_name}` : ""}  -  age ${c.age ?? "?"}`, { size: 9.5, color: DIM });
      y += 4;
      table(
        [{ h: "Reps completed", w: W * 0.2, align: "right" }, { h: "Set completed", w: W * 0.17 }, { h: "Points", w: W * 0.13, align: "right" }, { h: "Vs age level", w: W * 0.2 }, { h: "Pts per age yr", w: W * 0.15, align: "right" }, { h: "Benchmark", w: W * 0.15, align: "right" }],
        [[`${c.value}/${c.max_reps ?? "?"}`, c.set_completed ? "Yes" : "No", c.points ?? "-", c.vs_age ? VS_AGE_LABEL[c.vs_age] : "-", fmt2(c.points_per_age), fmt2(c.benchmark)]]
      );
      para(`Compared with others tested in ${monthLabel(c.month)} (points per age year)`, { size: 10.5, bold: true, color: NAVY, gap: 2 });
      y += 4;
      const sq = vsAverage(c.points_per_age, c.squad_avg_ppa), ag = vsAverage(c.points_per_age, c.age_avg_ppa), bm = vsAverage(c.points_per_age, c.benchmark, 2, "on the benchmark");
      table(
        [{ h: "Compared with", w: W * 0.36 }, { h: "Swimmers", w: W * 0.13, align: "right" }, { h: "Pts per age yr", w: W * 0.17, align: "right" }, { h: "Avg points", w: W * 0.14, align: "right" }, { h: "Difference", w: W * 0.2, align: "right" }],
        [
          [`Rest of ${c.squad_name ?? "squad"}`, c.squad_n, c.squad_avg_ppa != null ? fmt2(c.squad_avg_ppa) : (c.squad_n ? "fewer than 3" : "-"), c.squad_avg_points ?? "-", c.squad_avg_ppa != null ? sq.text : "-"],
          [`Age ${c.age ?? "?"} (all squads)`, c.age_n, c.age_avg_ppa != null ? fmt2(c.age_avg_ppa) : (c.age_n ? "fewer than 3" : "-"), c.age_avg_points ?? "-", c.age_avg_ppa != null ? ag.text : "-"],
          ["At-age benchmark", "", fmt2(c.benchmark), "", bm.text]
        ]
      );
      if (c.squads.length) {
        para(`Squads tested in ${monthLabel(c.month)} (information only, name order)`, { size: 10.5, bold: true, color: NAVY, gap: 2 });
        y += 4;
        table(
          [{ h: "Squad", w: W * 0.4 }, { h: "Swimmers", w: W * 0.2, align: "right" }, { h: "Avg pts per age yr", w: W * 0.22, align: "right" }, { h: "Avg points", w: W * 0.18, align: "right" }],
          c.squads.map(g => [g.own ? `${g.name} (rest of squad)` : g.name, g.n, g.avg_ppa == null ? "fewer than 3" : fmt2(g.avg_ppa), g.avg_points ?? "-"])
        );
      }
      // Bars: this swimmer, squad, age group, benchmark (same scale).
      const bars: [string, number | null, RGB][] = [
        ["This swimmer", c.points_per_age, c.vs_age === "above" ? [15, 122, 62] : c.vs_age === "at" ? [42, 120, 214] : [138, 164, 194]],
        [`Rest of ${c.squad_name ?? "squad"}`, c.squad_n ? c.squad_avg_ppa : null, [185, 199, 216]],
        ...c.squads.filter(g => !g.own).map(g => [g.name, g.avg_ppa, [163, 179, 199]] as [string, number | null, RGB]),
        [`Age ${c.age ?? "?"} average`, c.age_n ? c.age_avg_ppa : null, [214, 222, 232]],
        ["At-age benchmark", c.benchmark, NAVY]
      ];
      const shown = bars.filter(b => b[1] != null) as [string, number, RGB][];
      const max = Math.max(...shown.map(b => b[1]), 0.01);
      const labelW = 130, barW = W - labelW - 50, bh = 14;
      need(shown.length * (bh + 6) + 10);
      for (const [label, v, col] of shown) {
        font(9, false, TEXT); doc.text(pdfSafe(label), mL, y + 10.5);
        doc.setFillColor(...col); doc.rect(mL + labelW, y, Math.max(1, (v / max) * barW), bh, "F");
        font(9, true, NAVY); doc.text(fmt2(v), mL + labelW + (v / max) * barW + 5, y + 10.5);
        y += bh + 6;
      }
      y += 4;
      if (c.history.length > 1) {
        para("Test history", { size: 10.5, bold: true, color: NAVY, gap: 4 });
        y += 4;
        table(
          [{ h: "Date", w: W * 0.2 }, { h: "Level", w: W * 0.3 }, { h: "Age", w: W * 0.1, align: "right" }, { h: "Reps", w: W * 0.13, align: "right" }, { h: "Points", w: W * 0.12, align: "right" }, { h: "Pts per age yr", w: W * 0.15, align: "right" }],
          [...c.history].reverse().map(h => [fmtDate(h.date), h.level ?? "-", h.age ?? "-", `${h.value}/${h.max_reps ?? "?"}`, h.points ?? "-", fmt2(h.ppa)])
        );
      }
      para("Points per age year = level x reps completed / age. Points = reps x 1 (below age level), 2 (at) or 3 (above). Averages leave this swimmer out and use each swimmer's latest test in the same month.", { size: 8.5, color: DIM });
      y += 10;
    }
  }
  y += 8;
  }

  // ---- Club Awards ----
  // Left out when the awards couldn't be loaded (no club, no access, or the database
  // hasn't had the Club Awards update), so the report still prints.
  if (on("awards") && awards && swimmerId) {
    sectionHead(`${num()}. Club Awards`, 150);
    const hex = (h: string): RGB => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); const n = m ? parseInt(m[1], 16) : 0x0b2545; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const ST_COL: Record<CritStatus, RGB> = { none: [214, 222, 232], red: [214, 64, 64], amber: [232, 160, 32], green: [15, 150, 80], done: [15, 122, 62] };
    const levels = awards.ref.levels;
    const anyProgress = levels.some(l => awards.active(swimmerId, l.award) || awards.awardPct(swimmerId, l.award) > 0);
    if (!anyProgress) {
      para("No Club Awards progress on record.", { color: DIM });
    } else {
      // Summary: one row per award with a completion bar in the award colour.
      const rowH = 22, numW = 22, titleW = W * 0.34, statusW = W * 0.27, pctW = 40;
      const barX = mL + numW + titleW + statusW, barW = W - numW - titleW - statusW - pctW - 8;
      need(rowH * 2);
      doc.setFillColor(...NAVY); doc.rect(mL, y, W, 18, "F");
      font(9, true, WHITE);
      doc.text("Award", mL + 6, y + 12.5); doc.text("Status", mL + numW + titleW + 6, y + 12.5); doc.text("Completion", barX, y + 12.5);
      y += 18;
      const top = y;
      levels.forEach((l, i) => {
        need(rowH);
        if (i % 2) { doc.setFillColor(...SHADE); doc.rect(mL, y, W, rowH, "F"); }
        const col = hex(l.colour), pct = awards.awardPct(swimmerId, l.award);
        const list = awards.ref.byAward.get(l.award) ?? [];
        const done = list.filter(o => awards.score(swimmerId, o.outcome_id) === 5).length;
        const act = awards.activation(swimmerId, l.award);
        doc.setFillColor(...col); doc.circle(mL + 13, y + rowH / 2, 8, "F");
        font(9, true, WHITE); doc.text(String(l.award), mL + 13, y + rowH / 2 + 3.2, { align: "center" });
        font(9.5, true, NAVY); doc.text(pdfSafe(l.title), mL + numW + 6, y + 14.5);
        const status = act?.achieved_on ? `Achieved ${fmtDate(act.achieved_on)}` : act ? `Active - ${done}/${list.length} criteria complete` : pct > 0 ? "Not active" : "Not started";
        font(9, false, act?.achieved_on ? [15, 122, 62] : TEXT); doc.text(pdfSafe(status), mL + numW + titleW + 6, y + 14.5);
        doc.setFillColor(...SHADE); doc.setDrawColor(...RULE); doc.setLineWidth(0.4); doc.rect(barX, y + 7, barW, 8, "FD");
        if (pct > 0) { doc.setFillColor(...col); doc.rect(barX, y + 7, (pct / 100) * barW, 8, "F"); }
        font(9.5, true, NAVY); doc.text(`${pct}%`, mL + W - 6, y + 14.5, { align: "right" });
        y += rowH;
      });
      doc.setDrawColor(...RULE); doc.setLineWidth(0.5); doc.rect(mL, top - 18, W, y - top + 18);
      y += 10;
      const got = levels.filter(l => awards.achieved(swimmerId, l.award)).map(l => l.title);
      if (got.length) para(`Awards achieved: ${got.join(", ")}.`, { size: 9.5, bold: true, color: NAVY });

      // Criteria for each award that is active and not yet complete, or partly marked.
      const inProgress = levels.filter(l => !awards.achieved(swimmerId, l.award) && (awards.active(swimmerId, l.award) || awards.awardPct(swimmerId, l.award) > 0));
      for (const l of inProgress) {
        const list = awards.ref.byAward.get(l.award) ?? [];
        need(60);
        y += 6;
        const col = hex(l.colour);
        doc.setFillColor(...col); doc.rect(mL, y + 2, 4, 14, "F");
        font(11.5, true, NAVY); doc.text(pdfSafe(`${l.title} - criteria`), mL + 10, y + 13); y += 22;
        list.forEach((o, i) => {
          const pct = scorePct(awards.score(swimmerId, o.outcome_id));
          const st = statusOf(pct);
          font(9.5, false, TEXT);
          const lines = doc.splitTextToSize(pdfSafe(o.outcome), W - 130 - 44) as string[];
          const h = Math.max(18, lines.length * lh(9.5) + 6);
          need(h);
          if (i % 2) { doc.setFillColor(...SHADE); doc.rect(mL, y, W, h, "F"); }
          doc.setFillColor(...ST_COL[st]); doc.circle(mL + 9, y + 9, 5, "F");
          if (st === "done") { doc.setDrawColor(...WHITE); doc.setLineWidth(1.2); doc.line(mL + 6.5, y + 9, mL + 8.5, y + 11); doc.line(mL + 8.5, y + 11, mL + 12, y + 6.5); }
          font(8.5, true, DIM); doc.text(pdfSafe(`${o.award}.${o.outcome_no} ${o.area}`).slice(0, 26), mL + 20, y + 12);
          font(9.5, false, TEXT); lines.forEach((t, k) => doc.text(t, mL + 130, y + 12 + k * lh(9.5)));
          font(9.5, true, NAVY); doc.text(pct == null ? "-" : `${pct}%`, mL + W - 6, y + 12, { align: "right" });
          y += h;
        });
        y += 6;
      }
      // Key
      need(30);
      y += 4;
      let kx = mL;
      for (const s of ["none", "red", "amber", "green", "done"] as CritStatus[]) {
        doc.setFillColor(...ST_COL[s]); doc.circle(kx + 4, y + 6, 4, "F");
        font(8, false, DIM); const t = STATUS_LABEL[s]; doc.text(t, kx + 11, y + 9);
        kx += 11 + doc.getTextWidth(t) + 14;
      }
      y += 16;
      para("Each award's completion is the average of its criteria, each marked 20-100%; unmarked criteria count as 0. An award is achieved when every criterion is complete.", { size: 8.5, color: DIM });
    }
    y += 10;
  }

  // ---- Feedback ----
  if (on("feedback")) {
  sectionHead(summary ? `${num()}. Feedback summary` : `${num()}. Feedback`, 150);
  if (summary) {
    const RATE: Record<AreaRating, { fill: RGB; text: RGB }> = {
      "Focus next": { fill: [253, 236, 214], text: [160, 82, 0] },
      Developing: { fill: [222, 235, 252], text: [30, 90, 170] },
      Strength: { fill: [215, 242, 225], text: [15, 122, 62] }
    };
    if (summary.headline.trim()) { para(summary.headline, { size: 10.5 }); y += 8; }

    // What to work on next: a shaded box so parents see it first.
    const pr = summary.priorities.map(p => p.trim()).filter(Boolean);
    if (pr.length) {
      font(10, false, TEXT);
      const wrapped = pr.map((p, i) => doc.splitTextToSize(pdfSafe(`${i + 1}.  ${p}`), W - 28) as string[]);
      const h = 30 + wrapped.reduce((t, l) => t + l.length * lh(10) + 3, 0);
      need(h + 6);
      doc.setFillColor(...RATE["Focus next"].fill); doc.rect(mL, y, W, h, "F");
      doc.setFillColor(...RATE["Focus next"].text); doc.rect(mL, y, 4, h, "F");
      font(11, true, RATE["Focus next"].text); doc.text("What to work on next", mL + 14, y + 18);
      let yy = y + 32;
      for (const l of wrapped) { font(10, false, TEXT); l.forEach(t => { doc.text(t, mL + 14, yy + 7); yy += lh(10); }); yy += 3; }
      y += h + 12;
    }

    // Every area: name and where they are, going well, next step.
    if (summary.areas.length) {
      const c1 = W * 0.24, c2 = W * 0.38, c3 = W - c1 - c2, pad = 6, hdr = 18;
      const head = () => {
        doc.setFillColor(...NAVY); doc.rect(mL, y, W, hdr, "F");
        font(9, true, WHITE);
        doc.text("Area", mL + pad, y + 12.5); doc.text("Going well", mL + c1 + pad, y + 12.5); doc.text("To develop next", mL + c1 + c2 + pad, y + 12.5);
        y += hdr;
      };
      need(hdr + 40); head();
      summary.areas.forEach((a, i) => {
        font(9.5, false, TEXT);
        const gw = doc.splitTextToSize(pdfSafe(a.going_well || "-"), c2 - pad * 2) as string[];
        const ns = doc.splitTextToSize(pdfSafe(a.next_step || "-"), c3 - pad * 2) as string[];
        const h = Math.max(38, Math.max(gw.length, ns.length) * lh(9.5) + 14);
        if (y + h > bottomY) { doc.addPage(); y = topY; head(); }
        if (i % 2) { doc.setFillColor(...SHADE); doc.rect(mL, y, W, h, "F"); }
        const r = RATE[a.rating] ?? RATE.Developing;
        font(10, true, NAVY); doc.text(pdfSafe(a.area).slice(0, 24), mL + pad, y + 14);
        font(8, true, r.text);
        const pw = doc.getTextWidth(a.rating) + 12;
        doc.setFillColor(...r.fill); doc.roundedRect(mL + pad, y + 20, pw, 12, 6, 6, "F");
        doc.text(a.rating, mL + pad + 6, y + 28.5);
        font(9.5, false, TEXT); gw.forEach((t, k) => doc.text(t, mL + c1 + pad, y + 14 + k * lh(9.5)));
        font(9.5, false, TEXT); ns.forEach((t, k) => doc.text(t, mL + c1 + c2 + pad, y + 14 + k * lh(9.5)));
        doc.setDrawColor(...RULE); doc.setLineWidth(0.3); doc.line(mL, y + h, mL + W, y + h);
        y += h;
      });
      y += 8;
      // Key
      need(20);
      let kx = mL;
      for (const [k, d] of [["Strength", "consistently good"], ["Developing", "improving, not yet secure"], ["Focus next", "needs the most work"]] as [AreaRating, string][]) {
        font(8, true, RATE[k].text); const pw = doc.getTextWidth(k) + 12;
        doc.setFillColor(...RATE[k].fill); doc.roundedRect(kx, y, pw, 12, 6, 6, "F"); doc.text(k, kx + 6, y + 8.5);
        font(8, false, DIM); doc.text(d, kx + pw + 5, y + 8.5);
        kx += pw + 5 + doc.getTextWidth(d) + 16;
      }
      y += 22;
    }
    if (summary.help_at_home.trim()) {
      para("How you can help", { size: 11, bold: true, color: NAVY, gap: 4 });
      para(summary.help_at_home, { gap: 2 });
    }
    para(`Summarised with AI from ${feedback.length} coach feedback note${feedback.length === 1 ? "" : "s"} and checked by the coach.`, { size: 8.5, color: DIM, gap: 8 });
  } else if (!feedback.length) {
    para("No feedback on record.", { color: DIM });
  } else {
    for (const g of pdfGroups(feedback)) {
      need(70);
      font(12, true, NAVY); doc.text(pdfSafe(CATEGORY_LABEL[g.category] || g.category), mL, y + 12); y += 22;
      for (const r of g.rows) {
        need(40);
        const date = r.session_date ? fmtDate(r.session_date) : "No date";
        para(r.status ? `${date}  -  ${r.status}` : date, { size: 10.5, bold: true, color: NAVY });
        if (r.criterion) para(r.criterion, { bold: true, gap: 2 });
        const obs = r.observation || r.note || "";
        if (obs) { para("Observation", { size: 8.5, color: DIM, gap: 4 }); para(obs); }
        if (r.remedial_action) { para("Remedial action", { size: 8.5, color: DIM, gap: 4 }); para(r.remedial_action); }
        if (r.note && r.observation) { para("Additional notes", { size: 8.5, color: DIM, gap: 4 }); para(r.note); }
        y += 10;
      }
      y += 4;
    }
  }
  }

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); font(8, false, DIM);
    doc.text(`${name}  ·  Swimmer report`, mL, pageH - 24);
    doc.text(`Page ${i} of ${n}`, pageW - mL, pageH - 24, { align: "right" });
  }
  return doc;
}

export type PdfSection = "attendance" | "pbs" | "tests" | "awards" | "feedback";
export const PDF_SECTIONS: { key: PdfSection; label: string }[] = [
  { key: "attendance", label: "Attendance" },
  { key: "pbs", label: "Personal best times" },
  { key: "tests", label: "Test sets" },
  { key: "awards", label: "Club Awards" },
  { key: "feedback", label: "Feedback" }
];

export async function shareSwimmerPdf(sw: Who & { id?: string }, club: string, data: { attendance: AttRow[]; results: ResultRow[]; feedback: FbEntry[]; tests?: SwimmerCompare[]; awards?: AwardIndex | null }, summary: ReportSummary | null = null, sections?: Partial<Record<PdfSection, boolean>>) {
  const doc = await buildSwimmerPdf(sw, club, data.attendance, data.results, data.feedback, data.tests ?? [], { awards: data.awards ?? null, swimmerId: sw.id, summary, sections });
  const slug = pdfSafe(sw.full_name || "swimmer").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const filename = `swimmer-report-${slug || "swimmer"}-${todayLocal().date}.pdf`;
  const file = new File([doc.output("blob")], filename, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: `${sw.full_name} - swimmer report` }); return; }
    catch (e) { if ((e as Error).name === "AbortError") return; console.error(e); }
  }
  doc.save(filename);
}
