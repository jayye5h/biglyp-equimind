import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { Link } from "react-router-dom";
import { ChevronDown, X, AlertTriangle, LayoutGrid, ArrowUp, ArrowDown, Download, Loader2 } from "lucide-react";

/** Early-signs dashboard for counsellors: score-band grid per area + student score table. */

export const BANDS = [
  { key: "0-20", lo: 0, hi: 20, row: "bg-rose-300/70", cell: "hover:bg-rose-300" },
  { key: "21-40", lo: 21, hi: 40, row: "bg-rose-100", cell: "hover:bg-rose-200" },
  { key: "41-60", lo: 41, hi: 60, row: "bg-orange-100", cell: "hover:bg-orange-200" },
  { key: "61-80", lo: 61, hi: 80, row: "bg-yellow-100", cell: "hover:bg-yellow-200" },
  { key: "81-100", lo: 81, hi: 100, row: "bg-emerald-100", cell: "hover:bg-emerald-200" },
];
const bandOf = (s) => BANDS.find((b) => s >= b.lo && s <= b.hi)?.key;
export const TIMELINES = [["all", "All time"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 3 months"]];
const LIVING_SHORT = { family: "At home", hostel: "Hostel / PG", alone: "Lives alone", relatives: "With relatives / friends" };
const fmt = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Check-in just before `c` (check-ins arrive newest first), for the trend arrows. */
const prevOf = (st, c) => (c ? st.checkins[st.checkins.indexOf(c) + 1] : undefined);

/** Small arrow with the points change since the previous check-in. */
const Trend = ({ now, before, date, testid }) => {
  if (now === undefined || before === undefined) return null;
  const d = now - before;
  const tip = `Was ${before} on ${fmt(date)} (${d > 0 ? "+" : ""}${d})`;
  if (Math.abs(d) < 3) return <span data-testid={testid} title={tip} className="ml-1 text-[10px] text-slate-400">=</span>;
  const up = d > 0;
  const I = up ? ArrowUp : ArrowDown;
  return (
    <span data-testid={testid} title={tip} className={`ml-1 inline-flex items-center text-[10px] font-semibold ${up ? "text-emerald-600" : "text-rose-600"}`}>
      <I className="h-3 w-3" />{Math.abs(d)}
    </span>
  );
};

/** Latest check-in within the timeline window (check-ins arrive newest first). */
const pick = (st, tl) => (tl === "all" ? st.checkins[0] : st.checkins.find((c) => Date.now() - new Date(c.date).getTime() <= Number(tl) * 864e5));

export const Select = ({ value, onChange, children, testid, label }) => (
  <label className="relative inline-flex items-center">
    <span className="sr-only">{label}</span>
    <select data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)}
      className="appearance-none h-10 rounded-xl bg-white border border-eq/10 pl-3.5 pr-8 text-xs sm:text-sm text-slate-700 outline-none focus:ring-2 focus:ring-eq cursor-pointer">
      {children}
    </select>
    <ChevronDown className="pointer-events-none absolute right-2.5 h-4 w-4 text-slate-400" />
  </label>
);

/** First filter + timeline, shown in the tab row. EquiMind: where the student lives. School: class & section. */
export const DashboardFilters = ({ data, own, f, setF }) => {
  if (!data) return null;
  const visible = own && data.programmes.some((p) => p.key === own)
    ? data.programmes.filter((p) => p.key === own)
    : data.programmes;
  const school = !(visible.length === 1 && visible[0].key === "equimind");
  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0" data-testid="dashboard-filters">
      {school ? (
        <Select testid="filter-class" label="Class & section" value={f.group} onChange={(v) => setF({ ...f, group: v, cell: null })}>
          {visible.map((p) => {
            const classes = [...new Set(data.students.filter((s) => s.programme === p.key).map((s) => s.program).filter(Boolean))].sort();
            const opts = (
              <>
                <option value={`p:${p.key}`}>All {p.name} classes</option>
                {classes.map((c) => <option key={c} value={`c:${p.key}:${c}`}>{c}</option>)}
              </>
            );
            return visible.length === 1 ? <Fragment key={p.key}>{opts}</Fragment> : <optgroup key={p.key} label={p.name}>{opts}</optgroup>;
          })}
        </Select>
      ) : (
        <Select testid="filter-living" label="Where the student lives" value={f.group} onChange={(v) => setF({ ...f, group: v, cell: null })}>
          <option value="p:equimind">All students</option>
          {visible[0].living_options.map(([k]) => <option key={k} value={`l:${k}`}>{LIVING_SHORT[k] || k}</option>)}
        </Select>
      )}
      <Select testid="filter-timeline" label="Timeline" value={f.tl} onChange={(v) => setF({ ...f, tl: v, tableTl: v, cell: null })}>
        {TIMELINES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </Select>
    </div>
  );
};

export const defaultFilters = (data, own) => {
  if (!data) return { group: "", tl: "all", tableTl: "all", cell: null };
  const first = data.programmes.find((p) => p.key === own) || data.programmes.find((p) => data.students.some((s) => s.programme === p.key && s.checkins.length)) || data.programmes[0];
  return { group: `p:${first.key}`, tl: "all", tableTl: "all", cell: null };
};

export const EarlySignsDashboard = ({ data, error, onRetry, f, setF }) => {
  const [hover, setHover] = useState(null);
  const view = useMemo(() => {
    if (!data || !f.group) return null;
    const [kind, a, ...rest] = f.group.split(":");
    const progKey = kind === "l" ? "equimind" : a;
    const prog = data.programmes.find((p) => p.key === progKey) || data.programmes[0];
    const inGroup = (s, c) => s.programme === prog.key && (kind !== "c" || s.program === rest.join(":")) && (kind !== "l" || c?.living === a);
    const gridRows = data.students.map((s) => ({ s, c: pick(s, f.tl) })).filter(({ s, c }) => c && inGroup(s, c));
    const counts = {};
    gridRows.forEach(({ s, c }) => prog.areas.forEach((ar) => {
      const b = bandOf(c.scores[ar.key]);
      if (b) (counts[`${b}|${ar.key}`] ||= []).push(s.id);
    }));
    const cellIds = f.cell ? new Set(counts[`${f.cell.band}|${f.cell.area}`] || []) : null;
    const tableRows = data.students
      .filter((s) => (cellIds ? cellIds.has(s.id) : true))
      .map((s) => ({ s, c: pick(s, f.tableTl) }))
      .filter(({ s, c }) => (c || cellIds) && inGroup(s, c || pick(s, f.tl)))
      .sort((x, y) => Math.min(...Object.values(x.c?.scores || { z: 101 })) - Math.min(...Object.values(y.c?.scores || { z: 101 })));
    const early = gridRows.filter(({ c }) => Object.values(c.scores).some((v) => v <= 40)).length;
    const groupLabel = kind === "l" ? (LIVING_SHORT[a] || a) : kind === "c" ? rest.join(":") : prog.key === "equimind" ? "All students" : `All ${prog.name} classes`;
    return { prog, counts, gridRows, tableRows, early, groupLabel };
  }, [data, f]);
  const [exporting, setExporting] = useState(false);

  if (!data) {
    if (error) {
      return (
        <div
          data-testid="dashboard-error"
          className="h-80 rounded-[2rem] bg-white border border-rose-200/70 flex flex-col items-center justify-center gap-3 px-6 text-center text-slate-600"
        >
          <AlertTriangle className="h-7 w-7 text-rose-500" />
          <p className="text-sm font-medium text-slate-700">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="h-9 px-4 rounded-xl bg-eq text-white text-xs font-medium hover:bg-eq-dark transition-colors"
            >
              Try again
            </button>
          )}
        </div>
      );
    }
    return (
      <div
        data-testid="dashboard-loader"
        className="h-80 rounded-[2rem] bg-white border border-eq/10 flex flex-col items-center justify-center gap-3 text-slate-500"
      >
        <Loader2 className="h-7 w-7 animate-spin text-eq" />
        <p className="text-sm font-medium text-slate-600">Loading dashboard data…</p>
      </div>
    );
  }
  if (!view) return null;
  const { prog, counts, gridRows, tableRows, early, groupLabel } = view;
  const areaName = (k) => prog.areas.find((x) => x.key === k)?.name;
  const tlLabel = (k) => TIMELINES.find(([x]) => x === k)?.[1];

  const exportXlsx = async () => {
    setExporting(true);
    try {
      const body = {
        programme_name: prog.name,
        filters: [groupLabel, `Grid: ${tlLabel(f.tl)}`, `Student list: ${tlLabel(f.tableTl)}`, ...(f.cell ? [`Only students who scored ${f.cell.band} in ${areaName(f.cell.area)}`] : [])],
        areas: prog.areas.map((x) => x.name),
        bands: BANDS.map((b) => ({ band: b.key, counts: prog.areas.map((x) => (counts[`${b.key}|${x.key}`] || []).length) })),
        students: tableRows.map(({ s, c }) => {
          const p = prevOf(s, c);
          return {
            name: s.name, klass: [s.program, s.year].filter(Boolean).join(" · "), sample: !!s.sample, date: c?.date || null,
            scores: prog.areas.map((x) => c?.scores[x.key] ?? null),
            changes: prog.areas.map((x) => (c && p && p.scores[x.key] !== undefined ? c.scores[x.key] - p.scores[x.key] : null)),
            flags: (s.flags || []).join("; "),
          };
        }),
        checked_in: gridRows.length, early,
      };
      const res = await api.post("/counsellor/dashboard/export", body, { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `early-signs-${prog.name.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.success("Spreadsheet downloaded", { description: `${body.students.length} students · ${body.filters[0]}` });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="early-signs-dashboard">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600">
        <span className="inline-flex items-center gap-2"><LayoutGrid className="h-4 w-4 text-eq" /> <b className="text-slate-900" data-testid="dash-checked-in">{gridRows.length}</b> {prog.name} {gridRows.length === 1 ? "student" : "students"} with a check-in</span>
        <span className="inline-flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-rose-500" /> <b className="text-rose-700" data-testid="dash-early-signs">{early}</b> showing early signs (an area at 40 or below)</span>
        <button data-testid="export-dashboard-btn" onClick={exportXlsx} disabled={exporting || !gridRows.length}
          className="sm:ml-auto h-10 px-4 rounded-xl bg-white border border-eq/20 text-sm font-medium text-slate-700 inline-flex items-center gap-2 hover:border-eq/50 disabled:opacity-50 transition-colors">
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 text-eq" />} Download spreadsheet
        </button>
      </div>

      {/* Score band grid */}
      <section className="rounded-[2rem] bg-white border border-eq/10 p-4 sm:p-6 overflow-x-auto" data-testid="band-grid">
        <table className="w-full border-collapse text-sm min-w-[720px]">
          <thead>
            <tr>
              <th className="text-left font-semibold text-slate-900 px-3 py-2 whitespace-nowrap">Score band</th>
              {prog.areas.map((ar) => <th key={ar.key} title={ar.name} className="font-semibold text-slate-900 px-2 py-2 text-center leading-tight">{prog.areas.length > 6 ? ar.short : ar.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {BANDS.map((b) => (
              <tr key={b.key}>
                <td className="px-3 py-2 text-slate-700 font-medium whitespace-nowrap">{b.key}</td>
                {prog.areas.map((ar) => {
                  const n = (counts[`${b.key}|${ar.key}`] || []).length;
                  const sel = f.cell?.band === b.key && f.cell?.area === ar.key;
                  return (
                    <td key={ar.key} className={`${b.row} p-0 text-center`}>
                      <button data-testid={`band-cell-${b.key}-${ar.key}`} disabled={!n}
                        onClick={() => setF({ ...f, cell: sel ? null : { band: b.key, area: ar.key }, tableTl: sel ? f.tableTl : f.tl })}
                        onMouseEnter={() => setHover(`${b.key}|${ar.key}`)} onMouseLeave={() => setHover(null)}
                        title={n ? `${n} ${n === 1 ? "student" : "students"} scored ${b.key} in ${ar.name}. Click to see them below.` : ""}
                        className={`w-full h-10 tabular-nums transition-colors ${n ? `${b.cell} cursor-pointer` : "cursor-default text-slate-400"} ${sel ? "ring-2 ring-slate-900 ring-inset font-bold text-lg text-slate-900" : hover === `${b.key}|${ar.key}` && n ? "text-slate-900" : "text-slate-700"}`}>
                        {n}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-slate-400">Number of students in each score band per area (higher score = doing better). Click a number to see those students below.</p>
      </section>

      {/* Student table */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-h-[2.5rem] flex items-center">
          {f.cell ? (
            <span data-testid="cell-filter-chip" className="inline-flex items-center gap-2 rounded-full bg-slate-900 text-white text-xs pl-3 pr-1.5 py-1.5">
              Scored {f.cell.band} in {areaName(f.cell.area)}
              <button data-testid="clear-cell-filter" onClick={() => setF({ ...f, cell: null })} className="h-5 w-5 grid place-items-center rounded-full hover:bg-white/20" aria-label="Clear filter"><X className="h-3 w-3" /></button>
            </span>
          ) : <span className="text-sm text-slate-500">Students sorted by their lowest area score</span>}
        </div>
        <Select testid="filter-table-timeline" label="Timeline for the student list" value={f.tableTl} onChange={(v) => setF({ ...f, tableTl: v })}>
          {TIMELINES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </div>
      <section className="rounded-[2rem] bg-white border border-eq/10 p-4 sm:p-6 overflow-x-auto" data-testid="student-score-table">
        {!tableRows.length ? <p className="py-10 text-center text-sm text-slate-500">No check-ins in this period.</p> : (
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-slate-900">
                <th className="text-left font-semibold px-3 py-3 min-w-[12rem]">Name</th>
                {prog.areas.map((ar) => <th key={ar.key} title={ar.name} className="font-semibold px-2 py-3 text-center leading-tight">{prog.areas.length > 6 ? ar.short : ar.name}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tableRows.map(({ s, c }) => { const p = prevOf(s, c); return (
                <tr key={s.id} data-testid={`score-row-${s.id}`} className="hover:bg-eq-bg/60">
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <Link to={`/counsellor/student/${s.id}`} className="font-medium text-slate-900 hover:text-eq-dark whitespace-nowrap">{s.name}</Link>
                      {s.sample && <span className="rounded-full bg-slate-100 text-slate-500 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide">Sample</span>}
                      {s.severity > 0 && <span data-testid={`flag-${s.id}`} title={s.flags.join(" · ")} className={`h-2 w-2 rounded-full ${s.severity > 1 ? "bg-rose-500" : "bg-amber-400"}`} />}
                    </div>
                    <div className="text-[11px] text-slate-400">{[s.program, c ? `checked in ${fmt(c.date)}` : "no check-in in this period"].filter(Boolean).join(" · ")}</div>
                  </td>
                  {prog.areas.map((ar) => {
                    const v = c?.scores[ar.key];
                    return (
                      <td key={ar.key} className={`px-2 py-3 text-center tabular-nums whitespace-nowrap ${v === undefined ? "text-slate-300" : v <= 40 ? "text-rose-600 font-semibold" : "text-slate-700"}`}>
                        {v ?? "—"}<Trend now={v} before={p?.scores[ar.key]} date={p?.date} testid={`trend-${s.id}-${ar.key}`} />
                      </td>
                    );
                  })}
                </tr>
              ); })}
            </tbody>
          </table>
        )}
        <p className="mt-3 text-xs text-slate-400"><span className="text-rose-600 font-semibold">Red</span> = 40 or below. Arrows show the change since the student&apos;s previous check-in (hover for the earlier score). A dot next to a name means other early signs too (low moods, high stress or missed check-ins). Hover the dot to see why.</p>
      </section>
    </div>
  );
};
