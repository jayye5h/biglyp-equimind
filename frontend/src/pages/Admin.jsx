import { useEffect, useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, Cell } from "recharts";
import { Link } from "react-router-dom";
import { Search, Lock, Clock, FileText, ArrowRight, Zap, User, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { AppHeader } from "@/components/Shell";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { api, AREA_COLORS, errMsg } from "@/lib/api";
import { MediaManager } from "@/components/admin/MediaManager";
import { GamesLibrary } from "@/components/admin/GamesLibrary";
import { NotificationsManager } from "@/components/admin/NotificationsManager";

const Stat = ({ label, value, testid }) => (
  <div data-testid={testid} className="rounded-2xl bg-white border border-eq/10 p-5"><div className="text-xs font-mono uppercase text-slate-400">{label}</div><div className="mt-2 font-serif text-3xl font-bold text-slate-900">{value}</div></div>
);

const Overview = ({ prog }) => {
  const [s, setS] = useState(null);
  useEffect(() => {
    setS(null);
    api.get(`/admin/stats?programme=${prog}`).then((r) => setS(r.data));
  }, [prog]);
  if (!s) return <div className="h-60 rounded-2xl bg-white/60 animate-pulse" />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat testid="stat-checkins" label="Check-ins" value={s.suppressed ? "—" : s.total_checkins} />
        <Stat testid="stat-students" label="Students" value={s.suppressed ? "—" : s.students} />
        <Stat testid="stat-avg-overall" label="Avg overall" value={s.suppressed ? "—" : s.avg_overall} />
        <Stat testid="stat-counsellor-path" label="Counsellor path" value={s.suppressed ? "—" : s.path_split.counsellor} />
      </div>
      {s.suppressed ? (
        <div data-testid="cohort-suppressed" className="rounded-2xl bg-white border border-dashed border-eq/30 p-8 flex gap-4"><Lock className="h-5 w-5 text-eq shrink-0" />
          <p className="text-slate-600">Aggregate numbers appear only when at least {s.min_cohort} students have checked in, so no individual can be identified. No identified student responses are ever shown here.</p></div>
      ) : (
        <div className="rounded-2xl bg-white border border-eq/10 p-6">
          <h3 className="font-serif text-xl font-semibold">Average area scores (latest check-in per student, anonymous)</h3>
          <div className="h-72 mt-4" data-testid="admin-area-chart">
            <ResponsiveContainer><BarChart data={s.areas}><XAxis dataKey="short" fontSize={11} /><YAxis domain={[0, 100]} fontSize={11} width={28} /><Tooltip />
              <Bar dataKey="avg" radius={[8, 8, 0, 0]}>{s.areas.map((a) => <Cell key={a.key} fill={AREA_COLORS[a.key]} />)}</Bar></BarChart></ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};

const QuestionBank = ({ prog }) => {
  const [data, setData] = useState(null);
  const [area, setArea] = useState("all");
  const [q, setQ] = useState("");
  useEffect(() => {
    setData(null);
    api.get(`/admin/items?programme=${prog}`).then((r) => setData(r.data));
  }, [prog]);
  const rows = useMemo(() => (data ? data.items.filter((i) => (area === "all" || i.area === area) && i.text.toLowerCase().includes(q.toLowerCase())) : []), [data, area, q]);
  if (!data) return <div className="h-60 rounded-2xl bg-white/60 animate-pulse" />;
  const sub = Object.fromEntries(data.subthemes.map((s) => [s.key, s.name]));
  return (
    <div className="rounded-2xl bg-white border border-eq/10 p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1"><Search className="h-4 w-4 absolute left-3 top-3 text-slate-400" /><input data-testid="item-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items…" className="w-full h-10 pl-9 pr-3 rounded-xl bg-eq-bg outline-none focus:ring-2 focus:ring-eq" /></div>
        <select data-testid="item-area-filter" value={area} onChange={(e) => setArea(e.target.value)} className="h-10 px-3 rounded-xl bg-eq-bg outline-none">
          <option value="all">All areas</option>{data.areas.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
        </select>
      </div>
      <p data-testid="item-count" className="mt-4 text-xs font-mono text-slate-500">{rows.length} of {data.items.length} items · one item drawn per sub-theme ({data.subthemes.length} per check-in)</p>
      <div className="mt-3 max-h-[560px] overflow-y-auto divide-y divide-slate-100">
        {rows.map((i) => (
          <div key={i.id} data-testid={`item-row-${i.id}`} className="py-3 flex gap-4"><span className="font-mono text-xs w-14 shrink-0 pt-0.5" style={{ color: AREA_COLORS[i.area] }}>{i.id}</span>
            <div><div className="text-sm text-slate-800">{i.text}</div><div className="text-xs text-slate-400 mt-0.5">{sub[i.subtheme]}</div></div></div>
        ))}
      </div>
    </div>
  );
};

const Library = ({ prog }) => {
  const [acts, setActs] = useState(null);
  useEffect(() => {
    setActs(null);
    api.get(`/admin/activities?programme=${prog}`).then((r) => setActs(r.data));
  }, [prog]);
  if (!acts) return <div className="h-60 rounded-2xl bg-white/60 animate-pulse" />;
  return (
    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
      {acts.map((a, i) => (
        <div key={`${a.area}-${a.id}`} data-testid={`activity-card-${i}`} className="rounded-2xl bg-white border border-eq/10 p-5">
          <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: AREA_COLORS[a.area] }}>{a.area_name}</span>
          <h4 className="mt-1.5 font-semibold text-slate-800">{a.name}</h4>
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1"><Clock className="h-3 w-3" /> {a.time}</p>
          <p className="text-sm text-slate-600 mt-3">{a.when}</p>
        </div>
      ))}
    </div>
  );
};

const DEMO_PROFILES = [
  { prog: "equimind",   uid: "stu-rohan",  name: "Rohan Verma",   detail: "MBA · 1st year · EquiMind",        accent: "#0ea5e9", home: "/equimind" },
  { prog: "mindmellow", uid: "mm-diya",    name: "Diya Nair",     detail: "Class 11 · Commerce · MindMellow", accent: "#a78bfa", home: "/mindmellow" },
  { prog: "mindedge",   uid: "me-arjun",   name: "Arjun Mehta",   detail: "Grade 9 · Section B · MindEdge",   accent: "#2a9d8f", home: "/mindedge" },
  { prog: "focusedge",  uid: "fe-aarav",   name: "Aarav Sharma",  detail: "Grade 7 · Section B · FocusEdge",  accent: "#5a5fc8", home: "/focusedge" },
];

const STATES = [
  { key: "fresh",  label: "Fresh profile",             desc: "No progress — just the assessment" },
  { key: "day7",   label: "7-day feedback",             desc: "7 days logged, Day 8 pending" },
  { key: "day14",  label: "14-day complete",            desc: "All 14 days done, journey finished" },
  { key: "day15",  label: "15th day (next-step popup)", desc: "14 days done, 15 days elapsed — popup shows" },
];

const DemoProfileCard = ({ uid, name, detail, accent, home }) => {
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState(null);

  const seed = async (state) => {
    setBusy(state);
    setDone(null);
    try {
      const res = await api.post("/admin/seed-profile", { uid, state });
      if (res.data.needs_assessment) {
        toast.error("No report found", { description: "This student has no assessment yet. Run the app seed first." });
      } else {
        setDone(state);
        toast.success(`Profile set to "${STATES.find((s) => s.key === state)?.label}"`, {
          description: `${name} is ready. Log in as this student to see the state.`,
        });
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div data-testid={`demo-profile-card-${uid}`} className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
      <div className="px-5 pt-5 pb-4 flex items-center gap-3" style={{ borderBottom: `2px solid ${accent}20` }}>
        <span className="h-10 w-10 rounded-full grid place-items-center text-white text-sm font-bold shrink-0"
          style={{ background: accent }}>{name[0]}</span>
        <div>
          <p className="font-semibold text-slate-900">{name}</p>
          <p className="text-xs text-slate-500">{detail}</p>
        </div>
        <Link to={home} data-testid={`demo-login-link-${uid}`}
          className="ml-auto text-xs font-medium inline-flex items-center gap-1 px-3 py-1.5 rounded-full border transition-colors hover:bg-slate-50"
          style={{ color: accent, borderColor: `${accent}40` }}>
          <User className="h-3 w-3" /> View app
        </Link>
      </div>
      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {STATES.map(({ key, label, desc }) => {
          const active = done === key;
          const loading = busy === key;
          return (
            <button key={key} data-testid={`seed-btn-${uid}-${key}`}
              onClick={() => seed(key)}
              disabled={busy !== null}
              className={`group w-full text-left rounded-xl border px-4 py-3 transition-all disabled:opacity-50
                ${active ? "border-green-400 bg-green-50" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"}`}>
              <div className="flex items-center gap-2">
                {active
                  ? <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                  : <Zap className="h-4 w-4 shrink-0 transition-colors" style={{ color: busy === null ? accent : "#cbd5e1" }} />}
                <span className={`text-sm font-semibold ${active ? "text-green-700" : "text-slate-800"}`}>
                  {loading ? "Setting…" : label}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 pl-6">{desc}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const DemoProfiles = () => (
  <div className="space-y-5">
    <div className="rounded-2xl bg-amber-50 border border-amber-200 px-5 py-4 text-sm text-amber-800">
      <strong>Demo tool — admin only.</strong> These buttons reset one demo student per product to a specific journey state. Use them to prepare the app for stakeholder demos or QA walkthroughs. After setting a state, click <em>View app</em> and log in as that student.
    </div>
    <div className="grid md:grid-cols-2 gap-5">
      {DEMO_PROFILES.map((p) => <DemoProfileCard key={p.uid} {...p} />)}
    </div>
  </div>
);

const PROGS = [["equimind", "EquiMind", "University (UG / PG)"], ["mindmellow", "MindMellow", "Grades 11–12"], ["mindedge", "MindEdge", "Grades 9–10"], ["focusedge", "FocusEdge", "Grades 6–8 · focus"]];

export default function Admin() {
  const [prog, setProg] = useState(() => localStorage.getItem("eq_admin_prog") || "equimind");
  useEffect(() => { localStorage.setItem("eq_admin_prog", prog); }, [prog]);
  const pName = PROGS.find((p) => p[0] === prog)[1];
  return (
    <div data-testid="admin-page" className="min-h-screen">
      <AppHeader />
      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-10">
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-eq">Platform admin</p>
        <h1 className="mt-2 font-serif text-4xl font-bold text-slate-900">Content &amp; <em className="text-eq">cohort view</em></h1>
        <div data-testid="admin-programme-switch" role="radiogroup" aria-label="Programme" className="mt-6 inline-flex rounded-2xl bg-white border border-eq/15 p-1">
          {PROGS.map(([k, n, d]) => (
            <button key={k} data-testid={`admin-prog-${k}`} role="radio" aria-checked={prog === k} onClick={() => setProg(k)}
              className={`rounded-xl px-4 py-2 text-left transition-colors ${prog === k ? "bg-eq text-white" : "text-slate-600 hover:bg-eq-soft"}`}>
              <span className="block text-sm font-semibold">{n}</span><span className={`block text-[11px] ${prog === k ? "text-white/80" : "text-slate-400"}`}>{d}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">Overview, Question bank, Activities and the Product Document follow this switch. Games and Notifications are shared; Media has a separate FocusEdge library; FocusEdge also has its own exercises, reads and game set.</p>
        <Link to={`/admin/product-doc?programme=${prog}`} data-testid="product-doc-link" className="mt-6 flex items-center gap-4 rounded-2xl bg-white border border-eq/15 p-4 sm:p-5 hover:border-eq/40 hover:shadow-sm transition">
          <span className="h-11 w-11 rounded-xl bg-eq-soft text-eq-dark grid place-items-center shrink-0"><FileText className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900">{pName} Product Document</span>
            <span className="block text-xs text-slate-500">Theory, full question bank, scoring rules, report structure, activities, games, notifications and features. Always up to date.</span>
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-sm font-semibold text-eq-dark">Open <ArrowRight className="h-4 w-4" /></span>
        </Link>
        <Tabs defaultValue="overview" className="mt-8">
          <TabsList className="bg-white border border-eq/10 rounded-3xl sm:rounded-full p-1 h-auto flex flex-wrap justify-start max-w-full">
            <TabsTrigger data-testid="admin-tab-overview" value="overview" className="rounded-full data-[state=active]:bg-eq data-[state=active]:text-white px-4">Overview</TabsTrigger>
            <TabsTrigger data-testid="admin-tab-items" value="items" className="rounded-full data-[state=active]:bg-eq data-[state=active]:text-white px-4">Question bank</TabsTrigger>
            <TabsTrigger data-testid="admin-tab-activities" value="activities" className="rounded-full data-[state=active]:bg-eq data-[state=active]:text-white px-4">Activities</TabsTrigger>
            <TabsTrigger data-testid="admin-tab-media" value="media" className="rounded-full data-[state=active]:bg-eq data-[state=active]:text-white px-4">Media</TabsTrigger>
            <TabsTrigger data-testid="admin-tab-games" value="games" className="rounded-full data-[state=active]:bg-eq data-[state=active]:text-white px-4">Games</TabsTrigger>
            <TabsTrigger data-testid="admin-tab-notifications" value="notifications" className="rounded-full data-[state=active]:bg-eq data-[state=active]:text-white px-4">Notifications</TabsTrigger>
            <TabsTrigger data-testid="admin-tab-demo" value="demo" className="rounded-full data-[state=active]:bg-eq data-[state=active]:text-white px-4">Demo profiles</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="mt-6"><Overview prog={prog} /></TabsContent>
          <TabsContent value="items" className="mt-6"><QuestionBank prog={prog} /></TabsContent>
          <TabsContent value="activities" className="mt-6"><Library prog={prog} /></TabsContent>
          <TabsContent value="media" className="mt-6"><MediaManager /></TabsContent>
          <TabsContent value="games" className="mt-6"><GamesLibrary /></TabsContent>
          <TabsContent value="notifications" className="mt-6"><NotificationsManager /></TabsContent>
          <TabsContent value="demo" className="mt-6"><DemoProfiles /></TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
