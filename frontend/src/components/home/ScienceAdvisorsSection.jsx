import { useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { BookOpen, ClipboardCheck, Users, Sprout, X } from "lucide-react";
import {
  Dialog,
  DialogPortal,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const PILLARS = [
  {
    icon: BookOpen,
    title: "Research-led frameworks",
    desc: "Six life areas grounded in established theories.",
    box: "bg-[#ecedfb] text-[#5a5fc8]",
  },
  {
    icon: ClipboardCheck,
    title: "Carefully designed questions",
    desc: "Clear, age-appropriate and psychometrically refined.",
    box: "bg-[#e3f0fb] text-[#3a86c8]",
  },
  {
    icon: Users,
    title: "Reviewed by experts",
    desc: "Advisors guide scoring, language and recommendations.",
    box: "bg-[#fdecf2] text-[#d65a8a]",
  },
  {
    icon: Sprout,
    title: "A journey built for students",
    desc: "A gentle, private and doable 14-day wellbeing plan.",
    box: "bg-[#e6f4f1] text-[#2d8a7c]",
  },
];

const ADVISORS = [
  {
    name: "Dr. Aditya Arya",
    dialogName: "Dr. Aditya Arya, IPS (Retd.) – 1981 Batch",
    roles: ["Wellbeing Advisor", "Former IPS Officer", "(1981 Batch)"],
    fullRole: "Wellbeing Advisor | Former IPS Officer (1981 Batch) | Advocate for Mental Well-being & Stress Management | Advisory Board Member – Biglyp",
    bio: "Dr. Aditya Arya is a distinguished 1981-batch Indian Police Service (IPS) officer with an illustrious career spanning public service, law enforcement and senior police administration. He has served as Special Commissioner of Police at Rashtrapati Bhavan and as Director General of Police (DGP), Goa, among several other distinguished leadership assignments.\n\nCurrently, he is actively engaged in advancing mental well-being, emotional resilience and stress management. Associated with Heartfulness, he works towards promoting mental well-being initiatives, particularly among India’s armed forces and uniformed personnel, helping them manage occupational stress and strengthen emotional resilience.\n\nHis extensive experience in public administration, leadership and human well-being brings valuable insights to Biglyp’s vision of fostering holistic student development, emotional well-being and a more supportive educational ecosystem.",
    tag: "Student safety & advocacy",
    image: "/images/aditya-arya.jpeg",
    ring: "ring-[#e25d83]",
    pill: "bg-[#fff0f3] text-[#b43c5e]",
    dot: "bg-[#e25d83]",
  },
  {
    name: "Dr. Harpreet Bhatia",
    roles: ["PhD in Psychology,", "University of Delhi"],
    fullRole: "PhD in Psychology, University of Delhi | Psychologist | Academic & Researcher | Founder – The Inner Habitat",
    bio: "Dr. Harpreet Bhatia is an accomplished Psychologist, Researcher, and Academic with a PhD in Psychology and extensive experience as a Professor in the Department of Psychology at the University of Delhi. She is currently serving as visiting faculty at Netaji Subhas University of Technology (NSUT), where she teaches postgraduate students.\n\nHer areas of expertise include Social Psychology, Abnormal Psychology, Media Psychology, and Counselling. She has authored six books, contributed to several academic publications, and conducted and supervised research at the undergraduate, postgraduate, and doctoral levels.\n\nShe is also the founder of The Inner Habitat – Nurturing Growth Within, offering counselling, therapy, training, and workshops.",
    tag: "Psychological frameworks",
    image: "/images/harpreet-bhatia.webp",
    ring: "ring-[#3a86c8]",
    pill: "bg-[#f1ecfb] text-[#5e46a6]",
    dot: "bg-[#7c5ce0]",
  },
  {
    name: "Dr. Anjali Yeole",
    roles: ["AI & Data Science", "Technology Advisor"],
    fullRole: "AI & Data Science | Technology Advisor",
    bio: "An academic and technology expert specialising in Artificial Intelligence and Data Science. As Head of the Department of AI & Data Science at VES Institute of Technology, Dr. Anjali brings academic depth and technical perspective to Biglyp's AI-led platform and technology ecosystem.",
    tag: "Responsible AI & data",
    image: "/images/anjali-yeole.jpg",
    ring: "ring-[#3b9ae1]",
    pill: "bg-[#e8f3fc] text-[#25669d]",
    dot: "bg-[#3b9ae1]",
  },
  {
    name: "Dr. Vandana Gambhir",
    roles: ["Psychology & Psychometrics", "Assessment Advisor"],
    fullRole: "Psychology & Psychometrics | Assessment Advisor",
    bio: "A Professor of Psychology at the University of Delhi and University Gold Medalist, Dr. Vandana brings deep expertise in psychometrics, test construction and statistical modelling. She helps strengthen the scientific foundation behind Biglyp's assessment and student-insight frameworks.",
    tag: "Assessment design",
    image: "/images/vandana-gambhir.jpg",
    ring: "ring-[#7c5ce0]",
    pill: "bg-[#f1ecfb] text-[#5e46a6]",
    dot: "bg-[#7c5ce0]",
  },
  {
    name: "Virender Singh",
    roles: ["Technology Architecture", "Scale & Innovation Advisor"],
    fullRole: "Technology Architecture | Scale & Innovation Advisor",
    bio: "A technology leader with 20 years of experience building scalable technology solutions. As Lead Architect at a global technology company in Stockholm, Sweden, Virender brings extensive expertise in technology architecture, scalability and digital transformation, helping Biglyp build a robust and scalable technology foundation.",
    tag: "Secure, private platform",
    image: "/images/virender-singh.jpg",
    ring: "ring-[#3b9ae1]",
    pill: "bg-[#e8f3fc] text-[#25669d]",
    dot: "bg-[#3b9ae1]",
  },
  {
    name: "Soumya Mathur",
    roles: ["Psychology", "Wellbeing Advisor"],
    fullRole: "Psychology | Wellbeing Advisor",
    bio: "An academic advisor and mentor focused on stress Management & mental wellbeing. Soumya holds an MSc in Psychology from University College London (UCL) and an MA in Clinical and Counselling Psychology. She brings a valuable human-centred perspective to Biglyp's student wellbeing, counselling and holistic development initiatives.",
    tag: "Wellbeing journey & plans",
    image: "/images/soumya-mathur.jpg",
    ring: "ring-[#e25d83]",
    pill: "bg-[#fff0f3] text-[#b43c5e]",
    dot: "bg-[#e25d83]",
  },
];

export function ScienceAdvisorsSection() {
  const [selected, setSelected] = useState(null);

  return (
    <section
      id="science"
      data-testid="biglyp-science-advisors"
      className="relative border-y border-slate-200/70 bg-gradient-to-b from-[#f6f6fe]/80 via-[#f5f8fd]/70 to-white py-14 sm:py-16"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-8">
        {/* Top split intro */}
        <div className="grid md:grid-cols-[1.05fr_1fr] gap-6 md:gap-10 items-center">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.25em] text-[#5a5fc8]">
              The science behind Biglyp
            </p>
            <h2 className="mt-2 font-serif text-3xl sm:text-4xl font-bold text-slate-900 leading-[1.12]">
              More than technology.
              <br />
              <em className="text-[#5a5fc8]">Built on research,</em> shaped by experts.
            </h2>
          </div>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed md:border-l md:border-slate-200/90 md:pl-8">
            Technology makes Biglyp Wellbeing private and easy to use. What it asks, how it scores and what it suggests
            come from{" "}
            <strong className="font-semibold text-slate-800">
              established psychological theory, carefully designed questions
            </strong>{" "}
            and the continuous guidance of our{" "}
            <strong className="font-semibold text-slate-800">Principal Advisors.</strong>
          </p>
        </div>

        {/* 4 research pillars */}
        <div className="mt-8 rounded-3xl bg-white/95 border border-slate-200/80 shadow-[0_18px_50px_-35px_rgba(30,41,59,0.28)] grid sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/70">
          {PILLARS.map((p) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className="p-5 flex items-center gap-4">
                <span className={`h-12 w-12 shrink-0 rounded-2xl grid place-items-center ${p.box}`}>
                  <Icon className="h-6 w-6" strokeWidth={1.9} />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 leading-snug">{p.title}</h3>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">{p.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Principal Advisors heading */}
        <div className="mt-11 flex flex-col md:flex-row md:items-baseline justify-between gap-2">
          <h3 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900">
            Guided by our Principal Advisors
          </h3>
          <p className="text-xs sm:text-sm text-slate-500">
            Psychology &nbsp;·&nbsp; Psychometrics &nbsp;·&nbsp; Wellbeing &nbsp;·&nbsp; Education &nbsp;·&nbsp; Technology
          </p>
        </div>

        {/* 6 Advisor cards */}
        <TooltipProvider delayDuration={120}>
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
            {ADVISORS.map((a) => (
              <Tooltip key={a.name}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setSelected(a)}
                    aria-label={`Read bio for ${a.name}`}
                    data-testid={`advisor-card-${a.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                    className="rounded-3xl bg-white border border-slate-200/80 px-2.5 py-5 text-center shadow-[0_16px_40px_-32px_rgba(30,41,59,0.35)] hover:shadow-[0_22px_45px_-28px_rgba(90,95,200,0.35)] hover:border-[#5a5fc8]/40 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5a5fc8] transition-all duration-300 flex flex-col items-center cursor-pointer"
                  >
                    <div className={`h-20 w-20 rounded-full p-0.5 ring-2 ${a.ring} bg-white overflow-hidden`}>
                      <img
                        src={a.image}
                        alt={a.name}
                        draggable={false}
                        className="h-full w-full rounded-full object-cover object-top"
                      />
                    </div>
                    <div className="mt-4 font-semibold text-sm text-slate-900 leading-snug">{a.name}</div>
                    <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                      {a.roles.map((line) => (
                        <span key={line} className="block">
                          {line}
                        </span>
                      ))}
                    </p>
                    <div className="mt-auto pt-3.5 w-full flex justify-center">
                      <span
                        className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-medium leading-tight max-w-full ${a.pill}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${a.dot}`} />
                        <span className="truncate">{a.tag}</span>
                      </span>
                    </div>
                  </button>
                </TooltipTrigger>
                <TooltipContent
                  side="bottom"
                  sideOffset={8}
                  className="rounded-full bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white shadow-md"
                >
                  Click to know more
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        </TooltipProvider>

        {/* Bottom divider tagline */}
        <div className="mt-10 flex items-center gap-4 sm:gap-6">
          <div className="h-px flex-1 bg-slate-200" />
          <p className="font-serif text-base sm:text-lg font-semibold text-slate-900 text-center">
            Powered by technology.{" "}
            <em className="text-[#5a5fc8]">Grounded in science. Guided by people.</em>
          </p>
          <div className="h-px flex-1 bg-slate-200" />
        </div>
      </div>

      {/* Advisor Bio Modal */}
      <Dialog open={!!selected} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogPortal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/80" />
          <DialogPrimitive.Content
            data-testid="advisor-bio-dialog"
            className="fixed left-[50%] top-[50%] z-50 grid translate-x-[-50%] translate-y-[-50%] gap-4 shadow-lg w-[calc(100%-2rem)] max-w-xl rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 max-h-[85vh] overflow-y-auto focus:outline-none"
          >
            {selected && (
              <>
                <DialogHeader className="text-left">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5 pr-6">
                    <div className={`h-20 w-20 sm:h-24 sm:w-24 shrink-0 rounded-full p-0.5 ring-2 ${selected.ring} bg-white overflow-hidden`}>
                      <img
                        src={selected.image}
                        alt={selected.name}
                        className="h-full w-full rounded-full object-cover object-top"
                      />
                    </div>
                    <div>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${selected.pill}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${selected.dot}`} />
                        {selected.tag}
                      </span>
                      <DialogTitle className="mt-2 font-serif text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
                        {selected.dialogName || selected.name}
                      </DialogTitle>
                      <DialogDescription className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {selected.fullRole}
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>
                <div className="mt-2 border-t border-slate-100 pt-4 space-y-3 text-sm sm:text-[15px] text-slate-700 leading-relaxed">
                  {selected.bio.split("\n\n").map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>
              </>
            )}
            <DialogPrimitive.Close
              className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            >
              <X className="h-4 w-4" />
              <span className="sr-only">Close</span>
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    </section>
  );
}
