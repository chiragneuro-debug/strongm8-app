// The fitness tests for Assessment #1, from Chirag's Assessments guide.
// Level decides which sections apply (Chirag sets it on the onboarding call):
//   Beginner: vital signs, body composition, muscular endurance, balance, flexibility, aerobic
//   Intermediate: + muscular strength
//   Advanced: + muscular strength, power, anaerobic
// Section and test names match the imported Assessments sheets, so results line up.

export type Level = "Beginner" | "Intermediate" | "Advanced";
export type TestDef = {
  section: string;
  name: string;
  unit?: string;
  placeholder?: string;
  levels: Level[];
  equipment: string;
  people: string;
  how: string;
  /** Record a photo or video of it */
  camera?: boolean;
  /** Only with Chirag's guidance: shown, but the client leaves it unless asked */
  guided?: boolean;
};

const ALL: Level[] = ["Beginner", "Intermediate", "Advanced"];
const INT: Level[] = ["Intermediate", "Advanced"];
const ADV: Level[] = ["Advanced"];

export const TESTS: TestDef[] = [
  {
    section: "Vitals", name: "Resting Blood Pressure", placeholder: "120/80", levels: ALL, equipment: "Automatic BP machine",
    people: "None, or your local doctor if you don't have a machine",
    how: "Sit upright with your legs uncrossed and rest for 5 minutes first. Measure on the right arm.",
  },
  {
    section: "Vitals", name: "Resting Heart Rate", unit: "bpm", placeholder: "64", levels: ALL, equipment: "Fitness watch, or someone to count",
    people: "Optional",
    how: "After sitting comfortably for 3–5 minutes without moving much, read it from your watch, or have someone count your pulse at the wrist for 60 seconds.",
  },
  { section: "Body composition", name: "Height", unit: "cm", levels: ALL, equipment: "Tape measure", people: "Someone to measure, if you don't know it", how: "Floor to the top of your head, in centimetres, without shoes." },
  {
    section: "Body composition", name: "Weight", unit: "kg", levels: ALL, equipment: "Weight scale", people: "None",
    how: "First thing in the morning, after the toilet and before food or drink, without jewellery or heavy clothes.",
  },
  {
    section: "Body composition", name: "Waist-to-hip ratio", placeholder: "0.90", levels: ALL, equipment: "Tape measure", people: "1 person",
    how: "Waist at the level of your belly button, hips at the widest point of your buttocks with heels together, both in cm. Divide waist by hips (e.g. 85 ÷ 95 = 0.89).",
  },
  ...["Bench Press 1RM", "Squat 1RM", "Bench Pull 1RM", "Leg Press 1RM"].map((name) => ({
    section: "Muscular strength", name, unit: "kg", levels: INT, equipment: "Gym", people: "Chirag's guidance",
    how: "Only with my guidance: don't attempt a 1-rep max on your own. Leave it blank unless I've asked you to test it.", guided: true,
  })),
  {
    section: "Power", name: "Vertical Jump", unit: "cm", levels: ADV, equipment: "A smooth wall with a high ceiling, chalk, tape measure", people: "None",
    how: "Chalk your fingertips. Standing side-on to the wall, reach as high as you can and mark it. Then dip, swing your arms and jump, marking the wall at the top. Your score is the distance between the two marks.",
  },
  {
    section: "Power", name: "Standing Long Jump", unit: "cm", levels: ADV, equipment: "About 6 m of floor or grass, tape measure", people: "Someone to measure",
    how: "Toes behind a line, dip and jump forward as far as you can, landing on your feet (redo it if you fall back). Measure from the line to the back of your rearmost heel.",
  },
  {
    section: "Muscular endurance", name: "Push-Ups", unit: "reps", levels: ALL, equipment: "Camera to record", people: "Someone to watch your technique, if available", camera: true,
    how: "As many as you can with good form: hands shoulder-width, body straight, upper arms parallel to the floor at the bottom, only hands and feet touching the floor. Kneeling push-ups are fine if standard ones aren't possible yet (say so in the notes).",
  },
  {
    section: "Muscular endurance", name: "Partial Curl-Up", unit: "reps", levels: ALL, equipment: "Camera, a metronome app", people: "Optional", camera: true,
    how: "Lie on your back, knees at 90°, arms by your sides. With a metronome at 40 beats a minute (20 curl-ups a minute), slowly lift your shoulder blades off the mat and back down. Stop when you can't keep pace, or at 75.",
  },
  {
    section: "Muscular endurance", name: "Pull-Ups", unit: "reps", levels: ALL, equipment: "Pull-up bar, camera", people: "Optional", camera: true,
    how: "From a dead hang with straight arms, as many as you can with your chin clearing the bar. 0 is a fine answer.",
  },
  {
    section: "Muscular endurance", name: "YMCA Bench Press Test", unit: "reps", levels: ALL, equipment: "Bench, barbell, camera, metronome", people: "A spotter", camera: true,
    how: "Only if you're confident with the bench press. 36 kg (men) or 16 kg (women) plus the bar, metronome at 60 bpm (30 reps a minute). The bar touches your chest each rep; count reps until you can't keep pace. Leave blank if unsure.",
  },
  {
    section: "Balance", name: "Star Excursion Balance Test", placeholder: "Good / fair / poor, and any difference between legs", levels: ALL, equipment: "Camera", people: "None", camera: true,
    how: "Standing on one leg, reach as far as you can with the other foot in 8 directions, returning to the centre each time. Then switch legs. Film it and describe how it felt.",
  },
  {
    section: "Flexibility", name: "Sit-and-Reach", unit: "cm", levels: ALL, equipment: "Tape on the floor, tape measure, camera", people: "Someone to measure", camera: true,
    how: "Warm up for 3–5 minutes. Sit with feet 30 cm apart, heels at a line 38 cm from the end of the mat, knees straight. Reach forward with hands overlapped and hold 2 seconds. Measure from the line to your fingertips (minus if you don't reach it).",
  },
  {
    section: "Flexibility", name: "Back scratch Test", unit: "cm", placeholder: "+2 or -3", levels: ALL, equipment: "Tape measure, camera", people: "Someone to measure", camera: true,
    how: "One hand over the shoulder reaching down your back, the other behind your back reaching up. Measure the gap between your middle fingers: 0 if they just touch, + if they overlap, − if there's a gap.",
  },
  {
    section: "Flexibility", name: "Overhead squat", placeholder: "Pass / fail, and what felt tight", levels: ALL, equipment: "A broomstick or barbell, camera", people: "None", camera: true,
    how: "Hold the stick overhead with straight arms, hands twice shoulder-width, feet shoulder-width and toes forward. Squat as low as you can, 5 times. Film it from the front and the side.",
  },
  {
    section: "Aerobic", name: "Aerobic capacity - 12 minute run", unit: "km", levels: ALL, equipment: "Track, treadmill or a running app", people: "None",
    how: "Run (or walk-run) as far as you can in 12 minutes after a warm-up. Check with me first if you have any heart, joint or breathing problems.",
  },
  { section: "Aerobic", name: "Anaerobic Capacity", levels: ADV, equipment: "Gym", people: "Chirag's guidance", how: "Only with my guidance. Leave it blank unless I've asked you to test it.", guided: true },
];

export const testsFor = (level: string | null | undefined) => {
  const l = (["Beginner", "Intermediate", "Advanced"].includes(level ?? "") ? level : "Beginner") as Level;
  return TESTS.filter((t) => t.levels.includes(l));
};

// Blood tests and body-scan values read from reports (labs step)
export const LAB_TESTS: { section: string; name: string; unit?: string }[] = [
  { section: "Bloods", name: "Hba1c", unit: "%" },
  { section: "Bloods", name: "TSH", unit: "µIU/mL" },
  { section: "Bloods", name: "Vitamin D", unit: "ng/mL" },
  { section: "Bloods", name: "Vitamin B12", unit: "pg/mL" },
  { section: "Bloods", name: "LDL Cholesterol", unit: "mg/dL" },
  { section: "Bloods", name: "Triglycerides", unit: "mg/dL" },
  { section: "Bloods", name: "Serum testosterone (if applicable)", unit: "ng/dL" },
  { section: "Body composition", name: "% Body fat", unit: "%" },
  { section: "Body composition", name: "Bone mineral density", unit: "T-score" },
  { section: "Body composition", name: "Lean body mass", unit: "kg" },
  { section: "Body composition", name: "Visceral adipose tissue", unit: "g" },
];
