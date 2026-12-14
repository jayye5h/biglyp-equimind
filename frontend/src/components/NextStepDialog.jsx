import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles, RefreshCw, Check, ArrowRight, CalendarCheck, HeartHandshake, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { api, errMsg } from "@/lib/api";
import { nextStepsPlan } from "@/lib/progress";
import { BookDialog } from "@/components/home/CounsellorCard";

const COPY = {
  three: {
    title: "Continue with 3 activities a day",
    body: "Keeping all five every day was hard — that's very common. For the next two weeks, focus on a lighter plan of three activities and do them well.",
    canRefresh: true,
  },
  same: {
    title: "Continue with the same 5 activities",
    body: "Your rhythm is working. Keep five activities a day for the next two weeks and let them become automatic.",
    canRefresh: true,
  },
  new: {
    title: "Take up more activities",
    body: "You're doing really well. Keep all five of your habits and add two fresh challenges from your focus areas (7 a day).",
    canRefresh: false,
  },
};

/** Day 15 after a counsellor-set plan: talk to the same counsellor again, or take the digital check-in. */
const CounsellorNextStep = ({ r, open, onClose }) => {
  const [bookOpen, setBookOpen] = useState(false);
  const sn = r.session_notes || {};
  const who = sn.counsellor_name || "your counsellor";
  const ticks = new Set(r.ticks || []);
  const acts = (r.plan || []).map((a, i) => ({ ...a, days: new Set([...ticks].filter((t) => t.startsWith(`${i}-`)).map((t) => t.split("-")[1])).size }));
  return (
    <>
      <Dialog open={open && !bookOpen} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent data-testid="next-step-dialog" className="w-[calc(100%-1.5rem)] max-w-lg max-h-[94vh] overflow-y-auto rounded-[2rem] p-6 sm:p-8 bg-gradient-to-b from-white to-eq-bg border-eq/10">
          <div className="flex justify-center">
            <span className="rounded-full bg-eq-soft text-eq-dark text-xs font-semibold px-3 py-1 inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5" /> You finished your {r.plan_days || 14} days!</span>
          </div>
          <DialogTitle className="mt-3 text-center font-serif text-2xl sm:text-3xl font-bold text-slate-900">What&apos;s your next step?</DialogTitle>
          <DialogDescription className="text-center text-sm text-slate-500">You followed the plan from {who}. Here&apos;s how it went:</DialogDescription>
          <ul data-testid="counsellor-plan-summary" className="mt-4 rounded-2xl bg-white border border-eq/15 p-4 space-y-2">
            {acts.map((a) => (
              <li key={a.id} className="flex justify-between text-sm"><span className="text-slate-700">{a.name}</span><span className="font-mono text-xs text-slate-500">{a.days}/{r.plan_days || 14} days</span></li>
            ))}
          </ul>
          <div className="mt-5 grid gap-3">
            <button data-testid="next-step-counsellor-again" onClick={() => setBookOpen(true)}
              className="w-full flex items-center gap-3 rounded-2xl bg-violet-50 border border-violet-200 px-4 py-4 text-left hover:bg-violet-100 transition-colors">
              <span className="h-10 w-10 shrink-0 rounded-xl bg-violet-100 grid place-items-center"><HeartHandshake className="h-5 w-5 text-violet-600" /></span>
              <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-violet-900">Talk to {who} again</span><span className="block text-xs text-violet-700">Pick a free time with them for your next session</span></span>
              <ArrowRight className="h-4 w-4 text-violet-500 shrink-0" />
            </button>
            <Link to="/check-in" data-testid="next-step-digital-checkin" onClick={onClose}
              className="w-full flex items-center gap-3 rounded-2xl bg-white border-2 border-eq px-4 py-4 text-left hover:bg-eq-bg transition-colors">
              <span className="h-10 w-10 shrink-0 rounded-xl bg-eq-soft grid place-items-center"><ClipboardList className="h-5 w-5 text-eq-dark" /></span>
              <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-slate-900">Take the digital check-in</span><span className="block text-xs text-slate-600">Your new report will use your counsellor&apos;s notes, the activities set and what you did</span></span>
              <ArrowRight className="h-4 w-4 text-eq shrink-0" />
            </Link>
          </div>
          <div className="mt-4 text-center"><button data-testid="next-step-later-btn" onClick={onClose} className="text-sm text-slate-500 hover:text-slate-800">Maybe later</button></div>
        </DialogContent>
      </Dialog>
      <BookDialog open={bookOpen} onClose={() => setBookOpen(false)} onBooked={() => { setBookOpen(false); onClose(); }}
        counsellorId={sn.counsellor_id || r.counsellor_id} counsellorName={sn.counsellor_name} />
    </>
  );
};

export const NextStepDialog = (props) => (props.r.kind === "counsellor_assigned" ? <CounsellorNextStep {...props} /> : <RoundNextStep {...props} />);

const RoundNextStep = ({ r, open, onClose, onStarted }) => {
  const choice = nextStepsPlan(r).path; // "three" | "same" | "new"
  const copy = COPY[choice] || COPY.same;
  const [seed, setSeed] = useState(0);
  const [acts, setActs] = useState(null);
  const [busy, setBusy] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setActs(null);
    api.get(`/reports/${r.id}/round-plan`, { params: { choice, seed } })
      .then((res) => { if (alive) setActs(res.data.activities); })
      .catch(() => { if (alive) setActs([]); });
    return () => { alive = false; };
  }, [open, r.id, choice, seed]);

  const confirm = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/reports/${r.id}/start-round`, { choice, seed });
      toast.success("Your next 14-day round has begun!", { description: "Days 15–28 start today. Your new plan is ready." });
      onStarted(res.data);
    } catch (e) {
      toast.error(errMsg(e));
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
        <DialogContent data-testid="next-step-dialog" className="w-[calc(100%-1.5rem)] max-w-lg max-h-[94vh] overflow-y-auto rounded-[2rem] p-6 sm:p-8 bg-gradient-to-b from-white to-eq-bg border-eq/10">

          {/* Talk to counsellor nudge */}
          <button data-testid="next-step-counsellor-cta" onClick={() => setBookOpen(true)}
            className="w-full flex items-center gap-3 rounded-2xl bg-violet-50 border border-violet-200 px-4 py-3 text-left hover:bg-violet-100 transition-colors group mb-4">
            <span className="h-9 w-9 shrink-0 rounded-xl bg-violet-100 grid place-items-center group-hover:bg-violet-200 transition-colors">
              <HeartHandshake className="h-5 w-5 text-violet-600" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-violet-800">Not sure what&apos;s right for you?</p>
              <p className="text-xs text-violet-600">Talk it through with your counsellor — book a free session</p>
            </div>
            <ArrowRight className="h-4 w-4 text-violet-500 shrink-0" />
          </button>

          <div className="flex justify-center">
            <span className="rounded-full bg-eq-soft text-eq-dark text-xs font-semibold px-3 py-1 inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5" /> You finished your 14 days!</span>
          </div>
          <DialogTitle className="mt-3 text-center font-serif text-2xl sm:text-3xl font-bold text-slate-900">What&apos;s your next step?</DialogTitle>
          <DialogDescription className="text-center text-sm text-slate-500">
            Based on how your plan went, here&apos;s what we recommend for your next two weeks (Days 15–28).
          </DialogDescription>

          <div data-testid={`next-step-recommended-${choice}`} className="mt-5 rounded-2xl border-2 border-eq bg-white p-5 relative">
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-eq text-white text-[11px] leading-4 font-semibold px-3 py-1">Recommended for you</span>
            <h3 className="mt-1 font-serif text-xl font-bold text-slate-900">{copy.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-slate-700">{copy.body}</p>
          </div>

          <div className="mt-4 rounded-2xl bg-white border border-eq/15 p-5">
            <div className="flex items-center justify-between">
              <h4 className="font-mono text-[12px] uppercase tracking-widest text-eq-dark">Your activities</h4>
              {copy.canRefresh && (
                <button data-testid="next-step-refresh-btn" onClick={() => setSeed((s) => s + 1)} disabled={acts === null}
                  className="text-xs text-eq hover:text-eq-dark inline-flex items-center gap-1.5 disabled:opacity-40">
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh activities
                </button>
              )}
            </div>
            {acts === null ? (
              <div className="mt-4 h-24 rounded-xl bg-slate-50 animate-pulse" />
            ) : (
              <ul data-testid="next-step-activities" className="mt-4 space-y-3">
                {acts.map((a) => (
                  <li key={a.id} className="flex gap-3 items-start">
                    <span className="mt-0.5 h-6 w-6 shrink-0 rounded-full bg-eq text-white grid place-items-center"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
                    <div className="min-w-0"><p className="font-semibold text-[15px] text-slate-900">{a.name} <span className="text-xs font-normal text-slate-500">· {a.time}</span></p></div>
                  </li>
                ))}
              </ul>
            )}
            {copy.canRefresh && <p className="mt-3 text-xs text-slate-400">Not quite right? Tap "Refresh activities" to swap in a fresh set from your focus areas.</p>}
          </div>

          <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
            <button data-testid="next-step-later-btn" onClick={onClose} disabled={busy} className="text-sm text-slate-500 hover:text-slate-800 disabled:opacity-40">Maybe later</button>
            <button data-testid="next-step-confirm-btn" onClick={confirm} disabled={busy || acts === null}
              className="h-12 px-6 rounded-full bg-eq text-white font-medium inline-flex items-center justify-center gap-2 hover:bg-eq-dark disabled:opacity-40 transition-colors">
              <CalendarCheck className="h-4 w-4" /> {busy ? "Starting…" : "Start my next 14 days"} <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <BookDialog open={bookOpen} onClose={() => setBookOpen(false)} onBooked={() => { setBookOpen(false); onClose(); }} />
    </>
  );
};
