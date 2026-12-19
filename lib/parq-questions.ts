// The Physical Activity Readiness Questionnaire, as on the Assessments sheet.
// Kept outside the client form so the coach pages (server) can show the same wording.
export const MAIN: { key: string; q: string; note?: boolean }[] = [
  { key: "heart_bp", q: "Has your doctor ever said that you have a heart condition OR high blood pressure?" },
  { key: "chest_pain", q: "Do you feel pain in your chest at rest, during your daily activities of living, OR when you do physical activity?" },
  { key: "dizziness", q: "Do you lose balance because of dizziness OR have you lost consciousness in the last 12 months?" },
  { key: "chronic", q: "Have you ever been diagnosed with another chronic medical condition (other than heart disease or high blood pressure)?", note: true },
  { key: "medication", q: "Are you currently taking prescribed medications for a chronic medical condition?", note: true },
  { key: "bone_joint", q: "Do you currently have (or have had within the past 12 months) a bone, joint, or soft tissue (muscle, ligament, or tendon) problem that could be made worse by becoming more physically active?", note: true },
];

export const FOLLOW: { key: string; short: string; q: string; subs: { key: string; q: string }[] }[] = [
  { key: "f1", short: "Arthritis, osteoporosis or back problems", q: "Do you have arthritis, osteoporosis or back problems?", subs: [
    { key: "f1a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f1b", q: "Do you have joint problems causing pain, a recent fracture or fracture caused by osteoporosis or cancer, displaced vertebra (e.g. spondylolisthesis), and/or spondylolysis/pars defect?" },
    { key: "f1c", q: "Have you had steroid injections or taken steroid tablets regularly for more than 3 months?" },
  ] },
  { key: "f2", short: "Cancer", q: "Do you have cancer of any kind?", subs: [
    { key: "f2a", q: "Does your cancer diagnosis include any of the following types: lung/bronchogenic, multiple myeloma (cancer of plasma cells), head, and neck?" },
    { key: "f2b", q: "Are you currently receiving cancer therapy (such as chemotherapy or radiotherapy)?" },
  ] },
  { key: "f3", short: "Heart or cardiovascular condition", q: "Do you have a heart or cardiovascular condition? This includes coronary artery disease, heart failure, diagnosed abnormality of heart rhythm", subs: [
    { key: "f3a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f3b", q: "Do you have an irregular heart beat that requires medical management (e.g. atrial fibrillation, premature ventricular contraction)?" },
    { key: "f3c", q: "Do you have chronic heart failure?" },
    { key: "f3d", q: "Do you have diagnosed coronary artery (cardiovascular) disease and have not participated in regular physical activity in the last 2 months?" },
  ] },
  { key: "f4", short: "High blood pressure", q: "Do you have high blood pressure?", subs: [
    { key: "f4a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f4b", q: "Do you have a resting blood pressure equal to or greater than 160/90 mmHg with or without medication? (Answer yes if you don't know your resting blood pressure)" },
  ] },
  { key: "f5", short: "Metabolic condition (diabetes, pre-diabetes)", q: "Do you have a metabolic condition? This includes type 1 diabetes, type 2 diabetes, pre-diabetes", subs: [
    { key: "f5a", q: "Do you often have difficulty controlling your blood sugar levels with foods, medications, or other physician-prescribed therapies?" },
    { key: "f5b", q: "Do you often suffer from signs and symptoms of low blood sugar (hypoglycemia) following exercise and/or during activities of daily living?" },
    { key: "f5c", q: "Do you have any signs or symptoms of diabetes complications such as heart or vascular disease and/or complications affecting your eyes, kidneys, or the sensation in your toes and feet?" },
    { key: "f5d", q: "Do you have other metabolic conditions (such as current pregnancy-related diabetes, chronic kidney disease, or liver problems)?" },
    { key: "f5e", q: "Are you planning to engage in what for you is unusually high (or vigorous) intensity exercise in the near future?" },
  ] },
  { key: "f6", short: "Mental health problem or learning difficulty", q: "Do you have any mental health problems or learning difficulties? This includes Alzheimer's, dementia, depression, anxiety disorder, eating disorder, psychotic disorder, intellectual disability, Down syndrome", subs: [
    { key: "f6a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f6b", q: "Do you have Down syndrome and back problems affecting nerves or muscles?" },
  ] },
  { key: "f7", short: "Respiratory disease", q: "Do you have a respiratory disease? This includes chronic obstructive pulmonary disease, asthma, pulmonary high blood pressure", subs: [
    { key: "f7a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f7b", q: "Has your doctor ever said your blood oxygen level is low at rest or during exercise and/or that you require supplemental oxygen therapy?" },
    { key: "f7c", q: "If asthmatic, do you currently have symptoms of chest tightness, wheezing, laboured breathing, consistent cough (more than 2 days/week), or have you used your rescue medication more than twice in the last week?" },
    { key: "f7d", q: "Has your doctor ever said you have high blood pressure in the blood vessels of your lungs?" },
  ] },
  { key: "f8", short: "Spinal cord injury", q: "Do you have a spinal cord injury? This includes tetraplegia and paraplegia", subs: [
    { key: "f8a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f8b", q: "Do you commonly exhibit low resting blood pressure significant enough to cause dizziness, light-headedness, and/or fainting?" },
    { key: "f8c", q: "Has your physician indicated that you exhibit sudden bouts of high blood pressure (known as autonomic dysreflexia)?" },
  ] },
  { key: "f9", short: "Stroke or TIA", q: "Have you had a stroke? This includes transient ischemic attack (TIA) or cerebrovascular event", subs: [
    { key: "f9a", q: "Do you have difficulty controlling your condition with medications or other physician-prescribed therapies?" },
    { key: "f9b", q: "Do you have any impairment in walking or mobility?" },
    { key: "f9c", q: "Have you experienced a stroke or impairment in nerves or muscles in the past 6 months?" },
  ] },
  { key: "f10", short: "Another condition, or two or more conditions", q: "Do you have any other medical condition not listed above or do you have two or more medical conditions?", subs: [
    { key: "f10a", q: "Have you experienced a blackout, fainted, or lost consciousness as a result of a head injury within the last 12 months OR have you had a diagnosed concussion within the last 12 months?" },
    { key: "f10b", q: "Do you have a medical condition that is not listed (such as epilepsy, neurological conditions, kidney problems)?" },
    { key: "f10c", q: "Do you currently live with two or more medical conditions?" },
  ] },
];

export type ParqStored = { main?: Record<string, { yes?: boolean; note?: string }>; followups?: Record<string, boolean> } | null | undefined;

/** A client's answers as the coach should read them: every yes with its question, not its key. */
export function parqRead(parq: ParqStored) {
  const main = parq?.main ?? {};
  const fu = parq?.followups ?? {};
  return {
    yes: MAIN.filter((m) => main[m.key]?.yes).map((m) => ({ key: m.key, q: m.q, note: (main[m.key]?.note ?? "").trim() })),
    conditions: FOLLOW.filter((f) => fu[f.key]).map((f) => ({
      key: f.key, short: f.short,
      subs: f.subs.map((s) => ({ key: s.key, q: s.q, answer: fu[s.key] === undefined ? null : fu[s.key] })),
    })),
    no: FOLLOW.filter((f) => fu[f.key] === false).map((f) => f.short),
    // The follow-ups only show after a yes, so "unanswered" only means something then
    unanswered: MAIN.some((m) => main[m.key]?.yes) ? FOLLOW.filter((f) => fu[f.key] === undefined).map((f) => f.short) : [],
  };
}
