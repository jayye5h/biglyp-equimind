import { BookOpen, Brain, Sprout, Users } from "lucide-react";

const NEP_HIGHLIGHTS = [
  {
    icon: Brain,
    text: "Early identification of wellbeing needs",
  },
  {
    icon: Sprout,
    text: "Action plans for self-regulation & growth",
  },
  {
    icon: Users,
    text: "A supportive ecosystem for overall development",
  },
];

export function NepAlignmentSection() {
  return (
    <section
      data-testid="biglyp-nep-alignment"
      className="max-w-6xl mx-auto px-4 sm:px-8 pt-10 sm:pt-12 pb-2"
    >
      <div className="rounded-3xl bg-white border border-slate-200/80 p-4 sm:p-5 lg:p-6 shadow-[0_18px_50px_-35px_rgba(30,41,59,0.28)] grid lg:grid-cols-[240px_1fr] gap-5 lg:gap-7 items-center">
        {/* Left NEP 2020 badge */}
        <div className="h-full rounded-2xl bg-[#f4f7fe] px-6 py-7 flex flex-col items-center justify-center text-center">
          <BookOpen className="h-8 w-8 text-[#141748]" strokeWidth={2} />
          <div className="mt-3 font-sans text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#141748]">
            NEP 2020
          </div>
          <p className="mt-2 font-bold text-[10px] sm:text-[11px] uppercase tracking-[0.18em] text-slate-600 leading-relaxed font-medium">
            Aligned with the
            <br />
            vision of the
            <br />
            National Education
            <br />
            Policy
          </p>
        </div>

        {/* Right Socio-Emotional Learning copy + 3 pillars */}
        <div className="px-1 sm:px-2 py-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#5a5fc8] font-medium">
            Socio-Emotional Learning
          </p>
          <h2 className="mt-1.5 font-serif text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
            Biglyp <em className="not-italic text-[#5a5fc8]">Wellbeing</em>
          </h2>
          <p className="mt-2.5 text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-3xl">
            Supporting NEP 2020&apos;s focus on holistic, learner-centric education by strengthening
            students&apos; mental wellbeing, resilience and readiness to learn.
          </p>

          <div className="mt-5 grid sm:grid-cols-3 gap-3">
            {NEP_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.text}
                  className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-3 flex items-center gap-3"
                >
                  <span className="h-9 w-9 shrink-0 rounded-xl bg-[#eef2fd] text-[#5a5fc8] grid place-items-center">
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                  </span>
                  <span className="text-xs sm:text-[13px] font-semibold text-slate-800 leading-snug">
                    {item.text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
