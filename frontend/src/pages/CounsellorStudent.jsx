import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ClipboardList, HandHeart } from "lucide-react";
import {
  ArrowLeft, FileText, AlertTriangle, Check, X, Minus, Sparkles,
  Loader2, UserCheck, Plus, Trash2, Eye, ChevronDown, ChevronUp,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AppHeader } from "@/components/Shell";
import { api, errMsg } from "@/lib/api";
import { elapsedDays, weekStats } from "@/lib/progress";
import { BANDS } from "@/components/report/PlanTrack";
import { HELPFUL_L, FEEL_L, FEEL_TONE } from "@/lib/feedback";
import { fmtDay, fmtTime, STATUS_TONE } from "@/components/home/CounsellorCard";
import { SevChip, BookingActions } from "@/pages/Counsellor";

/* ───────────── small helpers ───────────── */
const Card = ({ title, children, testid, className = "" }) => (
  <section data-testid={testid} className={`rounded-[2rem] bg-white border border-eq/10 p-5 sm:p-6 ${className}`}>
    {title && <h2 className="font-serif text-xl font-bold text-slate-900">{title}</h2>}
    <div className={title ? "mt-4" : ""}>{children}</div>
  </section>
);

const DayTable = ({ r }) => {
  const ticks = new Set(r.ticks || []);
  const logged = new Set(r.logged_days || []);
  const L = Number(r.plan_days) || 14;
  const today = Math.min(Math.max(elapsedDays(r), 0), L - 1);
  const notes = r.daily_notes || {};
  const fb = r.feedback || {};
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-sm min-w-[860px]" data-testid="day-record-table">
        <thead><tr className="text-left text-[11px] font-mono uppercase tracking-wider text-slate-400">
          <th className="py-2 px-1">Day</th><th className="py-2 px-1">Mood</th>
          {r.plan.map((a, i) => <th key={a.id} className="py-2 px-1 text-center" title={a.name}>{i + 1}. {a.short}</th>)}
          <th className="py-2 px-1">Stress · feeling</th><th className="py-2 px-1">Feedback</th>
        </tr></thead>
        <tbody className="divide-y divide-slate-100">
          {Array.from({ length: Math.min(today + 1, L) }, (_, d) => {
            const m = (r.moods || {})[d];
            const n = notes[d] || {};
            const f = fb[d];
            return (
              <tr key={d} data-testid={`day-row-${d}`} className={logged.has(d) ? "" : "text-slate-400"}>
                <td className="py-2.5 px-1 font-medium whitespace-nowrap">Day {d + 1}{!logged.has(d) && <span className="block text-[10px]">{d === today ? "today · pending" : "not logged"}</span>}</td>
                <td className="py-2.5 px-1">{BANDS[m] ? <span className="rounded-full px-2 py-0.5 text-xs text-white" style={{ background: BANDS[m].c }}>{BANDS[m].l}</span> : "—"}</td>
                {r.plan.map((a, i) => <td key={a.id} className="py-2.5 px-1 text-center">{!logged.has(d) ? <Minus className="inline h-4 w-4 text-slate-200" /> : ticks.has(`${i}-${d}`) ? <Check className="inline h-4 w-4 text-eq" /> : <X className="inline h-4 w-4 text-rose-300" />}</td>)}
                <td className="py-2.5 px-1 whitespace-nowrap">{n.stress !== undefined ? <span className={n.stress >= 8 ? "text-rose-600 font-semibold" : ""}>{n.stress}/10</span> : "—"}{n.feeling ? ` · ${n.feeling}` : ""}</td>
                <td className="py-2.5 px-1">{f ? <div><span className="text-xs text-slate-700">{HELPFUL_L[f.helpful]}</span> <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${FEEL_TONE[f.feel]}`}>{FEEL_L[f.feel]}</span>{f.comment && <p className="mt-0.5 text-xs italic text-slate-500">&ldquo;{f.comment}&rdquo;</p>}</div> : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

/* ───────────── add activity modal ───────────── */
const WHEN_OPTIONS = ["Morning", "Afternoon", "Evening", "Before sleep", "During breaks", "Anytime"];

const AddActivityModal = ({ open, onClose, onAdd }) => {
  const blank = { name: "", time: "10 minutes", when: "Morning", why: "", steps: "" };
  const [f, setF] = useState(blank);
  const set = (k) => (e) => setF(prev => ({ ...prev, [k]: e.target.value }));
  const submit = () => {
    if (!f.name.trim()) { toast.error("Activity name is required"); return; }
    onAdd({
      id: `cou-${Math.random().toString(36).slice(2, 10)}`,
      name: f.name.trim(),
      short: f.name.trim().slice(0, 20),
      area: "C",
      time: f.time || "10 minutes",
      when: f.when,
      why: f.why.trim(),
      steps: f.steps.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 4),
      source: "counsellor",
    });
    setF(blank);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setF(blank); onClose(); } }}>
      <DialogContent data-testid="add-activity-modal" className="w-[calc(100%-1rem)] max-w-md rounded-[2rem] p-6">
        <DialogTitle className="font-serif text-xl font-bold">Add an activity</DialogTitle>
        <DialogDescription className="text-sm text-slate-500">This activity will be added to the student&apos;s daily plan.</DialogDescription>
        <div className="mt-4 space-y-3">
          <label className="block text-sm">
            <span className="text-slate-600 font-medium">Activity name <span className="text-rose-500">*</span></span>
            <input data-testid="activity-name-input" value={f.name} onChange={set("name")} maxLength={80}
              placeholder="e.g. Morning breathing exercise"
              className="mt-1 w-full h-11 rounded-xl border border-eq/20 px-3 outline-none focus:ring-2 focus:ring-eq text-sm" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="text-slate-600 font-medium">Duration</span>
              <input data-testid="activity-time-input" value={f.time} onChange={set("time")} maxLength={30}
                placeholder="e.g. 10 minutes"
                className="mt-1 w-full h-11 rounded-xl border border-eq/20 px-3 outline-none focus:ring-2 focus:ring-eq text-sm" />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600 font-medium">When</span>
              <select data-testid="activity-when-select" value={f.when} onChange={set("when")}
                className="mt-1 w-full h-11 rounded-xl border border-eq/20 px-2 outline-none focus:ring-2 focus:ring-eq text-sm bg-white">
                {WHEN_OPTIONS.map(w => <option key={w}>{w}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm">
            <span className="text-slate-600 font-medium">Why this helps <span className="text-slate-400">(optional)</span></span>
            <input data-testid="activity-why-input" value={f.why} onChange={set("why")} maxLength={200}
              placeholder="One sentence explaining the benefit"
              className="mt-1 w-full h-11 rounded-xl border border-eq/20 px-3 outline-none focus:ring-2 focus:ring-eq text-sm" />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600 font-medium">Steps <span className="text-slate-400">(optional — one per line)</span></span>
            <textarea data-testid="activity-steps-input" value={f.steps} onChange={set("steps")} rows={3} maxLength={500}
              placeholder={"Step 1\nStep 2"}
              className="mt-1 w-full rounded-xl border border-eq/20 px-3 py-2 outline-none focus:ring-2 focus:ring-eq text-sm resize-none" />
          </label>
        </div>
        <div className="mt-5 flex justify-end gap-3">
          <button onClick={() => { setF(blank); onClose(); }} className="text-sm text-slate-500 hover:text-slate-700">Cancel</button>
          <button data-testid="add-activity-submit" onClick={submit}
            className="h-10 px-5 rounded-xl bg-eq text-white text-sm font-medium inline-flex items-center gap-2">
            <Plus className="h-4 w-4" /> Add to list
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* ───────────── single activity in builder list ───────────── */
const ActivityListItem = ({ a, onRemove }) => {
  const [expanded, setExpanded] = useState(false);
  return (
    <div data-testid={`activity-item-${a.id}`} className="rounded-2xl border border-eq/15 bg-eq-bg/40 p-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 h-6 w-6 shrink-0 rounded-full bg-eq/10 text-eq grid place-items-center text-xs font-bold">✓</span>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm text-slate-900">{a.name}</p>
          <p className="text-xs text-slate-500">{a.time} · {a.when}{a.source === "counsellor" && <span className="ml-1.5 rounded-full bg-violet-50 text-violet-600 px-1.5 py-0.5 text-[10px]">counsellor</span>}</p>
          {a.why && <p className="text-xs text-slate-400 mt-0.5 italic">{a.why}</p>}
          {a.steps?.length > 0 && (
            <button onClick={() => setExpanded(e => !e)} className="mt-1 text-xs text-eq inline-flex items-center gap-0.5">
              {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />} {expanded ? "Hide steps" : "Show steps"}
            </button>
          )}
          {expanded && a.steps?.length > 0 && (
            <ol className="mt-1 space-y-0.5 pl-3 list-decimal">
              {a.steps.map((s, i) => <li key={i} className="text-xs text-slate-600">{s}</li>)}
            </ol>
          )}
        </div>
        <button data-testid={`remove-activity-${a.id}`} onClick={onRemove}
          className="shrink-0 h-7 w-7 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-500 grid place-items-center transition-colors">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

/* ───────────── preview & assign dialog ───────────── */
const PreviewAssignDialog = ({ open, onClose, discussion, nextSteps = "", planDays = 14, activities, bookingId, studentName, onAssigned }) => {
  const [assigning, setAssigning] = useState(false);
  const assign = async () => {
    if (!activities.length) { toast.error("Add at least one activity before assigning"); return; }
    if (!(planDays >= 3 && planDays <= 30)) { toast.error("Plan length must be between 3 and 30 days"); return; }
    setAssigning(true);
    try {
      // save discussion notes first (in case not yet saved)
      if (discussion.trim() || nextSteps.trim()) {
        await api.patch(`/counsellor/bookings/${bookingId}`, { discussion: discussion.trim(), next_steps: nextSteps.trim() });
      }
      await api.post(`/counsellor/bookings/${bookingId}/assign-activities`, { activities, plan_days: planDays });
      toast.success(`Plan assigned to ${studentName}`, {
        description: `${activities.length} activities for ${planDays} days. The student will see them on their dashboard.`,
      });
      onAssigned();
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setAssigning(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !assigning) onClose(); }}>
      <DialogContent data-testid="preview-assign-dialog" className="w-[calc(100%-1rem)] max-w-xl max-h-[90vh] overflow-y-auto rounded-[2rem] p-6">
        <DialogTitle className="font-serif text-2xl font-bold">Preview for {studentName}</DialogTitle>
        <DialogDescription className="text-sm text-slate-500">
          This plan will replace {studentName}&apos;s current dashboard activities. Review before assigning.
        </DialogDescription>
        {discussion.trim() && (
          <div className="mt-5 rounded-2xl bg-slate-50 border border-slate-200 p-4">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Session discussion</h3>
            <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{discussion}</p>
          </div>
        )}
        <div className="mt-4">
          <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-3">
            Activities to assign ({activities.length}) · <span data-testid="preview-plan-days" className="text-eq-dark">for {planDays} days</span>
          </h3>
          <div className="space-y-2">
            {activities.map((a, i) => (
              <div key={a.id || i} className="rounded-xl border border-eq/15 bg-eq-bg/40 px-4 py-3">
                <p className="font-semibold text-sm text-slate-900">{a.name}</p>
                <p className="text-xs text-slate-500 mt-0.5">{a.time} · {a.when}</p>
                {a.why && <p className="text-xs text-slate-400 mt-0.5 italic">{a.why}</p>}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-between gap-3 border-t pt-4">
          <button onClick={onClose} disabled={assigning} className="text-sm text-slate-500 hover:text-slate-700">Go back and edit</button>
          <button data-testid="confirm-assign-btn" onClick={assign} disabled={assigning}
            className="h-11 px-6 rounded-xl bg-eq text-white font-medium inline-flex items-center gap-2 hover:bg-eq-dark disabled:opacity-40">
            <UserCheck className="h-4 w-4" />
            {assigning ? "Assigning…" : `Assign ${activities.length} activit${activities.length === 1 ? "y" : "ies"} to ${studentName}`}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* ───────────── session workspace (per booking) ───────────── */
const SessionWorkspace = ({ b, studentName, onDone }) => {
  const [discussion, setDiscussion] = useState(b.discussion || "");
  const [activities, setActivitiesRaw] = useState([]);
  const MAX_ACTS = 7; // daily ticks support up to 7 activities
  const setActivities = (fn) => setActivitiesRaw((prev) => {
    const next = typeof fn === "function" ? fn(prev) : fn;
    if (next.length > MAX_ACTS) toast.message(`A plan can have up to ${MAX_ACTS} activities`, { description: "Extra ones were left out." });
    return next.slice(0, MAX_ACTS);
  });
  const [nextSteps, setNextSteps] = useState(b.next_steps || "");
  const [planDaysIn, setPlanDaysIn] = useState(14);
  const [addOpen, setAddOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  const [privateNote, setPrivateNote] = useState(b.counsellor_note || "");
  const [savingPrivate, setSavingPrivate] = useState(false);
  const addActivity = (a) => setActivities(prev => [...prev, a]);
  const removeActivity = (idx) => setActivities(prev => prev.filter((_, i) => i !== idx));
  const saveNotes = async () => {
    setSavingNotes(true);
    try {
      await api.patch(`/counsellor/bookings/${b.id}`, { discussion: discussion.trim(), next_steps: nextSteps.trim() });
      setNotesSaved(true);
      toast.success("Session discussion saved");
      setTimeout(() => setNotesSaved(false), 3000);
    } catch (e) { toast.error(errMsg(e)); } finally { setSavingNotes(false); }
  };
  const savePrivateNote = async () => {
    setSavingPrivate(true);
    try {
      await api.patch(`/counsellor/bookings/${b.id}`, { counsellor_note: privateNote.trim() });
      toast.success("Private note saved");
    } catch (e) { toast.error(errMsg(e)); } finally { setSavingPrivate(false); }
  };
  const getAISuggestions = async () => {
    if (!discussion.trim()) { toast.error("Write session discussion notes first so AI has context"); return; }
    setAiLoading(true);
    try {
      const res = await api.post(`/counsellor/bookings/${b.id}/suggest-activities`, { text: [discussion, nextSteps].filter((t) => t.trim()).join("\nNext steps: ") });
      const newOnes = (res.data.suggested || []).filter(a => !activities.some(x => x.name === a.name));
      setActivities(prev => [...prev, ...newOnes]);
      toast.success(`${newOnes.length} activities suggested`, { description: "Review and remove any that don't fit." });
    } catch (e) { toast.error(errMsg(e)); } finally { setAiLoading(false); }
  };
  if (b.assigned_plan_id) {
    return (
      <div data-testid={`session-workspace-${b.id}`} className="mt-4 rounded-2xl bg-green-50 border border-green-200 px-4 py-3 flex items-center gap-2">
        <Check className="h-4 w-4 text-green-600 shrink-0" />
        <p className="text-sm text-green-800 font-medium">Activity plan has been assigned to {studentName}</p>
        {discussion && (
          <details className="ml-auto text-xs text-green-700">
            <summary className="cursor-pointer">View discussion</summary>
            <p className="mt-1 whitespace-pre-wrap text-green-700 font-normal">{discussion}</p>
          </details>
        )}
      </div>
    );
  }
  return (
    <div data-testid={`session-workspace-${b.id}`} className="mt-4 space-y-4 rounded-2xl bg-slate-50 border border-slate-200 p-4">
      <h4 className="text-xs font-mono uppercase tracking-wider text-slate-500">Session workspace</h4>

      {/* Discussion */}
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Session discussion / comments <span className="text-slate-400">(shared with student)</span></label>
        <textarea data-testid={`discussion-${b.id}`} rows={4} maxLength={5000}
          value={discussion} onChange={(e) => setDiscussion(e.target.value)}
          placeholder="What was discussed — key themes, observations, what the student shared…"
          className="w-full rounded-xl border border-eq/20 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-eq resize-none" />
        <label className="mt-3 block text-xs font-medium text-slate-600 mb-1">Next steps <span className="text-slate-400">(shared with student)</span></label>
        <textarea data-testid={`next-steps-${b.id}`} rows={2} maxLength={3000}
          value={nextSteps} onChange={(e) => setNextSteps(e.target.value)}
          placeholder="What the student will try before your next conversation…"
          className="w-full rounded-xl border border-eq/20 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-eq resize-none" />
        <button data-testid={`save-discussion-${b.id}`} disabled={savingNotes || !(discussion.trim() || nextSteps.trim())} onClick={saveNotes}
          className="mt-1.5 h-8 px-3 rounded-lg bg-eq-soft text-eq-dark text-xs font-medium disabled:opacity-40 inline-flex items-center gap-1.5">
          {savingNotes ? <Loader2 className="h-3 w-3 animate-spin" /> : notesSaved ? <Check className="h-3 w-3 text-green-600" /> : null}
          {savingNotes ? "Saving…" : notesSaved ? "Saved!" : "Save notes"}
        </button>
      </div>

      {/* Activity builder */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-600">Activities to suggest ({activities.length})</span>
          <div className="flex items-center gap-2">
            <button data-testid={`ai-suggest-btn-${b.id}`} onClick={getAISuggestions} disabled={aiLoading}
              className="h-8 px-3 rounded-lg border border-violet-200 text-violet-700 text-xs inline-flex items-center gap-1.5 hover:bg-violet-50 disabled:opacity-40">
              {aiLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
              {aiLoading ? "Thinking…" : "AI suggest"}
            </button>
            <button data-testid={`add-activity-btn-${b.id}`} onClick={() => setAddOpen(true)}
              className="h-8 px-3 rounded-lg bg-eq text-white text-xs inline-flex items-center gap-1.5 hover:bg-eq-dark">
              <Plus className="h-3 w-3" /> Add activity
            </button>
          </div>
        </div>
        {activities.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-eq/20 py-8 text-center">
            <p className="text-sm text-slate-400">No activities yet.</p>
            <p className="text-xs text-slate-400 mt-1">Click <b>Add activity</b> to add manually, or <b>AI suggest</b> to generate from your notes.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {activities.map((a, i) => <ActivityListItem key={a.id || i} a={a} onRemove={() => removeActivity(i)} />)}
          </div>
        )}
        <div data-testid={`plan-days-block-${b.id}`} className="mt-3 rounded-xl bg-white border border-eq/15 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <label htmlFor={`plan-days-${b.id}`} className="text-xs font-medium text-slate-600">How many days should {studentName.split(" ")[0]} do these activities?<span className="block text-[11px] font-normal text-slate-400">Their journey and check-ins will run for this many days (3–30).</span></label>
          <div className="flex items-center gap-2">
            <input id={`plan-days-${b.id}`} data-testid={`plan-days-${b.id}`} type="number" min={3} max={30} value={planDaysIn}
              onChange={(e) => setPlanDaysIn(e.target.value)}
              onBlur={() => setPlanDaysIn((v) => Math.min(30, Math.max(3, Math.round(Number(v) || 14))))}
              className="w-20 h-10 rounded-lg border border-eq/20 bg-white px-3 text-sm text-center outline-none focus:ring-2 focus:ring-eq" />
            <span className="text-sm text-slate-600">days</span>
          </div>
        </div>
      </div>

      {/* Private counsellor note */}
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Private counsellor notes <span className="text-slate-400">(not visible to student)</span></label>
        <div className="flex gap-2">
          <textarea data-testid={`counsellor-note-${b.id}`} rows={2} maxLength={1000}
            value={privateNote} onChange={(e) => setPrivateNote(e.target.value)}
            placeholder="Internal notes — clinical observations, follow-ups, risk flags…"
            className="flex-1 rounded-xl border border-eq/20 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-eq resize-none" />
          <button data-testid={`save-note-${b.id}`} disabled={savingPrivate} onClick={savePrivateNote}
            className="self-end h-9 px-3 rounded-lg bg-eq-soft text-eq-dark text-xs font-medium disabled:opacity-40">
            Save
          </button>
        </div>
      </div>

      {/* Preview & Assign */}
      {activities.length > 0 && (
        <button data-testid={`preview-assign-btn-${b.id}`} onClick={() => setPreviewOpen(true)}
          className="w-full h-11 rounded-xl bg-eq text-white font-medium text-sm inline-flex items-center justify-center gap-2 hover:bg-eq-dark">
          <Eye className="h-4 w-4" /> Preview &amp; assign plan to {studentName}
        </button>
      )}

      <AddActivityModal open={addOpen} onClose={() => setAddOpen(false)} onAdd={addActivity} />
      <PreviewAssignDialog
        open={previewOpen} onClose={() => setPreviewOpen(false)}
        discussion={discussion} nextSteps={nextSteps} planDays={Number(planDaysIn)} activities={activities}
        bookingId={b.id} studentName={studentName}
        onAssigned={() => { onDone(); setActivities([]); }}
      />
    </div>
  );
};

/* ───────────── main page ───────────── */
export default function CounsellorStudent() {
  const { uid } = useParams();
  const [d, setD] = useState(null);
  const [slots, setSlots] = useState(null);
  const load = useCallback(() => {
    api.get(`/counsellor/students/${uid}`).then((r) => setD(r.data)).catch((e) => toast.error(errMsg(e)));
    api.get("/counsellor/slots").then((r) => setSlots(r.data)).catch(() => {});
  }, [uid]);
  useEffect(() => { load(); }, [load]);
  if (!d) return <div className="min-h-screen bg-eq-bg"><AppHeader /><div className="max-w-6xl mx-auto p-8"><div className="h-80 rounded-[2rem] bg-white/60 animate-pulse" /></div></div>;
  const r = d.report;
  const assessed = !!r?.areas?.length;
  const startSession = async () => {
    try {
      await api.post(`/counsellor/students/${uid}/session`);
      toast.success("In-person session started", { description: "Write your notes, add activities and submit the plan below." });
      load();
      setTimeout(() => document.querySelector('[data-testid="student-bookings"]')?.scrollIntoView({ behavior: "smooth" }), 400);
    } catch (e) { toast.error(errMsg(e)); }
  };
  const openInPerson = d.bookings.some((b) => b.kind === "in_person" && b.status === "confirmed");
  const s1 = r && weekStats(r, 0);
  const s2 = r && weekStats(r, 1);
  return (
    <div className="min-h-screen bg-eq-bg">
      <AppHeader />
      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        <Link to="/counsellor" data-testid="back-to-counsellor" className="text-sm text-eq inline-flex items-center gap-1"><ArrowLeft className="h-4 w-4" /> All students</Link>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 data-testid="student-detail-name" className="font-serif text-3xl sm:text-4xl font-bold text-slate-900">{d.student.name}{d.student.sample && <span data-testid="student-sample-tag" className="ml-3 align-middle rounded-full bg-slate-100 text-slate-500 px-2.5 py-1 text-xs font-sans font-semibold">Sample student</span>}</h1>
            <p className="text-slate-600">{[d.student.program, d.student.year, d.student.student_code].filter(Boolean).join(" · ")}</p>
          </div>
          {r && <Link to={`/report/${r.id}`} data-testid="open-student-report" className="h-11 px-5 rounded-xl bg-eq text-white text-sm font-medium inline-flex items-center gap-2 hover:bg-eq-dark"><FileText className="h-4 w-4" /> {assessed ? "Open full report" : "Open shared plan"}</Link>}
        </div>
        <Card testid="student-actions" className="bg-gradient-to-r from-white to-eq-bg">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-slate-900">Work with {d.student.name.split(" ")[0]}</h2>
              <p className="mt-1 text-sm text-slate-600 max-w-xl">
                {d.student.added_by
                  ? "Run the digital check-in here on your device (optional), or start an in-person session to record notes and set activities."
                  : "Start an in-person session to record notes and set activities for this student."}
                {d.student.added_by && <span className="block mt-1 text-xs text-slate-500">{d.student.name.split(" ")[0]} can also sign in from the demo login list to see their dashboard.</span>}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              {d.student.added_by && (
                <Link to={`/counsellor/student/${uid}/check-in`} data-testid="counsellor-start-checkin" className="h-11 px-5 rounded-xl bg-eq text-white text-sm font-medium inline-flex items-center gap-2 hover:bg-eq-dark"><ClipboardList className="h-4 w-4" /> {assessed ? "Run a new check-in" : "Start check-in on this device"}</Link>
              )}
              <button data-testid="counsellor-start-session" onClick={startSession} disabled={openInPerson}
                className="h-11 px-5 rounded-xl bg-white border border-violet-200 text-violet-700 text-sm font-medium inline-flex items-center gap-2 hover:bg-violet-50 disabled:opacity-50"><HandHeart className="h-4 w-4" /> {openInPerson ? "Session in progress" : "Start in-person session"}</button>
            </div>
          </div>
        </Card>
        <Card testid="student-flags">
          <div className="flex flex-wrap items-center gap-3"><SevChip s={d.severity} testid="student-detail-sev" /><span className="text-sm text-slate-500">{d.flags.length ? "Why this student may need support:" : "No warning signs right now."}</span></div>
          {d.flags.length > 0 && <ul className="mt-3 grid sm:grid-cols-2 gap-2">{d.flags.map((f) => <li key={f} className="text-sm text-slate-700 flex gap-2"><AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />{f}</li>)}</ul>}
        </Card>
        {!r ? <Card><p className="text-slate-500">This student hasn&apos;t completed a check-in yet.</p></Card> : (<>
          <div className="grid lg:grid-cols-[1fr_1.2fr] gap-6">
            {!assessed ? (
              <Card title="No digital check-in yet" testid="student-no-assessment">
                <p className="-mt-1 text-sm text-slate-600">This plan was set from your session notes. When the {r.plan_days || 14} days are up, {d.student.name.split(" ")[0]} can book another session or take the digital check-in, and the new report will use your shared notes, the activities you set and what they did.</p>
              </Card>
            ) : (
            <Card title={`Assessment · overall ${r.overall}`} testid="student-scores">
              <p className="-mt-2 mb-3 text-xs text-slate-500">Taken {fmtDay(r.created_at)} · {r.path === 2 ? "Counsellor path recommended" : "Strengthening path"} · higher = less stress</p>
              <div className="space-y-2.5">{r.areas.map((a) => (
                <div key={a.key}><div className="flex justify-between text-sm"><span className="text-slate-700">{a.name}</span><span className={`font-mono text-xs ${a.score < 35 ? "text-rose-600 font-semibold" : a.score < 50 ? "text-amber-700" : "text-slate-500"}`}>{a.score} · {a.level}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-eq-bg overflow-hidden"><div className={`h-full ${a.score < 35 ? "bg-rose-400" : a.score < 50 ? "bg-amber-400" : "bg-eq"}`} style={{ width: `${a.score}%` }} /></div></div>
              ))}</div>
            </Card>
            )}
            <Card title={`${r.plan_days || 14}-day progress`} testid="student-progress">
              <div className="-mt-1 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-eq-bg p-3"><div className="font-serif text-2xl font-bold">{(r.logged_days || []).length}/{r.plan_days || 14}</div><div className="text-xs text-slate-500">check-ins</div></div>
                <div className="rounded-2xl bg-eq-bg p-3"><div className="font-serif text-2xl font-bold">{s1.pct}%</div><div className="text-xs text-slate-500">Week 1 activities</div></div>
                <div className="rounded-2xl bg-eq-bg p-3"><div className="font-serif text-2xl font-bold">{elapsedDays(r) >= 7 ? `${s2.pct}%` : "—"}</div><div className="text-xs text-slate-500">Week 2 activities</div></div>
              </div>
              <p className="mt-4 text-xs font-mono uppercase tracking-wider text-slate-400">Plan activities</p>
              <ol className="mt-1 space-y-1 text-sm text-slate-700">{r.plan.map((a, i) => (
                <li key={a.id} className="flex gap-2 items-center">
                  <span className="font-mono text-xs text-slate-400 shrink-0">{i + 1}</span>{a.name}
                  {a.source === "counsellor" && <span className="ml-auto text-[10px] rounded-full bg-violet-50 text-violet-600 px-2 py-0.5 shrink-0">counsellor</span>}
                </li>
              ))}</ol>
            </Card>
          </div>
          <Card title="Daily record — mood, activities &amp; feedback" testid="student-day-record"><DayTable r={r} /></Card>
        </>)}
        <Card title="Sessions" testid="student-bookings">
          {!d.bookings.length ? <p className="text-sm text-slate-500">No sessions booked or requested.</p> : (
            <div className="space-y-6">
              {d.bookings.map((b) => (
                <div key={b.id} data-testid={`booking-row-${b.id}`} className="rounded-2xl border border-slate-100 p-4">
                  <div className="flex flex-wrap items-center gap-3 justify-between">
                    <div className="text-sm"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[b.status]}`}>{b.status}</span> <span className="ml-2 text-slate-700">{b.slot ? `${fmtDay(b.slot.start)}, ${fmtTime(b.slot.start)} · ${b.slot.mode}` : `Request · prefers ${b.preferred || "any time"}`}</span></div>
                    <BookingActions b={b} slots={slots} onDone={load} />
                  </div>
                  {b.note && <p className="mt-2 text-sm italic text-slate-600">Student: &ldquo;{b.note}&rdquo;</p>}
                  {/* Session workspace — available for all non-cancelled bookings */}
                  {b.status !== "cancelled" && (
                    <SessionWorkspace b={b} studentName={d.student.name} onDone={load} />
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
