import { HandHeart, MessageSquareText, ListChecks } from "lucide-react";
import { fmtDay } from "@/components/home/CounsellorCard";

/** Shown above a counsellor-set plan: what was discussed and the agreed next steps (shared notes only). */
export const SessionNotesCard = ({ notes, assessed }) => {
  if (!notes) return null;
  return (
    <section data-testid="session-notes-card" className="mb-6 rounded-[2rem] bg-violet-50/70 border border-violet-200 p-6 sm:p-8">
      <div className="flex items-center gap-3">
        <span className="h-10 w-10 rounded-xl bg-violet-100 grid place-items-center"><HandHeart className="h-5 w-5 text-violet-700" /></span>
        <div>
          <h2 className="font-serif text-2xl font-bold text-slate-900">From your session{notes.counsellor_name ? ` with ${notes.counsellor_name}` : ""}</h2>
          <p className="text-xs text-violet-700">{notes.date ? `${fmtDay(notes.date)} · ` : ""}{assessed ? "Your counsellor set these activities after your session" : "No digital check-in needed — your plan comes from your session"}</p>
        </div>
      </div>
      {notes.discussion && (
        <div className="mt-5">
          <h3 className="text-xs font-mono uppercase tracking-wider text-violet-700 flex items-center gap-1.5"><MessageSquareText className="h-3.5 w-3.5" /> What we talked about</h3>
          <p data-testid="session-notes-discussion" className="mt-1.5 text-[15px] leading-relaxed text-slate-700 whitespace-pre-wrap">{notes.discussion}</p>
        </div>
      )}
      {notes.next_steps && (
        <div className="mt-4">
          <h3 className="text-xs font-mono uppercase tracking-wider text-violet-700 flex items-center gap-1.5"><ListChecks className="h-3.5 w-3.5" /> Next steps</h3>
          <p data-testid="session-notes-next-steps" className="mt-1.5 text-[15px] leading-relaxed text-slate-700 whitespace-pre-wrap">{notes.next_steps}</p>
        </div>
      )}
    </section>
  );
};

/** Shown at the top of a digital report taken after a counsellor plan: what this report took into account. */
export const CounsellorRecapCard = ({ c }) => {
  if (!c) return null;
  return (
    <section data-testid="counsellor-recap-card" className="mb-6 rounded-[2rem] bg-white border border-violet-200 p-6 sm:p-8">
      <div className="flex items-center gap-3">
        <span className="h-10 w-10 rounded-xl bg-violet-100 grid place-items-center"><HandHeart className="h-5 w-5 text-violet-700" /></span>
        <div>
          <h2 className="font-serif text-xl sm:text-2xl font-bold text-slate-900">Built on your counsellor plan</h2>
          <p className="text-xs text-slate-500">This report also uses your session{c.counsellor_name ? ` with ${c.counsellor_name}` : ""}, the activities you were given and what you did.</p>
        </div>
      </div>
      <div className="mt-5 grid sm:grid-cols-[auto_1fr] gap-5 items-start">
        <div className="rounded-2xl bg-violet-50 px-5 py-4 text-center">
          <div data-testid="recap-days-logged" className="font-serif text-3xl font-bold text-violet-800">{c.days_logged}/{c.plan_days || 14}</div>
          <div className="text-xs text-violet-700">days checked in</div>
        </div>
        <ul data-testid="recap-activities" className="space-y-2.5">
          {c.activities.map((a) => (
            <li key={a.name}>
              <div className="flex justify-between text-sm"><span className="text-slate-700">{a.name}</span><span className="font-mono text-xs text-slate-500">{a.days_done}/{c.plan_days || 14} days</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-violet-50 overflow-hidden"><div className="h-full bg-violet-400" style={{ width: `${Math.round((a.days_done / (c.plan_days || 14)) * 100)}%` }} /></div>
            </li>
          ))}
        </ul>
      </div>
      {c.next_steps && <p className="mt-4 text-sm text-slate-600"><b className="text-slate-800">Agreed next steps:</b> {c.next_steps}</p>}
    </section>
  );
};
