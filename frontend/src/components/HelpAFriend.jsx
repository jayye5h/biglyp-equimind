import { useEffect, useState } from "react";
import { HeartHandshake, ShieldCheck, Plus, Inbox, Clock, Megaphone, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, fmtDate } from "@/lib/api";

const STEPS = [
  { key: "received", label: "Received", icon: Inbox },
  { key: "raised", label: "Raised to concerned authority", icon: Megaphone },
  { key: "connected", label: "Connected", icon: CheckCircle2 },
];
const STEP_INDEX = { received: 0, raised: 1, connected: 2 };

const StatusTracker = ({ status }) => {
  const cur = STEP_INDEX[status] ?? 0;
  return (
    <div data-testid="concern-status" className="mt-4 flex items-center">
      {STEPS.map((s, i) => {
        const done = i <= cur;
        return (
          <div key={s.key} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center">
              <span className={`h-9 w-9 rounded-full grid place-items-center ${done ? "bg-eq text-white" : "bg-slate-100 text-slate-400"}`}><s.icon className="h-4 w-4" /></span>
              <span className={`mt-1.5 text-[11px] text-center max-w-[92px] leading-tight ${done ? "text-eq-dark font-semibold" : "text-slate-400"}`}>{s.label}</span>
            </div>
            {i < STEPS.length - 1 && <div className={`h-0.5 flex-1 mx-1 ${i < cur ? "bg-eq" : "bg-slate-200"}`} />}
          </div>
        );
      })}
    </div>
  );
};

const ConcernForm = ({ onDone, onCancel, showCancel, programme }) => {
  const isUni = programme === "equimind";
  const isSchool = programme === "mindmellow" || programme === "mindedge";
  const [f, setF] = useState({ friend_name: "", relationship: "", friend_contact: "", concern: "", friend_department: "", friend_class: "" });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async () => {
    if (!f.friend_name.trim() || f.concern.trim().length < 3) { toast.error("Please add your friend's name and what you're worried about."); return; }
    setBusy(true);
    try {
      await api.post("/friend-concerns", f);
      toast.success("Thank you for looking out for your friend.", { description: "A counsellor has been notified and will review this." });
      onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div data-testid="concern-form" className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block text-sm">
          <span className="text-slate-600">Friend&apos;s name <span className="text-rose-500">*</span></span>
          <input data-testid="friend-name-input" value={f.friend_name} onChange={set("friend_name")} maxLength={120}
            className="mt-1 w-full h-11 rounded-xl border border-eq/20 bg-white px-3 outline-none focus:ring-2 focus:ring-eq" placeholder="Who are you worried about?" />
        </label>
        <label className="block text-sm">
          <span className="text-slate-600">How do you know them? <span className="text-slate-400">(optional)</span></span>
          <input data-testid="friend-relationship-input" value={f.relationship} onChange={set("relationship")} maxLength={80}
            className="mt-1 w-full h-11 rounded-xl border border-eq/20 bg-white px-3 outline-none focus:ring-2 focus:ring-eq" placeholder="e.g. Classmate, roommate, junior" />
        </label>
      </div>
      {/* Programme-specific field */}
      {(isUni || isSchool) && (
        <label className="block text-sm">
          {isUni ? (
            <>
              <span className="text-slate-600">Friend&apos;s department <span className="text-slate-400">(optional)</span></span>
              <input data-testid="friend-department-input" value={f.friend_department} onChange={set("friend_department")} maxLength={120}
                className="mt-1 w-full h-11 rounded-xl border border-eq/20 bg-white px-3 outline-none focus:ring-2 focus:ring-eq" placeholder="e.g. Computer Science, MBA, B.Tech Civil" />
            </>
          ) : (
            <>
              <span className="text-slate-600">Friend&apos;s class <span className="text-slate-400">(optional)</span></span>
              <input data-testid="friend-class-input" value={f.friend_class} onChange={set("friend_class")} maxLength={80}
                className="mt-1 w-full h-11 rounded-xl border border-eq/20 bg-white px-3 outline-none focus:ring-2 focus:ring-eq" placeholder="e.g. Class 11-A, Grade 9-B" />
            </>
          )}
        </label>
      )}
      <label className="block text-sm">
        <span className="text-slate-600">Contact details <span className="text-slate-400">(optional — helps the counsellor reach them)</span></span>
        <input data-testid="friend-contact-input" value={f.friend_contact} onChange={set("friend_contact")} maxLength={160}
          className="mt-1 w-full h-11 rounded-xl border border-eq/20 bg-white px-3 outline-none focus:ring-2 focus:ring-eq" placeholder="Phone, email, roll no., or where they're usually found" />
      </label>
      <label className="block text-sm">
        <span className="text-slate-600">What makes you think they&apos;re struggling? <span className="text-rose-500">*</span></span>
        <textarea data-testid="friend-concern-input" value={f.concern} onChange={set("concern")} maxLength={2000} rows={4}
          className="mt-1 w-full rounded-xl border border-eq/20 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-eq resize-none"
          placeholder="Share what you've noticed — changes in mood, sleep, eating, withdrawing, things they've said. The more you share, the better the counsellor can help." />
      </label>
      <div className="rounded-2xl bg-eq-bg border border-eq/15 p-4 flex gap-3">
        <ShieldCheck className="h-5 w-5 text-eq shrink-0 mt-0.5" />
        <p className="text-sm text-slate-600"><b className="text-slate-800">This will be shared with the counsellor</b> for appropriate intervention if required. You&apos;re not getting your friend in trouble — you&apos;re helping them get support.</p>
      </div>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
        {showCancel && <button data-testid="concern-cancel-btn" onClick={onCancel} className="h-11 px-5 rounded-xl text-sm text-slate-600 hover:text-slate-900">Cancel</button>}
        <button data-testid="concern-submit-btn" onClick={submit} disabled={busy}
          className="h-11 px-6 rounded-xl bg-eq text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-eq-dark disabled:opacity-40">
          <HeartHandshake className="h-4 w-4" /> {busy ? "Sending…" : "Share this concern"}
        </button>
      </div>
    </div>
  );
};

export const HelpAFriend = ({ programme }) => {
  const [rows, setRows] = useState(null);
  const [adding, setAdding] = useState(false);
  const load = () => api.get("/friend-concerns").then((r) => setRows(r.data)).catch(() => setRows([]));
  useEffect(() => { load(); }, []);
  const hasRows = rows && rows.length > 0;

  return (
    <div className="space-y-6" data-testid="help-a-friend">
      <section className="rounded-[2rem] bg-gradient-to-b from-white to-eq-bg border border-eq/10 p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="h-12 w-12 rounded-2xl bg-eq-soft text-eq-dark grid place-items-center"><HeartHandshake className="h-6 w-6" /></span>
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900">Help a Friend</h2>
            <p className="text-sm text-slate-600">Worried about someone? Share it privately and a counsellor will reach out.</p>
          </div>
        </div>

        {(!hasRows || adding) && (
          <div className="mt-6">
            <ConcernForm programme={programme} onDone={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} showCancel={hasRows} />
          </div>
        )}
      </section>

      {hasRows && !adding && (
        <section className="space-y-4" data-testid="concern-list">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-xl font-bold text-slate-900">Concerns you&apos;ve raised</h3>
            <button data-testid="raise-another-btn" onClick={() => setAdding(true)}
              className="h-10 px-4 rounded-xl bg-eq text-white text-sm font-medium inline-flex items-center gap-2 hover:bg-eq-dark"><Plus className="h-4 w-4" /> Raise another concern</button>
          </div>
          {rows.map((c) => (
            <div key={c.id} data-testid={`concern-row-${c.id}`} className="rounded-[2rem] bg-white border border-eq/10 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{c.friend_name} {c.relationship && <span className="text-sm font-normal text-slate-500">· {c.relationship}</span>}</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                    {c.friend_department && <span className="text-xs text-slate-400">{c.friend_department}</span>}
                    {c.friend_class && <span className="text-xs text-slate-400">{c.friend_class}</span>}
                    {c.friend_contact && <span className="text-xs text-slate-400">{c.friend_contact}</span>}
                    <span className="text-xs text-slate-400 inline-flex items-center gap-1"><Clock className="h-3 w-3" /> Raised {fmtDate(c.created_at)}</span>
                  </div>
                </div>
                <span className="rounded-full bg-eq-soft text-eq-dark text-xs font-semibold px-3 py-1">{c.status_label}</span>
              </div>
              <p className="mt-3 text-sm text-slate-700 whitespace-pre-wrap">{c.concern}</p>
              <StatusTracker status={c.status} />
              {c.counsellor_note && (
                <div className="mt-4 rounded-2xl bg-eq-bg border border-eq/10 p-4">
                  <p className="text-xs font-semibold text-eq-dark">Note from the counsellor</p>
                  <p className="mt-1 text-sm text-slate-700">{c.counsellor_note}</p>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
