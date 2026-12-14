import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock, MessageSquare, ChevronDown, ChevronUp,
  HeartHandshake, Clock, CalendarDays, Sparkles, RefreshCw,
  X, Send, ShieldCheck, FileText,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { fmtDay, fmtTime, STATUS_TONE, BookDialog } from "@/components/home/CounsellorCard";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { planIcons } from "@/components/report/PlanTrack";

const STATUS_L = {
  pending: "Request sent",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

/* ── compact activity card for counsellor-assigned activities ── */
const ActivityCard = ({ a, i, icon }) => (
  <div data-testid={`counsellor-activity-${i}`}
    className="rounded-2xl border border-eq/10 bg-white p-4 flex items-start gap-4">
    <div className="h-12 w-12 shrink-0 rounded-xl bg-eq-bg flex items-center justify-center">
      <img src={icon} alt="" className="h-9 w-9 object-contain" />
    </div>
    <div className="flex-1 min-w-0">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 h-5 w-5 shrink-0 rounded-md bg-eq text-white text-xs font-bold grid place-items-center">{i + 1}</span>
        <h3 className="font-semibold text-slate-900 text-sm leading-snug">{a.name}</h3>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-slate-500">
        <span className="flex gap-1 items-center"><Clock className="h-3 w-3" /> {a.time}</span>
        <span className="flex gap-1 items-center"><CalendarDays className="h-3 w-3" /> {a.when}</span>
      </div>
      {a.why && <p className="mt-1.5 text-xs text-slate-600 italic leading-relaxed">{a.why}</p>}
      {(a.steps || []).length > 0 && (
        <ol className="mt-2 space-y-0.5 pl-0">
          {a.steps.map((s, k) => (
            <li key={k} className="flex gap-1.5 text-xs text-slate-600">
              <span className="text-slate-400 shrink-0">{k + 1}.</span>{s}
            </li>
          ))}
        </ol>
      )}
    </div>
  </div>
);

/* ── reschedule dialog reused from card ── */
const RescheduleDialog = ({ booking, open, onClose, onDone }) => {
  const [slots, setSlots] = useState(null);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setPick(null);
    api.get("/counselling/slots").then((r) => setSlots(r.data)).catch(() => setSlots([]));
  }, [open]);
  const days = useMemo(() => {
    const g = {};
    (slots || []).filter((s) => !s.booked_by && new Date(s.start) > new Date())
      .forEach((s) => { (g[fmtDay(s.start)] ||= []).push(s); });
    return Object.entries(g);
  }, [slots]);
  const submit = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      await api.post(`/counselling/bookings/${booking.id}/reschedule`, { slot_id: pick });
      toast.success("Session rescheduled");
      onDone();
      onClose();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent data-testid="cs-reschedule-dialog" className="w-[calc(100%-1.5rem)] max-w-md rounded-[2rem] p-6">
        <DialogTitle className="font-serif text-xl">Pick a new time</DialogTitle>
        <DialogDescription className="text-sm text-slate-500">Choose a free slot to move your session to.</DialogDescription>
        {slots === null ? <div className="h-24 rounded-xl bg-slate-50 animate-pulse" /> :
          !days.length ? <p className="text-sm text-slate-500">No free slots available. Ask your counsellor to add more.</p> :
          days.map(([day, list]) => (
            <div key={day} className="mt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{day}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {list.map((s) => (
                  <button key={s.id} data-testid={`cs-slot-${s.id}`} onClick={() => setPick(s.id)}
                    className={`h-10 px-4 rounded-xl text-sm border transition-colors ${pick === s.id ? "bg-violet-600 text-white border-violet-600" : "bg-white border-eq/25 text-slate-700 hover:border-eq/60"}`}>
                    {fmtTime(s.start)}
                  </button>
                ))}
              </div>
            </div>
          ))
        }
        <button data-testid="cs-reschedule-confirm" disabled={!pick || busy} onClick={submit}
          className="mt-5 w-full h-11 rounded-2xl bg-violet-600 text-white font-medium disabled:opacity-40">
          {busy ? "Rescheduling…" : "Confirm new time"}
        </button>
      </DialogContent>
    </Dialog>
  );
};

/* ── single session row in the history list ── */
const SessionRow = ({ b, onReschedule, onCancel }) => {
  const [open, setOpen] = useState(false);
  const hasNotes = !!b.discussion?.trim();
  return (
    <div data-testid={`cs-session-${b.id}`}
      className="rounded-2xl border border-slate-100 bg-white px-4 py-4 space-y-2">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[b.status]}`}>
            {STATUS_L[b.status]}
          </span>
          <span className="text-sm text-slate-700">
            {b.slot
              ? <><b>{fmtDay(b.slot.start)}</b>, {fmtTime(b.slot.start)} · {b.slot.mode}</>
              : <span className="text-slate-500">Waiting for a time to be set</span>}
          </span>
          {b.counsellor_name && (
            <span className="text-xs text-slate-500">· {b.counsellor_name}</span>
          )}
        </div>
        {/* Actions for active sessions */}
        {(b.status === "pending" || b.status === "confirmed") && (
          <div className="flex items-center gap-2">
            {b.status === "confirmed" && (
              <button data-testid={`cs-reschedule-${b.id}`} onClick={() => onReschedule(b)}
                className="text-xs text-violet-600 hover:text-violet-800 inline-flex items-center gap-1">
                <RefreshCw className="h-3.5 w-3.5" /> Reschedule
              </button>
            )}
            <button data-testid={`cs-cancel-${b.id}`} onClick={() => onCancel(b)}
              className="text-xs text-slate-400 hover:text-rose-600 inline-flex items-center gap-1">
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
        )}
      </div>
      {/* Student note */}
      {b.note && (
        <p className="text-xs text-slate-500 italic ml-1">&ldquo;{b.note}&rdquo;</p>
      )}
      {/* Counsellor discussion notes */}
      {hasNotes && (
        <div className="mt-1 rounded-xl bg-eq-bg/60 border border-eq/10 px-3 py-2.5">
          <div className="flex items-start gap-2">
            <MessageSquare className="h-3.5 w-3.5 text-eq shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-eq mb-1">Counsellor&apos;s notes</p>
              <div data-testid={`cs-discussion-${b.id}`}
                className={`text-sm text-slate-700 leading-relaxed ${open ? "" : "line-clamp-2"}`}>
                {b.discussion}
              </div>
              {b.discussion.length > 120 && (
                <button onClick={() => setOpen(o => !o)}
                  className="mt-1 text-xs text-eq inline-flex items-center gap-0.5 hover:underline">
                  {open ? <><ChevronUp className="h-3 w-3" /> Show less</> : <><ChevronDown className="h-3 w-3" /> Read full notes</>}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ── main counsellor sessions page ── */
export const CounsellorSessions = ({ latestReport }) => {
  const [bookings, setBookings] = useState(null);
  const [bookOpen, setBookOpen] = useState(false);
  const [rescheduleFor, setRescheduleFor] = useState(null);

  const load = useCallback(() =>
    api.get("/counselling/my").then((r) => setBookings(r.data)).catch(() => setBookings([])),
    []);
  useEffect(() => { load(); }, [load]);

  const all = bookings || [];
  const upcoming = useMemo(() =>
    all.find((b) => b.status === "confirmed" && b.slot && new Date(b.slot.start) > new Date()),
    [all]);
  const sortedAll = useMemo(() =>
    [...all].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)),
    [all]);

  const counsellorPlan = latestReport?.kind === "counsellor_assigned"
    ? (latestReport?.plan || []) : [];
  const planIcs = useMemo(() => planIcons(counsellorPlan), [counsellorPlan]);

  const cancel = async (b) => {
    try {
      await api.post(`/counselling/bookings/${b.id}/cancel`);
      toast("Booking cancelled");
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div data-testid="counsellor-sessions-tab" className="space-y-6">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900">Your counsellor</h2>
          <p className="text-slate-600 text-sm mt-1">
            A safe, confidential space to talk. All your sessions, notes and assigned activities are shown here.
          </p>
        </div>
        <button data-testid="cs-book-btn" onClick={() => setBookOpen(true)}
          className="self-start sm:self-auto h-11 px-5 rounded-xl bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 inline-flex items-center gap-2 transition-colors">
          <HeartHandshake className="h-4 w-4" /> Book a session
        </button>
      </div>

      {bookings === null && (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-white/60 animate-pulse" />)}
        </div>
      )}

      {bookings !== null && (
        <>
          {/* ── Upcoming confirmed session ── */}
          {upcoming && (
            <section data-testid="cs-upcoming-section" className="rounded-2xl bg-gradient-to-r from-violet-50 to-eq-bg border border-violet-200 px-5 py-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-500 mb-2">Your next session</p>
              <div className="flex flex-wrap items-start gap-4 justify-between">
                <div>
                  <p data-testid="cs-upcoming-datetime" className="font-semibold text-slate-900 text-lg">
                    {fmtDay(upcoming.slot.start)}, {fmtTime(upcoming.slot.start)}
                  </p>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {upcoming.slot.minutes} min · {upcoming.slot.mode}
                    {upcoming.counsellor_name && <> · with <b>{upcoming.counsellor_name}</b></>}
                  </p>
                </div>
                <button data-testid="cs-upcoming-reschedule" onClick={() => setRescheduleFor(upcoming)}
                  className="h-9 px-4 rounded-xl text-sm border border-violet-300 text-violet-700 hover:bg-violet-100 inline-flex items-center gap-1.5">
                  <RefreshCw className="h-3.5 w-3.5" /> Reschedule
                </button>
              </div>
              {upcoming.discussion?.trim() && (
                <div className="mt-3 pt-3 border-t border-violet-200">
                  <p className="text-xs font-semibold text-violet-700 mb-1">Counsellor&apos;s notes</p>
                  <p className="text-sm text-slate-700">{upcoming.discussion}</p>
                </div>
              )}
            </section>
          )}

          {/* ── Counsellor-assigned activities plan ── */}
          {counsellorPlan.length > 0 && (
            <section data-testid="cs-assigned-plan">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-violet-600" />
                  <h3 className="font-serif text-xl font-bold text-slate-900">Your counsellor&apos;s plan</h3>
                </div>
                <Link to={`/report/${latestReport.id}#plan`} data-testid="cs-view-full-plan"
                  className="text-xs text-eq hover:underline inline-flex items-center gap-1">
                  <FileText className="h-3.5 w-3.5" /> Full report
                </Link>
              </div>
              <p className="text-sm text-slate-600 mb-4">
                These {counsellorPlan.length} activities were assigned by your counsellor based on your session. Add them to your daily check-in each day.
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                {counsellorPlan.map((a, i) => (
                  <ActivityCard key={a.id || i} a={a} i={i} icon={planIcs[i] || "/report-art/ic_check.webp"} />
                ))}
              </div>
            </section>
          )}

          {/* ── All sessions list ── */}
          {sortedAll.length > 0 ? (
            <section data-testid="cs-all-sessions">
              <h3 className="font-serif text-xl font-bold text-slate-900 mb-3">Session records</h3>
              <div className="space-y-3">
                {sortedAll.map((b) => (
                  <SessionRow key={b.id} b={b}
                    onReschedule={(booking) => setRescheduleFor(booking)}
                    onCancel={cancel} />
                ))}
              </div>
            </section>
          ) : (
            <section data-testid="cs-empty-state" className="rounded-[2rem] border-2 border-dashed border-eq/20 py-14 text-center">
              <HeartHandshake className="h-12 w-12 text-eq/40 mx-auto mb-3" />
              <h3 className="font-serif text-2xl font-bold text-slate-800">No sessions yet</h3>
              <p className="text-slate-500 text-sm mt-2 max-w-xs mx-auto">
                Book your first counsellor session. It&apos;s a brave, positive step.
              </p>
              <button data-testid="cs-empty-book-btn" onClick={() => setBookOpen(true)}
                className="mt-6 h-11 px-6 rounded-xl bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 inline-flex items-center gap-2">
                <CalendarClock className="h-4 w-4" /> Book a session
              </button>
            </section>
          )}

          {/* Consent notice */}
          <p className="flex gap-2 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-eq shrink-0" />
            Your counsellor can see your report, 14-day progress and daily feedback to support you better.
          </p>
        </>
      )}

      <BookDialog open={bookOpen} onClose={() => setBookOpen(false)} onBooked={load} />
      {rescheduleFor && (
        <RescheduleDialog
          booking={rescheduleFor} open={!!rescheduleFor}
          onClose={() => setRescheduleFor(null)} onDone={load} />
      )}
    </div>
  );
};
