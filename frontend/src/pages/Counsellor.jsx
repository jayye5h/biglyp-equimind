import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarClock, Users, CalendarPlus, Trash2, ArrowRight, Inbox, CheckCircle2, XCircle, HeartHandshake, Megaphone, RefreshCw, UserPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppHeader } from "@/components/Shell";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { api, errMsg } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDay, fmtTime, STATUS_TONE } from "@/components/home/CounsellorCard";
import { AddStudentDialog } from "@/components/counsellor/AddStudentDialog";
import { EarlySignsDashboard, DashboardFilters, defaultFilters } from "@/components/counsellor/EarlySignsDashboard";

export const SEV = [
  { l: "No flags", c: "bg-slate-100 text-slate-600" },
  { l: "Monitor closely", c: "bg-amber-50 text-amber-800 border border-amber-200" },
  { l: "Needs attention", c: "bg-rose-50 text-rose-700 border border-rose-200" },
];
export const SevChip = ({ s, testid }) => <span data-testid={testid} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${SEV[s].c}`}>{SEV[s].l}</span>;

const StudentCell = ({ st, rep }) => (
  <div className="min-w-0">
    <div className="flex flex-wrap items-center gap-2">
      <Link to={`/counsellor/student/${st.id}`} className="font-semibold text-slate-900 hover:text-eq-dark">{st.name}</Link>
      {st.sample && <span className="rounded-full bg-slate-100 text-slate-500 px-2 py-0.5 text-[10px] font-semibold">Sample</span>}
      {st.added_by && <span data-testid={`added-tag-${st.id}`} className="rounded-full bg-violet-50 text-violet-700 px-2 py-0.5 text-[10px] font-semibold">Added by counsellor</span>}
    </div>
    <p className="text-xs text-slate-500 truncate">{[st.program, st.year, st.student_code].filter(Boolean).join(" · ")}</p>
    {rep && <p className="text-xs text-slate-500">{rep.assessed === false ? <span className="text-violet-700">Counsellor plan · no digital check-in</span> : <>Overall <b className="text-slate-800">{rep.overall}</b></>} · {rep.journey_over ? "Journey complete" : `Day ${rep.day} of ${rep.plan_days || 14}`} · {rep.logged} check-ins</p>}
  </div>
);

const Empty = ({ icon: Icon, text }) => (
  <div className="rounded-[2rem] bg-white border border-eq/10 p-10 text-center text-slate-500"><Icon className="mx-auto h-8 w-8 text-eq/50" /><p className="mt-3">{text}</p></div>
);

const SectionLoader = ({ text = "Loading…", className = "h-60" }) => (
  <div className={`${className} rounded-[2rem] bg-white border border-eq/10 flex flex-col items-center justify-center gap-3 text-slate-500`}>
    <Loader2 className="h-6 w-6 animate-spin text-eq" />
    <p className="text-sm font-medium text-slate-600">{text}</p>
  </div>
);

export const BookingActions = ({ b, slots, onDone }) => {
  const [slot, setSlot] = useState("");
  const [rescheduleMode, setRescheduleMode] = useState(false);
  const [rescheduleSlot, setRescheduleSlot] = useState("");
  const upd = async (body, msg) => {
    try { await api.patch(`/counsellor/bookings/${b.id}`, body); toast.success(msg); onDone(); } catch (e) { toast.error(errMsg(e)); }
  };
  if (b.status === "completed" || b.status === "cancelled") return null;
  const free = (slots || []).filter((s) => !s.booked_by && new Date(s.start) > new Date());
  return (
    <div className="flex flex-wrap items-center gap-2">
      {b.status === "pending" && (<>
        <select data-testid={`assign-slot-${b.id}`} value={slot} onChange={(e) => setSlot(e.target.value)} className="h-9 rounded-lg border border-eq/20 bg-white px-2 text-xs">
          <option value="">Pick a time…</option>
          {free.map((s) => <option key={s.id} value={s.id}>{fmtDay(s.start)}, {fmtTime(s.start)}</option>)}
        </select>
        <button data-testid={`confirm-booking-${b.id}`} disabled={!slot} onClick={() => upd({ slot_id: slot }, "Session confirmed")} className="h-9 px-3 rounded-lg bg-eq text-white text-xs font-medium disabled:opacity-40">Confirm</button>
      </>)}
      {b.status === "confirmed" && !rescheduleMode && (<>
        <button data-testid={`complete-booking-${b.id}`} onClick={() => upd({ status: "completed" }, "Marked as completed")} className="h-9 px-3 rounded-lg bg-eq-soft text-eq-dark text-xs font-medium inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Mark completed</button>
        {b.kind !== "in_person" && <button data-testid={`reschedule-booking-${b.id}`} onClick={() => setRescheduleMode(true)} className="h-9 px-3 rounded-lg border border-violet-200 text-violet-700 text-xs inline-flex items-center gap-1 hover:bg-violet-50"><RefreshCw className="h-3.5 w-3.5" /> Reschedule</button>}
      </>)}
      {b.status === "confirmed" && rescheduleMode && (<>
        <select data-testid={`reschedule-slot-select-${b.id}`} value={rescheduleSlot} onChange={(e) => setRescheduleSlot(e.target.value)} className="h-9 rounded-lg border border-violet-200 bg-white px-2 text-xs">
          <option value="">New time…</option>
          {free.map((s) => <option key={s.id} value={s.id}>{fmtDay(s.start)}, {fmtTime(s.start)}</option>)}
        </select>
        <button data-testid={`reschedule-confirm-${b.id}`} disabled={!rescheduleSlot} onClick={() => upd({ slot_id: rescheduleSlot }, "Session rescheduled").then(() => setRescheduleMode(false))} className="h-9 px-3 rounded-lg bg-violet-600 text-white text-xs font-medium disabled:opacity-40">Confirm</button>
        <button onClick={() => setRescheduleMode(false)} className="text-xs text-slate-500 hover:text-slate-700">Cancel</button>
      </>)}
      <button data-testid={`cancel-booking-${b.id}`} onClick={() => upd({ status: "cancelled" }, "Booking cancelled")} className="h-9 px-3 rounded-lg border border-slate-200 text-slate-600 text-xs inline-flex items-center gap-1 hover:text-rose-600"><XCircle className="h-3.5 w-3.5" /> Cancel</button>
    </div>
  );
};

const Sessions = ({ rows, slots, reload }) => {
  if (!rows) return <SectionLoader text="Loading sessions…" />;
  const open = rows.filter((b) => b.status === "pending" || b.status === "confirmed");
  const past = rows.filter((b) => !(b.status === "pending" || b.status === "confirmed"));
  if (!rows.length) return <Empty icon={Inbox} text="No bookings or requests yet." />;
  const Row = ({ b }) => (
    <div data-testid={`session-row-${b.id}`} className="p-5 grid lg:grid-cols-[1.2fr_1fr_1.3fr_auto] gap-4 items-start">
      <StudentCell st={b.student} rep={b.report} />
      <div className="text-sm">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[b.status]}`}>{b.kind === "request" && b.status === "pending" ? "Request — needs a time" : b.status[0].toUpperCase() + b.status.slice(1)}</span>
        <p className="mt-1.5 text-slate-700">{b.slot ? <><b>{fmtDay(b.slot.start)}, {fmtTime(b.slot.start)}</b><br /><span className="text-xs text-slate-500">{b.slot.mode}</span></> : <span className="text-xs text-slate-500">Prefers: {b.preferred || "any time"}</span>}</p>
      </div>
      <div className="text-sm text-slate-600">{b.note ? <p className="italic">&ldquo;{b.note}&rdquo;</p> : <p className="text-slate-400">No note</p>}
        {b.severity > 0 && <div className="mt-2"><SevChip s={b.severity} /><p className="mt-1 text-xs text-slate-500">{b.flags.slice(0, 2).join(" · ")}</p></div>}</div>
      <div className="flex flex-col items-start lg:items-end gap-2">
        <BookingActions b={b} slots={slots} onDone={reload} />
        <Link to={`/counsellor/student/${b.student.id}`} data-testid={`view-student-${b.student.id}`} className="text-sm text-eq hover:text-eq-dark inline-flex items-center gap-1">View record <ArrowRight className="h-4 w-4" /></Link>
      </div>
    </div>
  );
  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] bg-white border border-eq/10 divide-y divide-slate-100" data-testid="sessions-upcoming">
        <h2 className="px-5 pt-5 pb-3 font-serif text-xl font-bold">Upcoming & requests <span className="text-sm font-sans font-normal text-slate-500">({open.length})</span></h2>
        {open.length ? open.map((b) => <Row key={b.id} b={b} />) : <p className="p-5 text-sm text-slate-500">Nothing upcoming.</p>}
      </section>
      {past.length > 0 && <section className="rounded-[2rem] bg-white border border-eq/10 divide-y divide-slate-100 opacity-90" data-testid="sessions-past">
        <h2 className="px-5 pt-5 pb-3 font-serif text-xl font-bold">Past & cancelled</h2>
        {past.map((b) => <Row key={b.id} b={b} />)}
      </section>}
    </div>
  );
};

const StudentList = ({ rows, attentionOnly }) => {
  if (!rows) return <SectionLoader text="Loading students…" />;
  const list = attentionOnly ? rows.filter((r) => r.severity > 0) : rows;
  if (!list.length) return <Empty icon={Users} text={attentionOnly ? "No students need attention right now." : "No students yet."} />;
  return (
    <section className="rounded-[2rem] bg-white border border-eq/10 divide-y divide-slate-100" data-testid={attentionOnly ? "attention-list" : "students-list"}>
      {attentionOnly && <p className="px-5 py-4 text-sm text-slate-600 bg-rose-50/40 rounded-t-[2rem]">Students whose scores, moods, stress or check-in pattern suggest they may need a conversation — whether or not they&apos;ve asked for a session.</p>}
      {list.map((x) => (
        <div key={x.student.id} data-testid={`student-row-${x.student.id}`} className="p-5 grid md:grid-cols-[1.2fr_1.6fr_auto] gap-4 items-center">
          <StudentCell st={x.student} rep={x.report} />
          <div>
            <div className="flex flex-wrap gap-2"><SevChip s={x.severity} testid={`student-sev-${x.student.id}`} />{x.active_booking && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[x.active_booking]}`}>{x.active_booking === "pending" ? "Requested session" : "Session booked"}</span>}{!x.report && <span className="text-xs text-slate-400">No check-in yet</span>}</div>
            {x.flags.length > 0 && <ul className="mt-2 space-y-0.5">{x.flags.map((f) => <li key={f} className="text-xs text-slate-600 flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />{f}</li>)}</ul>}
          </div>
          <Link to={`/counsellor/student/${x.student.id}`} className="text-sm text-eq hover:text-eq-dark inline-flex items-center gap-1">View record <ArrowRight className="h-4 w-4" /></Link>
        </div>
      ))}
    </section>
  );
};

const Availability = ({ slots, reload }) => {
  const [date, setDate] = useState("");
  const [time, setTime] = useState("11:00");
  const [mode, setMode] = useState("In person · Wellness Centre");
  const add = async () => {
    try { await api.post("/counsellor/slots", { starts: [`${date}T${time}:00+05:30`], minutes: 30, mode }); toast.success("Slot added"); reload(); } catch (e) { toast.error(errMsg(e)); }
  };
  const del = async (s) => { try { await api.delete(`/counsellor/slots/${s.id}`); toast("Slot removed"); reload(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] bg-white border border-eq/10 p-5 sm:p-6" data-testid="add-slot-form">
        <h2 className="font-serif text-xl font-bold flex items-center gap-2"><CalendarPlus className="h-5 w-5 text-eq" /> Add a free slot <span className="text-sm font-sans font-normal text-slate-500">(India time, 30 min)</span></h2>
        <div className="mt-4 flex flex-wrap gap-3 items-end">
          <label className="text-sm text-slate-600">Date<input data-testid="slot-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block h-10 rounded-lg border border-eq/20 px-2" /></label>
          <label className="text-sm text-slate-600">Time<input data-testid="slot-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1 block h-10 rounded-lg border border-eq/20 px-2" /></label>
          <label className="text-sm text-slate-600">Mode<select data-testid="slot-mode" value={mode} onChange={(e) => setMode(e.target.value)} className="mt-1 block h-10 rounded-lg border border-eq/20 px-2 bg-white"><option>In person · Wellness Centre</option><option>Online video call</option><option>Phone call</option></select></label>
          <button data-testid="add-slot-btn" disabled={!date || !time} onClick={add} className="h-10 px-5 rounded-lg bg-eq text-white text-sm font-medium disabled:opacity-40">Add slot</button>
        </div>
      </section>
      <section className="rounded-[2rem] bg-white border border-eq/10 divide-y divide-slate-100" data-testid="slots-list">
        <h2 className="px-5 pt-5 pb-3 font-serif text-xl font-bold">Your slots</h2>
        {!slots ? <SectionLoader text="Loading slots…" className="h-36 border-0" /> : !slots.length ? <p className="p-5 text-sm text-slate-500">No slots yet.</p> : slots.map((s) => (
          <div key={s.id} data-testid={`slot-row-${s.id}`} className="px-5 py-3 flex flex-wrap items-center gap-3 text-sm">
            <span className="w-48 font-medium text-slate-800">{fmtDay(s.start)}, {fmtTime(s.start)}</span>
            <span className="flex-1 text-slate-500">{s.mode}</span>
            {s.booked_by ? <span className="rounded-full bg-eq-soft text-eq-dark px-2.5 py-0.5 text-xs font-semibold">Booked · {s.student_name}</span>
              : <button data-testid={`delete-slot-${s.id}`} onClick={() => del(s)} className="text-slate-400 hover:text-rose-600 inline-flex items-center gap-1 text-xs"><Trash2 className="h-3.5 w-3.5" /> Remove</button>}
          </div>
        ))}
      </section>
    </div>
  );
};

const FC_STEPS = [
  { key: "received", label: "Received" },
  { key: "raised", label: "Raised to concerned authority" },
  { key: "connected", label: "Connected" },
];
const FC_LABEL = { received: "Received", raised: "Raised to concerned authority", connected: "Connected" };
const FC_TONE = { received: "bg-amber-50 text-amber-800", raised: "bg-indigo-50 text-indigo-700", connected: "bg-eq-soft text-eq-dark" };

const ConcernCard = ({ c, reload }) => {
  const [note, setNote] = useState(c.counsellor_note || "");
  const [busy, setBusy] = useState(false);
  const update = async (body, msg) => {
    setBusy(true);
    try { await api.patch(`/counsellor/friend-concerns/${c.id}`, body); toast.success(msg); reload(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div data-testid={`fc-row-${c.id}`} className="p-5 grid lg:grid-cols-[1.4fr_1fr] gap-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900">{c.friend_name}</span>
          {c.relationship && <span className="text-xs text-slate-500">· {c.relationship}</span>}
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${FC_TONE[c.status]}`}>{FC_LABEL[c.status]}</span>
        </div>
        <p className="mt-1 text-xs text-slate-500">Raised by {c.raised_by_name} · {fmtDay(c.created_at)}</p>
        {c.friend_contact && <p className="mt-1 text-xs text-slate-500">Reach them: {c.friend_contact}</p>}
        <p className="mt-3 text-sm text-slate-700 whitespace-pre-wrap">{c.concern}</p>
      </div>
      <div className="lg:border-l lg:border-slate-100 lg:pl-5">
        <p className="text-xs font-semibold text-slate-600">Move this along</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {FC_STEPS.map((s) => (
            <button key={s.key} data-testid={`fc-status-${c.id}-${s.key}`} disabled={busy || c.status === s.key}
              onClick={() => update({ status: s.key }, `Marked as “${s.label}”`)}
              className={`h-8 px-3 rounded-full text-xs font-medium border transition-colors ${c.status === s.key ? "bg-eq text-white border-eq" : "bg-white border-eq/25 text-slate-700 hover:border-eq/60"} disabled:opacity-50`}>{s.label}</button>
          ))}
        </div>
        <textarea data-testid={`fc-note-${c.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2}
          placeholder="Add a note the student will see (optional)…"
          className="mt-3 w-full rounded-xl border border-eq/20 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-eq resize-none" />
        <button data-testid={`fc-save-note-${c.id}`} disabled={busy} onClick={() => update({ counsellor_note: note }, "Note saved")}
          className="mt-2 h-9 px-4 rounded-lg bg-eq-soft text-eq-dark text-xs font-medium disabled:opacity-40">Save note</button>
      </div>
    </div>
  );
};

const FriendConcerns = ({ rows, reload }) => {
  if (!rows) return <SectionLoader text="Loading friend concerns…" />;
  if (!rows.length) return <Empty icon={HeartHandshake} text="No friend concerns raised yet." />;
  return (
    <section className="rounded-[2rem] bg-white border border-eq/10 divide-y divide-slate-100" data-testid="fc-list">
      <p className="px-5 py-4 text-sm text-slate-600 bg-indigo-50/40 rounded-t-[2rem] inline-flex items-center gap-2"><Megaphone className="h-4 w-4 text-indigo-500" /> Concerns students have raised about a friend who may need support. Move each through Received → Raised → Connected.</p>
      {rows.map((c) => <ConcernCard key={c.id} c={c} reload={reload} />)}
    </section>
  );
};

export default function Counsellor() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState(null);
  const [students, setStudents] = useState(null);
  const [slots, setSlots] = useState(null);
  const [concerns, setConcerns] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [tab, setTab] = useState("dashboard");
  const [dash, setDash] = useState(null);
  const [dashError, setDashError] = useState(null);
  const [df, setDf] = useState(defaultFilters(null));
  const load = useCallback(() => {
    setDashError(null);
    api.get("/counsellor/dashboard").then((r) => { setDash(r.data); setDf((f) => (f.group ? f : defaultFilters(r.data, user?.programme))); }).catch((e) => setDashError(errMsg(e)));
    api.get("/counsellor/sessions").then((r) => setSessions(r.data)).catch((e) => toast.error(errMsg(e)));
    api.get("/counsellor/students").then((r) => setStudents(r.data)).catch(() => {});
    api.get("/counsellor/slots").then((r) => setSlots(r.data)).catch(() => {});
    api.get("/counsellor/friend-concerns").then((r) => setConcerns(r.data)).catch(() => {});
  }, [user?.programme]);
  useEffect(() => { load(); }, [load]);
  const att = (students || []).filter((s) => s.severity > 0).length;
  const openConcerns = (concerns || []).filter((c) => c.status !== "connected").length;
  const openCount = (sessions || []).filter((b) => b.status === "pending" || b.status === "confirmed").length;
  return (
    <div className="min-h-screen bg-eq-bg">
      <AppHeader />
      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 data-testid="counsellor-title" className="font-serif text-3xl sm:text-4xl font-bold text-slate-900">Hello, {user?.name}</h1>
            <p className="mt-1 text-slate-600">Your students, sessions and availability — all in one calm place.</p>
          </div>
          <button data-testid="add-student-btn" onClick={() => setAddOpen(true)} className="self-start sm:self-auto h-11 px-5 rounded-xl bg-eq text-white text-sm font-medium inline-flex items-center gap-2 hover:bg-eq-dark transition-colors"><UserPlus className="h-4 w-4" /> Add student</button>
        </div>
        <AddStudentDialog open={addOpen} onClose={() => setAddOpen(false)} user={user} />
        <Tabs value={tab} onValueChange={setTab} className="mt-6">
          <div className="flex flex-col min-[1060px]:flex-row min-[1060px]:items-center justify-between gap-3">
          <TabsList className="bg-white border border-eq/10 h-auto p-1 rounded-2xl flex-wrap sm:flex-nowrap justify-start w-fit max-w-full shrink-0">
            <TabsTrigger data-testid="tab-dashboard" value="dashboard" className="rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm whitespace-nowrap">Dashboard{att ? <span className="ml-1.5 h-2 w-2 rounded-full bg-rose-500" title={`${att} ${att === 1 ? "student needs" : "students need"} attention (low scores, moods, stress or missed check-ins)`} /> : null}</TabsTrigger>
            <TabsTrigger data-testid="tab-sessions" value="sessions" className="rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm whitespace-nowrap">Sessions & requests{openCount ? ` (${openCount})` : ""}</TabsTrigger>
            <TabsTrigger data-testid="tab-friend-concerns" value="friend-concerns" className="rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm whitespace-nowrap">Friend concerns{openConcerns ? ` (${openConcerns})` : ""}</TabsTrigger>
            <TabsTrigger data-testid="tab-students" value="students" className="rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm whitespace-nowrap">All students{students ? ` (${students.length})` : ""}</TabsTrigger>
            <TabsTrigger data-testid="tab-availability" value="availability" className="rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm whitespace-nowrap">My availability</TabsTrigger>
          </TabsList>
          {tab === "dashboard" && <DashboardFilters data={dash} own={user?.programme} f={df} setF={setDf} />}
          </div>
          <TabsContent value="dashboard" className="mt-6"><EarlySignsDashboard data={dash} error={dashError} onRetry={load} f={df} setF={setDf} /></TabsContent>
          <TabsContent value="sessions" className="mt-6"><Sessions rows={sessions} slots={slots} reload={load} /></TabsContent>
          <TabsContent value="friend-concerns" className="mt-6"><FriendConcerns rows={concerns} reload={load} /></TabsContent>
          <TabsContent value="students" className="mt-6"><StudentList rows={students} /></TabsContent>
          <TabsContent value="availability" className="mt-6"><Availability slots={slots} reload={load} /></TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
