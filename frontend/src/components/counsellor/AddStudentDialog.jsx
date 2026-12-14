import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { UserPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { api, errMsg } from "@/lib/api";

const SCHOOL = [
  ["mindmellow", "MindMellow · Grades 11–12"],
  ["mindedge", "MindEdge · Grades 9–10"],
  ["focusedge", "FocusEdge · Grades 6–8"],
];

const Field = ({ label, children, hint }) => (
  <label className="block">
    <span className="text-xs font-medium text-slate-600">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
  </label>
);
const inputCls = "mt-1 w-full h-11 rounded-xl border border-eq/20 bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-eq";

/** Counsellor registers a student who isn't on the platform yet, then lands on their profile. */
export const AddStudentDialog = ({ open, onClose, user }) => {
  const school = (user?.programme || "equimind") !== "equimind";
  const blank = { name: "", programme: school ? user.programme : "equimind", program: "", year: "", level: school ? "" : "UG", student_code: "", contact_email: "", phone: "" };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post("/counsellor/students", f);
      toast.success(`${data.name} added`, { description: "They can now sign in from the demo login list." });
      setF(blank);
      onClose();
      nav(`/counsellor/student/${data.id}`);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent data-testid="add-student-dialog" className="w-[calc(100%-1.5rem)] max-w-xl max-h-[92vh] overflow-y-auto rounded-[2rem] p-6 sm:p-8">
        <DialogTitle className="font-serif text-2xl flex items-center gap-2"><UserPlus className="h-5 w-5 text-eq" /> Add a student</DialogTitle>
        <DialogDescription className="text-slate-600">For a student who isn&apos;t on the platform yet. You can run the check-in on this device or set activities after your session.</DialogDescription>
        <form onSubmit={submit} className="mt-4 grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Field label="Full name *"><input data-testid="new-student-name" required minLength={2} maxLength={80} value={f.name} onChange={set("name")} className={inputCls} placeholder="e.g. Priya Desai" /></Field>
          </div>
          {school && (
            <div className="sm:col-span-2">
              <Field label="Programme *">
                <select data-testid="new-student-programme" value={f.programme} onChange={set("programme")} className={inputCls}>
                  {SCHOOL.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </Field>
            </div>
          )}
          <Field label={school ? "Class & section" : "Course"}><input data-testid="new-student-program" maxLength={80} value={f.program} onChange={set("program")} className={inputCls} placeholder={school ? "e.g. Grade 9 · Section A" : "e.g. B.Com"} /></Field>
          {school ? (
            <Field label="Student ID" hint="Leave blank to create one"><input data-testid="new-student-code" maxLength={40} value={f.student_code} onChange={set("student_code")} className={inputCls} /></Field>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Year"><input data-testid="new-student-year" maxLength={40} value={f.year} onChange={set("year")} className={inputCls} placeholder="1st year" /></Field>
              <Field label="Level">
                <select data-testid="new-student-level" value={f.level} onChange={set("level")} className={inputCls}><option>UG</option><option>PG</option></select>
              </Field>
            </div>
          )}
          {!school && <Field label="Student ID" hint="Leave blank to create one"><input data-testid="new-student-code" maxLength={40} value={f.student_code} onChange={set("student_code")} className={inputCls} /></Field>}
          <Field label="Email (optional)"><input data-testid="new-student-email" type="email" maxLength={120} value={f.contact_email} onChange={set("contact_email")} className={inputCls} /></Field>
          <Field label="Phone (optional)"><input data-testid="new-student-phone" maxLength={30} value={f.phone} onChange={set("phone")} className={inputCls} /></Field>
          <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} disabled={busy} className="h-11 px-5 rounded-xl text-sm text-slate-600 hover:text-slate-900">Cancel</button>
            <button data-testid="new-student-submit" type="submit" disabled={busy || f.name.trim().length < 2}
              className="h-11 px-6 rounded-xl bg-eq text-white text-sm font-medium inline-flex items-center gap-2 hover:bg-eq-dark disabled:opacity-40">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Add student
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
