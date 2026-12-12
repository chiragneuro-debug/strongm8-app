"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitParq, type ParqAnswers } from "@/app/actions/assessments";
import { unwrap } from "@/lib/action-result";

// The Physical Activity Readiness Questionnaire, as on the Assessments sheet.
export const MAIN: { key: string; q: string; note?: boolean }[] = [
  { key: "heart_bp", q: "Has your doctor ever said that you have a heart condition OR high blood pressure?" },
  { key: "chest_pain", q: "Do you feel pain in your chest at rest, during your daily activities of living, OR when you do physical activity?" },
  { key: "dizziness", q: "Do you lose balance because of dizziness OR have you lost consciousness in the last 12 months?" },
  { key: "chronic", q: "Have you ever been diagnosed with another chronic medical condition (other than heart disease or high blood pressure)?", note: true },
  { key: "medication", q: "Are you currently taking prescribed medications for a chronic medical condition?", note: true },
  { key: "bone_joint", q: "Do you currently have (or have had within the past 12 months) a bone, joint, or soft tissue (muscle, ligament, or tendon) problem that could be made worse by becoming more physically active?", note: true },
];

export const FOLLOW: { key: string; q: string; subs: { key: string; q: string }[] }[] = [
  { key: "f1", q: "Do you have arthritis, osteoporosis or back problems?", subs: [
    { key: "f1a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f1b", q: "Do you have joint problems causing pain, a recent fracture or fracture caused by osteoporosis or cancer, displaced vertebra (e.g. spondylolisthesis), and/or spondylolysis/pars defect?" },
    { key: "f1c", q: "Have you had steroid injections or taken steroid tablets regularly for more than 3 months?" },
  ] },
  { key: "f2", q: "Do you have cancer of any kind?", subs: [
    { key: "f2a", q: "Does your cancer diagnosis include any of the following types: lung/bronchogenic, multiple myeloma (cancer of plasma cells), head, and neck?" },
    { key: "f2b", q: "Are you currently receiving cancer therapy (such as chemotherapy or radiotherapy)?" },
  ] },
  { key: "f3", q: "Do you have a heart or cardiovascular condition? This includes coronary artery disease, heart failure, diagnosed abnormality of heart rhythm", subs: [
    { key: "f3a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f3b", q: "Do you have an irregular heart beat that requires medical management (e.g. atrial fibrillation, premature ventricular contraction)?" },
    { key: "f3c", q: "Do you have chronic heart failure?" },
    { key: "f3d", q: "Do you have diagnosed coronary artery (cardiovascular) disease and have not participated in regular physical activity in the last 2 months?" },
  ] },
  { key: "f4", q: "Do you have high blood pressure?", subs: [
    { key: "f4a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f4b", q: "Do you have a resting blood pressure equal to or greater than 160/90 mmHg with or without medication? (Answer yes if you don't know your resting blood pressure)" },
  ] },
  { key: "f5", q: "Do you have a metabolic condition? This includes type 1 diabetes, type 2 diabetes, pre-diabetes", subs: [
    { key: "f5a", q: "Do you often have difficulty controlling your blood sugar levels with foods, medications, or other physician-prescribed therapies?" },
    { key: "f5b", q: "Do you often suffer from signs and symptoms of low blood sugar (hypoglycemia) following exercise and/or during activities of daily living?" },
    { key: "f5c", q: "Do you have any signs or symptoms of diabetes complications such as heart or vascular disease and/or complications affecting your eyes, kidneys, or the sensation in your toes and feet?" },
    { key: "f5d", q: "Do you have other metabolic conditions (such as current pregnancy-related diabetes, chronic kidney disease, or liver problems)?" },
    { key: "f5e", q: "Are you planning to engage in what for you is unusually high (or vigorous) intensity exercise in the near future?" },
  ] },
  { key: "f6", q: "Do you have any mental health problems or learning difficulties? This includes Alzheimer's, dementia, depression, anxiety disorder, eating disorder, psychotic disorder, intellectual disability, Down syndrome", subs: [
    { key: "f6a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f6b", q: "Do you have Down syndrome and back problems affecting nerves or muscles?" },
  ] },
  { key: "f7", q: "Do you have a respiratory disease? This includes chronic obstructive pulmonary disease, asthma, pulmonary high blood pressure", subs: [
    { key: "f7a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f7b", q: "Has your doctor ever said your blood oxygen level is low at rest or during exercise and/or that you require supplemental oxygen therapy?" },
    { key: "f7c", q: "If asthmatic, do you currently have symptoms of chest tightness, wheezing, laboured breathing, consistent cough (more than 2 days/week), or have you used your rescue medication more than twice in the last week?" },
    { key: "f7d", q: "Has your doctor ever said you have high blood pressure in the blood vessels of your lungs?" },
  ] },
  { key: "f8", q: "Do you have a spinal cord injury? This includes tetraplegia and paraplegia", subs: [
    { key: "f8a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f8b", q: "Do you commonly exhibit low resting blood pressure significant enough to cause dizziness, light-headedness, and/or fainting?" },
    { key: "f8c", q: "Has your physician indicated that you exhibit sudden bouts of high blood pressure (known as autonomic dysreflexia)?" },
  ] },
  { key: "f9", q: "Have you had a stroke? This includes transient ischemic attack (TIA) or cerebrovascular event", subs: [
    { key: "f9a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f9b", q: "Do you have any impairment in walking or mobility?" },
    { key: "f9c", q: "Have you experienced a stroke or impairment in nerves or muscles in the past 6 months?" },
  ] },
  { key: "f10", q: "Do you have any other medical condition not listed above or do you have two or more medical conditions?", subs: [
    { key: "f10a", q: "Have you experienced a blackout, fainted, or lost consciousness as a result of a head injury within the last 12 months OR have you had a diagnosed concussion within the last 12 months?" },
    { key: "f10b", q: "Do you have a medical condition that is not listed (such as epilepsy, neurological conditions, kidney problems)?" },
    { key: "f10c", q: "Do you currently live with two or more medical conditions?" },
  ] },
];

export function YesNo({ value, onChange }: { value: boolean | undefined; onChange: (v: boolean) => void }) {
  return (
    <div className="mt-2 flex gap-2" role="radiogroup">
      {[["Yes", true], ["No", false]].map(([l, v]) => (
        <button type="button" key={l as string} role="radio" aria-checked={value === v} onClick={() => onChange(v as boolean)}
          className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${value === v ? (v ? "bg-amber text-white" : "bg-navy text-white") : "bg-paper text-ink ring-1 ring-line"}`}>
          {l as string}
        </button>
      ))}
    </div>
  );
}

/** The questions themselves, shared by the About you form and this page. */
export function ParqFields({
  main, setMain, fu, setFu,
}: {
  main: ParqAnswers["main"];
  setMain: (m: ParqAnswers["main"]) => void;
  fu: Record<string, boolean>;
  setFu: (f: Record<string, boolean>) => void;
}) {
  const anyYes = Object.values(main).some((x) => x.yes);
  return (
    <>
      {MAIN.map((m, i) => (
        <div key={m.key} className="rounded-2xl border border-line bg-white p-4">
          <p className="text-[15px] text-ink">{i + 1}. {m.q}</p>
          <YesNo value={main[m.key]?.yes} onChange={(yes) => setMain({ ...main, [m.key]: { yes, note: main[m.key]?.note ?? "" } })} />
          {m.note && main[m.key]?.yes && (
            <input className="mt-2 w-full rounded-xl border border-line px-3 py-2 text-base outline-none focus:border-navy" placeholder="Please say what" value={main[m.key]?.note ?? ""}
              onChange={(e) => setMain({ ...main, [m.key]: { yes: true, note: e.target.value } })} />
          )}
        </div>
      ))}
      {anyYes && (
        <div className="flex flex-col gap-3">
          <p className="mt-2 font-semibold text-ink">A few follow-up questions</p>
          {FOLLOW.map((f, i) => (
            <div key={f.key} className="rounded-2xl border border-line bg-white p-4">
              <p className="text-[15px] text-ink">{i + 1}. {f.q}</p>
              <YesNo value={fu[f.key]} onChange={(v) => setFu({ ...fu, [f.key]: v })} />
              {fu[f.key] &&
                f.subs.map((sub, j) => (
                  <div key={sub.key} className="mt-3 border-l-2 border-line pl-3">
                    <p className="text-sm text-ink/85">{i + 1}{String.fromCharCode(97 + j)}. {sub.q}</p>
                    <YesNo value={fu[sub.key]} onChange={(v) => setFu({ ...fu, [sub.key]: v })} />
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export default function ParqForm({ initial }: { initial: ParqAnswers | null }) {
  const router = useRouter();
  const [main, setMain] = useState<ParqAnswers["main"]>(initial?.main ?? {});
  const [fu, setFu] = useState<Record<string, boolean>>(initial?.followups ?? {});
  const [decl, setDecl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allAnswered = MAIN.every((m) => main[m.key] !== undefined);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink/85">Please read each question carefully and answer honestly. A &ldquo;yes&rdquo; doesn&apos;t stop you training: it means I&apos;ll check a few things with you first.</p>
      <ParqFields main={main} setMain={setMain} fu={fu} setFu={setFu} />

      <label className="mt-2 flex items-start gap-2 rounded-2xl bg-paper p-4 text-sm text-ink">
        <input type="checkbox" className="mt-0.5" checked={decl} onChange={(e) => setDecl(e.target.checked)} />
        I&apos;ve answered every question honestly, and I&apos;ll tell Chirag if my health changes.
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        disabled={busy || !allAnswered || !decl}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await unwrap(submitParq({ main, followups: fu, declaration: decl }));
            router.push("/start");
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Sending…" : "Submit"}
      </button>
    </div>
  );
}
