import { useCallback, useEffect, useMemo, useState } from "react";
import { HeartHandshake, CalendarClock, MapPin, X, ShieldCheck, Send, RefreshCw, MessageSquare, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { api, errMsg } from "@/lib/api";
import { useBrand } from "@/lib/theme";

const TZ = { timeZone: "Asia/Kolkata" };
export const fmtDay = (iso) => new Date(iso).toLocaleDateString("en-IN", { ...TZ, weekday: "short", day: "numeric", month: "short" });
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString("en-IN", { ...TZ, hour: "numeric", minute: "2-digit" });
export const STATUS_TONE = { pending: "bg-amber-50 text-amber-800", confirmed: "bg-eq-soft text-eq-dark", completed: "bg-slate-100 text-slate-600", cancelled: "bg-rose-50 text-rose-700" };
const STATUS_L = { pending: "Request sent", confirmed: "Confirmed", completed: "Completed", cancelled: "Cancelled" };

const Consent = () => (
  <p data-testid="counsellor-visibility-note" className="flex gap-2 text-xs text-slate-500"><ShieldCheck className="h-4 w-4 text-eq shrink-0" />Your {useBrand().counsellor.split(" ")[0]} counsellor can see your report, 14-day progress and daily feedback to prepare for your session and to support you.</p>
);

export const BookDialog = ({ open, onClose, onBooked, counsellorId, counsellorName }) => {
  const [slots, setSlots] = useState(null);
  const [pick, setPick] = useState(null);
  const [note, setNote] = useState("");
  const [mode, setMode] = useState("slot");
  const [preferred, setPreferred] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setPick(null); setNote(""); setMode("slot"); setPreferred("");
    api.get("/counselling/slots").then((r) => setSlots(counsellorId ? r.data.filter((s) => s.counsellor_id === counsellorId) : r.data)).catch(() => setSlots([]));
  }, [open, counsellorId]);
  const days = useMemo(() => {
    const g = {};
    (slots || []).forEach((s) => { (g[fmtDay(s.start)] ||= []).push(s); });
    return Object.entries(g);
  }, [slots]);
  const submit = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/counselling/bookings", mode === "slot" ? { slot_id: pick.id, note } : { note, preferred, ...(counsellorId ? { counsellor_id: counsellorId } : {}) });
      toast.success(mode === "slot" ? "Your session is booked" : "Request sent to your counsellor", { description: mode === "slot" ? `${fmtDay(data.slot.start)}, ${fmtTime(data.slot.start)} · ${data.slot.mode}` : "They'll pick a time and confirm it with you." });
      onBooked();
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
      if (mode === "slot") api.get("/counselling/slots").then((r) => setSlots(counsellorId ? r.data.filter((s) => s.counsellor_id === counsellorId) : r.data));
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent data-testid="booking-dialog" className="w-[calc(100%-1.5rem)] max-w-xl max-h-[92vh] overflow-y-auto rounded-[2rem] p-6 sm:p-8">
        <DialogTitle className="font-serif text-2xl">{counsellorName ? `Talk to ${counsellorName} again` : "Talk to a counsellor"}</DialogTitle>
        <DialogDescription className="text-slate-600">Reaching out is a strong, brave step. Pick a time that suits you.</DialogDescription>
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-2xl bg-eq-bg p-1">
          {[["slot", "Pick a time"], ["request", "Send a request"]].map(([k, l]) => (
            <button key={k} data-testid={`booking-mode-${k}`} onClick={() => setMode(k)} className={`h-10 rounded-xl text-sm font-medium transition-colors ${mode === k ? "bg-white shadow-sm text-eq-dark" : "text-slate-500"}`}>{l}</button>
          ))}
        </div>
        {mode === "slot" ? (
          <div className="mt-3 space-y-4">
            {slots === null ? <div className="h-32 rounded-2xl bg-slate-50 animate-pulse" /> : !slots.length ? (
              <p className="text-sm text-slate-600">No open times right now. Send a request instead and your counsellor will find a time for you.</p>
            ) : days.map(([day, list]) => (
              <div key={day}>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{day}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {list.map((s) => (
                    <button key={s.id} data-testid={`slot-${s.id}`} onClick={() => setPick(s)} title={s.mode}
                      className={`h-10 px-4 rounded-xl text-sm border transition-colors ${pick?.id === s.id ? "bg-eq text-white border-eq" : "bg-white border-eq/25 text-slate-700 hover:border-eq/60"}`}>{fmtTime(s.start)}</button>
                  ))}
                </div>
              </div>
            ))}
            {pick && <p data-testid="slot-picked" className="text-sm text-slate-700 inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-eq" /> {fmtDay(pick.start)}, {fmtTime(pick.start)} · {pick.minutes} min · {pick.mode} · {pick.counsellor_name}</p>}
          </div>
        ) : (
          <label className="mt-3 block"><span className="text-sm text-slate-600">When usually suits you?</span>
            <input data-testid="booking-preferred" maxLength={120} value={preferred} onChange={(e) => setPreferred(e.target.value)} placeholder="e.g. Weekday evenings after 5 pm"
              className="mt-1 w-full h-11 rounded-xl border border-eq/20 px-3 text-sm outline-none focus:ring-2 focus:ring-eq" /></label>
        )}
        <label className="mt-3 block"><span className="text-sm text-slate-600">What would you like to talk about? <span className="text-slate-400">(optional)</span></span>
          <textarea data-testid="booking-note" maxLength={600} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Share as much or as little as you like"
            className="mt-1 w-full rounded-xl border border-eq/20 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-eq resize-none" /></label>
        <div className="mt-3"><Consent /></div>
        <button data-testid="booking-submit-btn" disabled={busy || (mode === "slot" && !pick)} onClick={submit}
          className="mt-4 w-full h-12 rounded-2xl bg-eq text-white font-medium inline-flex items-center justify-center gap-2 hover:bg-eq-dark disabled:opacity-40 transition-colors">
          {mode === "slot" ? <><CalendarClock className="h-4 w-4" /> Confirm booking</> : <><Send className="h-4 w-4" /> Send request</>}
        </button>
      </DialogContent>
    </Dialog>
  );
};

export const CounsellorCard = () => {
  const [mine, setMine] = useState(null);
  const [open, setOpen] = useState(false);
  const [rescheduleFor, setRescheduleFor] = useState(null);
  const [slots, setSlots] = useState(null);
  const [pickSlot, setPickSlot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const load = useCallback(() => api.get("/counselling/my").then((r) => setMine(r.data)).catch(() => setMine([])), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!rescheduleFor) return;
    setPickSlot(null);
    api.get("/counselling/slots").then((r) => setSlots(r.data)).catch(() => setSlots([]));
  }, [rescheduleFor]);
  const [expandedNotes, setExpandedNotes] = useState({});
  const all = mine || [];
  const active = all.filter((b) => b.status === "pending" || b.status === "confirmed");
  const history = all.filter((b) => b.status === "completed" || b.status === "cancelled");
  // Show notes from the most recent booking that has a counsellor discussion — any status
  const upcoming = useMemo(() => all.find((b) => b.status === "confirmed" && b.slot && new Date(b.slot.start) > new Date()), [all]);
  const latestNotes = useMemo(() => all.find((b) => b.discussion?.trim()), [all]);
  const cancel = async (b) => {
    try { await api.post(`/counselling/bookings/${b.id}/cancel`); toast("Booking cancelled"); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const reschedule = async () => {
    if (!pickSlot || !rescheduleFor) return;
    setBusy(true);
    try {
      await api.post(`/counselling/bookings/${rescheduleFor.id}/reschedule`, { slot_id: pickSlot });
      toast.success("Session rescheduled");
      setRescheduleFor(null);
      load();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const days = useMemo(() => {
    const g = {};
    (slots || []).filter((s) => !s.booked_by && new Date(s.start) > new Date()).forEach((s) => { (g[fmtDay(s.start)] ||= []).push(s); });
    return Object.entries(g);
  }, [slots]);
  return (
    <section data-testid="counsellor-card" className="rounded-[2rem] bg-white border border-eq/10 p-5 sm:p-7">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <span className="h-14 w-14 shrink-0 rounded-2xl bg-violet-50 grid place-items-center"><HeartHandshake className="h-7 w-7 text-violet-600" /></span>
        <div className="flex-1">
          <h2 className="font-serif text-2xl font-bold text-slate-900">Talk to a counsellor</h2>
          <p className="text-sm text-slate-600">A safe, confidential space to talk things through. You don&apos;t need a reason bigger than &ldquo;I&apos;d like to talk&rdquo;.</p>
        </div>
        {active.length < 2 && <button data-testid="book-session-btn" onClick={() => setOpen(true)} className="h-11 px-5 rounded-xl bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 transition-colors">Book a session</button>}
      </div>

      {/* ── Upcoming session highlight ── */}
      {upcoming && (
        <div data-testid="upcoming-session-banner" className="mt-5 rounded-2xl bg-gradient-to-r from-violet-50 to-eq-bg border border-violet-200 px-4 py-4">
          <div className="flex items-start gap-3">
            <CalendarClock className="h-5 w-5 text-violet-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-500">Your next session</p>
              <p data-testid="upcoming-session-datetime" className="mt-0.5 font-semibold text-slate-900">
                {fmtDay(upcoming.slot.start)}, {fmtTime(upcoming.slot.start)}
              </p>
              <p className="text-sm text-slate-600 mt-0.5">
                {upcoming.slot.minutes} min · {upcoming.slot.mode}
                {upcoming.counsellor_name && <> · with <span className="font-medium">{upcoming.counsellor_name}</span></>}
              </p>
            </div>
            <button data-testid="upcoming-reschedule-btn" onClick={() => setRescheduleFor(upcoming)}
              className="shrink-0 text-xs text-violet-600 hover:text-violet-800 inline-flex items-center gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Reschedule
            </button>
          </div>
        </div>
      )}

      {/* ── Counsellor session notes (most recent session with discussion — any status) ── */}
      {latestNotes && (
        <div data-testid="counsellor-session-notes" className="mt-4 rounded-2xl bg-eq-bg/60 border border-eq/15 px-4 py-4">
          <div className="flex items-start gap-3">
            <MessageSquare className="h-5 w-5 text-eq shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-eq">From your counsellor</p>
              {latestNotes.counsellor_name && (
                <p className="text-xs text-slate-500 mt-0.5">{latestNotes.counsellor_name} · {fmtDay(latestNotes.slot?.start || latestNotes.created_at)}</p>
              )}
              <div className={`mt-2 text-sm text-slate-700 leading-relaxed ${notesExpanded ? "" : "line-clamp-3"}`}
                data-testid="counsellor-notes-text">
                {latestNotes.discussion}
              </div>
              {latestNotes.discussion.length > 180 && (
                <button onClick={() => setNotesExpanded(e => !e)}
                  className="mt-1.5 text-xs text-eq inline-flex items-center gap-0.5 hover:underline">
                  {notesExpanded ? <><ChevronUp className="h-3 w-3" /> Show less</> : <><ChevronDown className="h-3 w-3" /> Read more</>}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Pending / other active bookings ── */}
      {active.length > 0 && (
        <div className="mt-5 space-y-2">
          {active.map((b) => (
            <div key={b.id} data-testid={`my-booking-${b.id}`} className="rounded-2xl bg-eq-bg/60 border border-eq/10 px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[b.status]}`}>{STATUS_L[b.status]}</span>
              <span className="flex-1 text-slate-700">{b.slot ? <><b>{fmtDay(b.slot.start)}, {fmtTime(b.slot.start)}</b> · {b.slot.mode} · {b.counsellor_name}</> : <>Waiting for {b.counsellor_name || "your counsellor"} to pick a time{b.preferred ? ` (you suggested: ${b.preferred})` : ""}</>}</span>
              <div className="flex items-center gap-2">
                {b.status === "confirmed" && (
                  <button data-testid={`reschedule-booking-${b.id}`} onClick={() => setRescheduleFor(b)}
                    className="text-xs text-violet-600 hover:text-violet-800 inline-flex items-center gap-1"><RefreshCw className="h-3.5 w-3.5" /> Reschedule</button>
                )}
                <button data-testid={`cancel-booking-${b.id}`} onClick={() => cancel(b)} className="text-xs text-slate-500 hover:text-rose-600 inline-flex items-center gap-1"><X className="h-3.5 w-3.5" /> Cancel</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Session history (completed + cancelled sessions) ── */}
      {history.length > 0 && (
        <div data-testid="session-history" className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Session history</p>
          <div className="space-y-2">
            {history.map((b) => {
              const noteOpen = expandedNotes[b.id];
              return (
                <div key={b.id} data-testid={`history-booking-${b.id}`}
                  className="rounded-2xl border border-slate-100 bg-slate-50/50 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[b.status]}`}>{STATUS_L[b.status]}</span>
                    <span className="text-slate-600">
                      {b.slot ? <><b>{fmtDay(b.slot.start)}</b>, {fmtTime(b.slot.start)} · {b.slot.mode}</> : fmtDay(b.created_at)}
                    </span>
                    {b.counsellor_name && <span className="text-slate-500">· {b.counsellor_name}</span>}
                  </div>
                  {b.discussion?.trim() && (
                    <div className="mt-2">
                      <div className={`text-sm text-slate-700 leading-relaxed ${noteOpen ? "" : "line-clamp-2"}`}
                        data-testid={`history-discussion-${b.id}`}>
                        {b.discussion}
                      </div>
                      <button onClick={() => setExpandedNotes(prev => ({ ...prev, [b.id]: !noteOpen }))}
                        className="mt-1 text-xs text-eq inline-flex items-center gap-0.5 hover:underline">
                        {noteOpen ? <><ChevronUp className="h-3 w-3" /> Show less</> : <><ChevronDown className="h-3 w-3" /> Read counsellor&apos;s notes</>}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Reschedule picker */}
      <Dialog open={!!rescheduleFor} onOpenChange={(o) => { if (!o) setRescheduleFor(null); }}>
        <DialogContent data-testid="reschedule-dialog" className="w-[calc(100%-1.5rem)] max-w-md rounded-[2rem] p-6">
          <DialogTitle className="font-serif text-xl">Pick a new time</DialogTitle>
          <DialogDescription className="text-sm text-slate-500">Choose a free slot to move your session to.</DialogDescription>
          {slots === null ? <div className="h-24 rounded-xl bg-slate-50 animate-pulse" /> :
            !days.length ? <p className="text-sm text-slate-500">No free slots right now. Ask your counsellor to add more.</p> :
            days.map(([day, list]) => (
              <div key={day} className="mt-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{day}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {list.map((s) => (
                    <button key={s.id} data-testid={`reschedule-slot-${s.id}`} onClick={() => setPickSlot(s.id)}
                      className={`h-10 px-4 rounded-xl text-sm border transition-colors ${pickSlot === s.id ? "bg-violet-600 text-white border-violet-600" : "bg-white border-eq/25 text-slate-700 hover:border-eq/60"}`}>
                      {fmtTime(s.start)}
                    </button>
                  ))}
                </div>
              </div>
            ))
          }
          <button data-testid="reschedule-confirm-btn" disabled={!pickSlot || busy} onClick={reschedule}
            className="mt-5 w-full h-11 rounded-2xl bg-violet-600 text-white font-medium disabled:opacity-40">
            {busy ? "Rescheduling…" : "Confirm new time"}
          </button>
        </DialogContent>
      </Dialog>
      <div className="mt-4"><Consent /></div>
      <BookDialog open={open} onClose={() => setOpen(false)} onBooked={load} />
    </section>
  );
};
