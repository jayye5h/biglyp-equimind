import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, CalendarCheck, Sparkles, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toneVars } from "@/lib/featureTones";
import { isShowcaseUser } from "@/lib/showcase";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SafetyStrip } from "@/components/Shell";
import { HomeLayout, NoReportCard } from "@/components/home/HomeLayout";
import { JourneyCard } from "@/components/home/JourneyCard";
import { CalmShorts, Audiobooks, AudioVideo, usePlayer } from "@/components/home/MediaSections";
import { ActivityOfDay, MoreGames } from "@/components/home/ActivityOfDay";
import { RelaxUnwind } from "@/components/home/RelaxUnwind";
import { WellnessReads, AllReads } from "@/components/home/WellnessReads";
import { StreakCard, streakInfo, badgeFor } from "@/components/home/CalmStreak";
import { RemindersCard } from "@/components/home/Reminders";
import { CounsellorCard } from "@/components/home/CounsellorCard";
import { PlanProgress, MoodWeek } from "@/components/DashboardActions";
import { HelpContent } from "@/components/report/HelpBodyAbout";
import { HelpAFriend } from "@/components/HelpAFriend";
import { CounsellorSessions } from "@/components/home/CounsellorSessions";
import { pendingDay } from "@/components/DailyCheckin";
import { DailyLog } from "@/components/DailyLog";
import { NextStepDialog } from "@/components/NextStepDialog";
import { elapsedDays, planDays, cycleActive } from "@/lib/progress";
import { LatestCard, History } from "@/pages/Dashboard";

const greet = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening";
};

const unlockOn = (r) => new Date(new Date(r.created_at).getTime() + planDays(r) * 864e5).toLocaleDateString(undefined, { day: "numeric", month: "short" });

const Greeting = ({ name, reportId, latest, canReset, onReset }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 eq-rise">
    <h1 data-testid="dashboard-greeting" className="font-serif text-3xl sm:text-4xl font-bold text-slate-900">{greet()}, {name}!</h1>
    {(reportId || canReset) && (
      <div className="self-start sm:self-auto flex flex-wrap gap-2 w-full sm:w-auto">
        {reportId && (
          <>
            {latest && cycleActive(latest)
              ? <span data-testid="checkin-locked-note" title="You can take a new assessment once your current plan is finished" className="h-11 px-3 sm:px-4 rounded-xl bg-white/70 border border-dashed border-eq/25 text-xs text-slate-500 inline-flex items-center justify-center whitespace-nowrap">New assessment opens {unlockOn(latest)}</span>
              : latest && <Link to="/check-in" data-testid="start-checkin-btn" className="h-11 px-3 sm:px-5 rounded-xl bg-white border border-eq/20 text-sm font-medium text-slate-700 hover:border-eq/50 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors">New Assessment <ArrowRight className="h-4 w-4" /></Link>}
            <Link to={`/report/${reportId}#plan`} data-testid="journey-open-plan-btn" className="h-11 px-3 sm:px-5 rounded-xl bg-eq-soft text-eq-dark text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap hover:bg-eq-softer transition-colors"><CalendarCheck className="h-4 w-4" /> Open {latest ? planDays(latest) : 14}-day plan</Link>
          </>
        )}
        {canReset && (
          <button
            type="button"
            data-testid="reset-profile-btn"
            onClick={onReset}
            className="h-11 px-3 sm:px-4 rounded-xl bg-white border border-rose-200 text-sm font-medium text-rose-700 hover:bg-rose-50 hover:border-rose-300 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="h-4 w-4" /> Reset to Day 0
          </button>
        )}
      </div>
    )}
  </div>
);

export default function StudentHome() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "home";
  const [reports, setReports] = useState(null);
  const [latest, setLatest] = useState(null);
  const [media, setMedia] = useState([]);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [plan, setPlan] = useState(null);
  const [allReads, setAllReads] = useState(null);
  const [planTick, setPlanTick] = useState(0);
  const [nextOpen, setNextOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const { play, player } = usePlayer();
  const canReset = !isShowcaseUser(user);

  useEffect(() => {
    api.get("/reports").then((r) => {
      setReports(r.data);
      if (r.data[0]) api.get(`/reports/${r.data[0].id}`).then((x) => setLatest(x.data));
    });
    api.get("/media").then((r) => setMedia(r.data));
  }, []);

  const day = latest ? pendingDay(latest) : null;

  useEffect(() => {
    if (reports === null || (reports.length && !latest)) return;
    api.get("/wellness/today").then((r) => setPlan(r.data)).catch(() => setPlan(null));
  }, [reports, latest?.id, planTick]);

  useEffect(() => {
    if (tab === "toolkit" && !allReads) api.get("/wellness/reads").then((r) => setAllReads(r.data));
  }, [tab, allReads]);

  useEffect(() => {
    if (day !== null && !sessionStorage.getItem(`eq-daily-${latest.id}-${day}`)) setDailyOpen(true);
  }, [day, latest]);

  // Day 15+: once the 14-day round is complete and the last day is logged, invite the next step
  useEffect(() => {
    if (!latest) return;
    const L = planDays(latest);
    const complete = elapsedDays(latest) >= L && (latest.logged_days || []).includes(L - 1);
    if (complete && !sessionStorage.getItem(`eq-nextstep-${latest.id}`)) setNextOpen(true);
  }, [latest]);

  const closeNext = () => {
    if (latest) sessionStorage.setItem(`eq-nextstep-${latest.id}`, "1");
    setNextOpen(false);
  };
  const onRoundStarted = (nr) => {
    if (latest) sessionStorage.setItem(`eq-nextstep-${latest.id}`, "1");
    setNextOpen(false);
    setLatest(nr);
    setReports((prev) => [{ id: nr.id, created_at: nr.created_at, overall: nr.overall, path: nr.path, areas: nr.areas,
      priorities: nr.priorities, ticks: nr.ticks, kind: nr.kind, programme: nr.programme }, ...(prev || [])]);
    setPlanTick((t) => t + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const save = (patch) => {
    const before = streakInfo(latest).stage;
    const after = streakInfo({ ...latest, ...patch });
    setLatest((p) => ({ ...p, ...patch }));
    api.patch(`/reports/${latest.id}/progress`, patch).then(() => {
      if (patch.moods) { setPlanTick((t) => t + 1); setAllReads(null); }
      if (patch.logged_days && after.stage > before) {
        const b = badgeFor(after.stage, latest.programme);
        toast.success(`New stage unlocked: ${b.name}`, { description: b.msg });
      } else toast.success(patch.logged_days ? "Saved to your plan" : "Mood logged");
    }).catch(() => toast.error("Could not save. Please try again."));
  };
  const closeDaily = () => {
    sessionStorage.setItem(`eq-daily-${latest.id}-${day}`, "1");
    setDailyOpen(false);
  };
  const openDaily = () => {
    if (day !== null) setDailyOpen(true);
    else toast.success(latest ? "You're all caught up for today." : "Take your first check-in to start your daily check-ins.");
  };
  const nav = (id) => {
    if (id === "checkin") return openDaily();
    setParams(id === "home" ? {} : { tab: id });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const toToolkit = () => nav("toolkit");
  const resetProfile = async () => {
    setResetting(true);
    try {
      await api.post("/profile/reset");
      Object.keys(localStorage).forEach((k) => { if (k.startsWith("eq-ans-")) localStorage.removeItem(k); });
      Object.keys(sessionStorage).forEach((k) => { if (k.startsWith("eq-daily-") || k.startsWith("eq-nextstep-")) sessionStorage.removeItem(k); });
      setReports([]);
      setLatest(null);
      setAllReads(null);
      setDailyOpen(false);
      setNextOpen(false);
      setPlanTick((t) => t + 1);
      setParams({});
      setResetOpen(false);
      toast.success("Profile reset to Day 0. Ready for a fresh check-in.");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setResetting(false);
    }
  };
  const shorts = media.filter((m) => m.kind === "short");
  const ready = reports !== null && (!reports.length || latest);

  return (
    <HomeLayout tab={tab} onNav={nav} pending={day} onBell={openDaily}>
      <Greeting name={user.name.split(" ")[0]} reportId={reports?.[0]?.id} latest={latest} canReset={canReset} onReset={() => setResetOpen(true)} />
      {!ready ? <div className="h-80 rounded-[2rem] bg-white/60 animate-pulse" /> : (
        <div data-testid={`dashboard-tab-${tab}`} className="space-y-7">
          {tab === "home" && (<>
            {latest && <RemindersCard />}
            {latest?.kind === "counsellor_assigned" && (
              <div data-testid="counsellor-plan-banner" className="rounded-2xl bg-violet-50 border border-violet-200 px-5 py-4 flex items-start gap-3">
                <span className="mt-0.5 h-8 w-8 shrink-0 rounded-xl bg-violet-100 grid place-items-center"><Sparkles className="h-4 w-4 text-violet-600" /></span>
                <div>
                  <p className="font-semibold text-violet-900 text-sm">Your counsellor has set a new activity plan for you</p>
                  <p className="text-xs text-violet-700 mt-0.5">This fresh {planDays(latest)}-day plan is based on your session notes. Start checking in from today!</p>
                </div>
              </div>
            )}
            {latest ? <JourneyCard r={latest} onSave={save} pending={day} onOpenDaily={openDaily} /> : <NoReportCard />}
            {latest && <StreakCard r={latest} pending={day} onOpenDaily={openDaily} />}
            <ActivityOfDay plan={plan} />
            <RelaxUnwind />
            <CalmShorts items={shorts} play={play} onAll={toToolkit} />
            <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-6 [&>*]:min-w-0 items-start">
              <WellnessReads plan={plan} onAll={toToolkit} />
              <Audiobooks media={media} play={play} onAll={toToolkit} limit={4} />
            </div>
            <CounsellorCard />
          </>)}
          {tab === "journey" && (latest ? (<>
            <LatestCard r={{ ...reports[0], ticks: latest.ticks }} />
            <StreakCard r={latest} pending={day} onOpenDaily={openDaily} />
            <PlanProgress r={latest} />
            <CounsellorCard />
          </>) : <NoReportCard />)}
          {tab === "insights" && (latest ? (<><MoodWeek r={latest} /><History reports={reports} /></>) : <NoReportCard />)}
          {tab === "toolkit" && (<>
            <ActivityOfDay plan={plan} />
            <RelaxUnwind />
            <MoreGames />
            <CalmShorts items={shorts} play={play} limit={50} />
            <AllReads reads={allReads} />
            {user?.programme === "focusedge" ? <AudioVideo media={media} play={play} limit={50} /> : <Audiobooks media={media} play={play} limit={50} />}
          </>)}
          {tab === "friends" && user?.programme !== "focusedge" && <HelpAFriend programme={user?.programme} />}
          {tab === "counsellor" && user?.programme !== "focusedge" && <CounsellorSessions latestReport={latest} />}
          {tab === "support" && (<>
            {latest && (
              <section data-testid="dashboard-help-section" className="rounded-[2rem] bg-white border border-eq/10 p-6 sm:p-8" style={toneVars(localStorage.getItem("eq_feature_tone"))}>
                <h2 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900">Who Can Help &amp; When to Ask</h2>
                <div className="mt-6"><HelpContent r={latest} /></div>
              </section>
            )}
            {!latest && <SafetyStrip testid="dashboard-safety-strip" />}
          </>)}
        </div>
      )}
      {latest && day !== null && dailyOpen && <DailyLog r={latest} day={day} open onClose={closeDaily} onSave={save} />}
      {latest && nextOpen && <NextStepDialog r={latest} open onClose={closeNext} onStarted={onRoundStarted} />}
      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent data-testid="reset-profile-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Reset profile to Day 0?</AlertDialogTitle>
            <AlertDialogDescription>
              This clears all saved assessments, reports, and 14-day progress for {user.name} so you can start completely fresh from Day 0.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resetting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              data-testid="confirm-reset-profile-btn"
              onClick={(e) => { e.preventDefault(); resetProfile(); }}
              disabled={resetting}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {resetting ? "Resetting..." : "Yes, reset to Day 0"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {player}
    </HomeLayout>
  );
}
