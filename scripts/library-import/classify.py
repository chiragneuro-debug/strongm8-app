"""Library v2: movement pattern, equipment, reps-or-duration and title-cased
names for every exercise in the library. Writes supabase/data/library_v2.sql.

    python3 scripts/library-import/classify.py supabase/data/library_v2.sql

Sources: library_sheet.json (refreshed from the Exercise Library Google Sheet
on 2026-12-02) for names and videos, plus the template "Ex. List" names that
are already in the library. The table below is the classification; edit it
here or (better) in the app's Library tab afterwards.
"""
import json, os, re, sys

HERE = os.path.dirname(__file__)
OUT = sys.argv[1]

# name | movement | equipment (comma-separated) | r = reps, d = duration
T = """
Bench Press|Push|Barbell|r
Lat Pulldown|Vertical Pull|Cable|r
Bent Over Barbell Row|Horizontal Pull|Barbell|r
Bicep Curl|Upper Body Accessory|Dumbbell|r
Single arm cross-body tricep extension|Upper Body Accessory|Cable|r
Shoulder Press|Press|Dumbbell|r
Seated Row|Horizontal Pull|Cable|r
Chin-Up|Vertical Pull|Bodyweight|r
Dumbbell Incline bench Press|Push|Dumbbell|r
Machine Shoulder Press|Press|Machine|r
Pec Deck|Upper Body Accessory|Machine|r
Dumbbell Lateral Raise|Upper Body Accessory|Dumbbell|r
Face Pulls|Upper Body Accessory|Cable|r
Preacher Curls|Upper Body Accessory|Dumbbell|r
Reverse Cable Curls|Upper Body Accessory|Cable|r
Dumbbell Chest Press|Push|Dumbbell|r
Pull ups|Vertical Pull|Bodyweight|r
Bayesian curls|Upper Body Accessory|Cable|r
Barbell OHP|Press|Barbell|r
Push Ups|Push|Bodyweight|r
Tricep Pushdown|Upper Body Accessory|Cable|r
Overhead cable tricep extension|Upper Body Accessory|Cable|r
Neutral grip Overhead DB Press|Press|Dumbbell|r
Landmine Press|Press|Landmine|r
Dumbbell Row|Horizontal Pull|Dumbbell|r
Dumbbell Chest Press Neutral Grip|Push|Dumbbell|r
Archer Push Ups|Push|Bodyweight|r
Inverted row|Horizontal Pull|Bodyweight,Suspension (TRX)|r
Dumbbell Floor Press|Push|Dumbbell|r
Half-Kneeling Single-Arm Dumbbell Press|Press|Dumbbell|r
Dumbbell Overhead Triceps Extension|Upper Body Accessory|Dumbbell|r
Chest-Supported Dumbbell Row|Horizontal Pull|Dumbbell|r
Squat|Squat|Barbell|r
Hip thrust|Hinge|Barbell|r
Stationary Lunge|Lunge|Bodyweight,Dumbbell|r
Leg Press|Squat|Machine|r
Seated Calf Raises|Lower Body Accessory|Machine|r
Leg Extension|Lower Body Accessory|Machine|r
Standing Calf Raises|Lower Body Accessory|Machine|r
Prone Leg Curl|Lower Body Accessory|Machine|r
Bulgarian Split Squats|Lunge|Dumbbell|r
Romanian Deadlifts|Hinge|Barbell|r
Assisted Squats|Squat|Bodyweight|r
Bodyweight Squats|Squat|Bodyweight|r
Hip Bridge|Posterior Core|Bodyweight|r
Reverse Lunge|Lunge|Bodyweight,Dumbbell|r
Walking Lunge|Lunge|Dumbbell|r
Goblet Squat|Squat|Dumbbell,Kettlebell|r
Hack Squat|Squat|Machine|r
Seated Leg Curl|Lower Body Accessory|Machine|r
Single Leg Standing Bodyweight Calf Raises|Lower Body Accessory|Bodyweight|r
Smith Machine Squat|Squat|Smith Machine|r
Box Squat|Squat|Barbell,Box/Bench|r
Hip abductor|Lower Body Accessory|Machine|r
Step Ups|Lunge|Dumbbell,Box/Bench|r
Wall Sit|Squat|Bodyweight|d
Good mornings|Hinge|Barbell|r
Cable Crunch|Anterior Core|Cable|r
Dumbbell side bends|Lateral Core|Dumbbell|r
Back extension|Posterior Core|Bodyweight,Box/Bench|r
Cable twist|Rotation|Cable|r
Pallof Press|Rotation|Cable,Band|r
Jackknife|Anterior Core|Bodyweight|r
Plank|Anterior Core|Bodyweight|d
SA Farmer's Carry|Lateral Core|Dumbbell,Kettlebell|d
Side Plank|Lateral Core|Bodyweight|d
Kneeling Plank|Anterior Core|Bodyweight|d
Kneeling Side Plank|Lateral Core|Bodyweight|d
How to brace core|Technique|Bodyweight|d
Single arm seated row|Horizontal Pull|Cable|r
Ab wheel rollouts|Anterior Core|Ab Wheel|r
Supine 90/90 breathing|Anterior Core|Bodyweight|d
Dead Bugs|Anterior Core|Bodyweight|r
Bird Dogs|Posterior Core|Bodyweight|r
Single leg glute bridge|Posterior Core|Bodyweight|r
Prone Back Extension (on mat)|Posterior Core|Bodyweight|r
T-spine rotations|Mobility|Bodyweight|r
Scapular protraction and retraction|Mobility|Bodyweight|r
Scapular CARs|Mobility|Bodyweight|r
Banded internal rotation|Mobility|Band|r
Banded external rotation|Mobility|Band|r
Shoulder CARs|Mobility|Bodyweight|r
Foam roller thoracic extension|Mobility|Foam Roller|r
3-way lunge|Mobility|Bodyweight|r
High knees|Mobility|Bodyweight|r
Butt kicks|Mobility|Bodyweight|r
Cossack squats|Mobility|Bodyweight|r
Copenhagen planks|Lateral Core|Bodyweight,Box/Bench|d
Cat cow|Mobility|Bodyweight|r
Inverted hamstring stretch|Mobility|Bodyweight|r
hip 90/90 rotations|Mobility|Bodyweight|r
Couch stretch|Mobility|Bodyweight|d
Walking Leg Cradle|Mobility|Bodyweight|r
Toy Soldier|Mobility|Bodyweight|r
Ankle Wall mobility|Mobility|Bodyweight|r
Act Hip Flexor|Mobility|Bodyweight|r
Band Lat Pulldown|Vertical Pull|Band|r
Band Chest Press|Push|Band|r
Band Rows|Horizontal Pull|Band|r
Band Overhead press|Press|Band|r
Band Reverse Fly|Upper Body Accessory|Band|r
Two foot ankle hop|Plyometrics|Bodyweight|r
Squat jump|Plyometrics|Bodyweight|r
Drop freeze|Plyometrics|Bodyweight,Box/Bench|r
Single leg ankle hop|Plyometrics|Bodyweight|r
Reach jumps|Plyometrics|Bodyweight|r
Depth Jumps|Plyometrics|Box/Bench|r
Codman Pendulum Swings|Rehab|Bodyweight|d
Submax ER/IR Isometrics|Rehab|Bodyweight|d
Scapular setting|Rehab|Bodyweight|r
Push Up Plus|Rehab|Bodyweight|r
Assisted Squat|Squat|Bodyweight|r
Bodyweight Squat|Squat|Bodyweight|r
Back Squat|Squat|Barbell|r
Front Squat|Squat|Barbell|r
Suitcase Squat|Squat|Dumbbell,Kettlebell|r
SL Squat|Squat|Bodyweight|r
DB/KB Front Squat|Squat|Dumbbell,Kettlebell|r
Lateral Squat|Squat|Bodyweight,Dumbbell|r
Pistol Squat|Squat|Bodyweight|r
Pull Throughs|Hinge|Cable|r
RDL|Hinge|Barbell,Dumbbell|r
Deadlift|Hinge|Barbell|r
Sumo Deadlift|Hinge|Barbell|r
Good Morning|Hinge|Barbell|r
SL RDL|Hinge|Dumbbell,Kettlebell|r
KB Swing|Hinge|Kettlebell|r
SL Deadlift|Hinge|Dumbbell,Kettlebell|r
Step Down|Lunge|Bodyweight,Box/Bench|r
Step Up|Lunge|Dumbbell,Box/Bench|r
Lateral Lunge|Lunge|Bodyweight,Dumbbell|r
Split Squat Jump|Lunge|Bodyweight|r
Multiplanar Lunge|Lunge|Bodyweight,Dumbbell|r
SA Lat Pulldown|Vertical Pull|Cable|r
Pull-Up|Vertical Pull|Bodyweight|r
Explosive Pull-Up|Vertical Pull|Bodyweight|r
Pullover|Vertical Pull|Dumbbell,Cable|r
Low Row|Horizontal Pull|Cable|r
High Row|Horizontal Pull|Cable|r
SS Row|Horizontal Pull|Cable|r
Bench Row|Horizontal Pull|Dumbbell,Box/Bench|r
Bent Row|Horizontal Pull|Barbell,Dumbbell|r
Push-Up|Push|Bodyweight|r
Chest Press|Push|Machine,Dumbbell|r
Uneven Push-Up|Push|Bodyweight|r
Plyo Push-Up|Push|Bodyweight|r
Inc. Bench Press|Push|Barbell,Dumbbell|r
SA Bench Press|Push|Dumbbell|r
Chest Pass|Push|Medicine Ball|r
Archer Push-Up|Push|Bodyweight|r
SA Press|Press|Dumbbell,Kettlebell|r
SA Push Press|Press|Dumbbell,Kettlebell|r
SA 1/2 Kneeling Press|Press|Dumbbell,Kettlebell|r
Military Press|Press|Barbell|r
Arnold Press|Press|Dumbbell|r
Push Press|Press|Barbell|r
Pike|Anterior Core|Suspension (TRX)|r
3-Point Plank|Anterior Core|Bodyweight|d
Body Saw|Anterior Core|Suspension (TRX)|r
Rollout|Anterior Core|Ab Wheel|r
2-Point Plank|Anterior Core|Bodyweight|d
Pike+Rollback|Anterior Core|Suspension (TRX)|r
Stir the Pot|Anterior Core|Other|r
Lateral Flexion|Lateral Core|Dumbbell|r
Side Bend|Lateral Core|Dumbbell|r
SA Waiters Carry|Lateral Core|Dumbbell,Kettlebell|d
Side Plank w/Hip Abd|Lateral Core|Bodyweight|r
Side Plank w/Hip Add|Lateral Core|Bodyweight,Box/Bench|r
Kneeling Back Extension|Posterior Core|Bodyweight|r
Reverse Hip Ext|Posterior Core|Machine,Box/Bench|r
Supine Bridge|Posterior Core|Bodyweight|r
Hip Extension|Posterior Core|Bodyweight,Box/Bench|r
SL Hip Bridge|Posterior Core|Bodyweight|r
SL Hip Thruster|Posterior Core|Bodyweight,Box/Bench|r
SL Supine Bridge|Posterior Core|Bodyweight|r
Kneeling Chop|Rotation|Cable|r
Kneeling Lift|Rotation|Cable|r
Kneeling Pallof Press|Rotation|Cable,Band|r
Lift|Rotation|Cable|r
Kneeling Side Toss|Rotation|Medicine Ball|r
Side Toss|Rotation|Medicine Ball|r
SS. Chop|Rotation|Cable|r
SS. Lift|Rotation|Cable|r
SS. Pallof Press|Rotation|Cable,Band|r
Abductor|Lower Body Accessory|Machine|r
Adductor|Lower Body Accessory|Machine|r
Biceps Curl|Upper Body Accessory|Dumbbell|r
Cable Fly|Upper Body Accessory|Cable|r
Calf Press|Lower Body Accessory|Machine|r
Dips|Upper Body Accessory|Bodyweight|r
Front Raise|Upper Body Accessory|Dumbbell|r
Hamstring Curl|Lower Body Accessory|Machine|r
Reverse Curl|Upper Body Accessory|Dumbbell,Cable|r
Reverse Fly|Upper Body Accessory|Dumbbell,Cable|r
Side Raise|Upper Body Accessory|Dumbbell|r
Triceps Extension|Upper Body Accessory|Cable,Dumbbell|r
Tube Walk|Lower Body Accessory|Band|r
"""

# Typos fixed in the name (old name in the library → new)
RENAMES = {
    "Seate Leg Curl": "Seated Leg Curl",
    "Single leg standing bodyweight calf rasies": "Single Leg Standing Bodyweight Calf Raises",
    "SA Farner's Carry": "SA Farmer's Carry",
}

def title(name: str) -> str:
    """Capitalise the first letter of every word; leave the rest as written
    (so RDL, SA, DB/KB and CARs stay). 'w/' stays lower case."""
    def cap(m):
        w = m.group(0)
        return w if w.lower().startswith("w/") else w[0].upper() + w[1:]
    return re.sub(r"[A-Za-z][^\s\-/(+]*", cap, name.strip()).replace(" W/", " w/")

sheet = json.load(open(os.path.join(HERE, "library_sheet.json")))
videos, tabs = {}, {}
for tab, items in sheet.items():
    for name, url in items:
        n = name.strip()
        if not n:
            continue
        if url and not url.startswith("http"):
            url = "https://" + url
        videos.setdefault(n.lower(), url or None)
        tabs.setdefault(n.lower(), tab)

# Video chosen by Chirag where the sheet has more than one for the same exercise
VIDEO_OVERRIDES = {"face pulls": "https://youtube.com/shorts/i81dMdueu9k?si=-4hgntY1O84qF4u7"}
videos.update(VIDEO_OVERRIDES)

# The pattern the week editor groups by: the same as the library's, except the
# two accessory groups are one "Accessory" slot and technique videos have none.
SLOT = {"Upper Body Accessory": "Accessory", "Lower Body Accessory": "Accessory", "Technique": None}

# Duplicates merged into one exercise (duplicate → the one kept). Planned
# exercises using the duplicate's name are renamed to the kept one.
MERGES = {"Hip Thruster": "Hip Thrust", "SA Farmers Carry": "SA Farmer's Carry"}

rows = []
for line in T.strip().splitlines():
    name, mv, eq, meas = [x.strip() for x in line.split("|")]
    rows.append((title(name), mv, [e for e in eq.split(",") if e], "duration" if meas == "d" else "reps", videos.get(name.lower()), tabs.get(name.lower())))

def q(v):
    return "null" if v is None else "'" + str(v).replace("'", "''") + "'"
def arr(xs):
    return "array[" + ", ".join(q(x) for x in xs) + "]::text[]"

with open(OUT, "w") as f:
    f.write("-- Exercise library v2 (2026-12-03): Chirag's patterns, equipment, reps or\n")
    f.write("-- duration, title-cased names, the latest videos from the Exercise Library\n")
    f.write("-- sheet. Run AFTER migration 0023. Safe to re-run; it overwrites the\n")
    f.write("-- movement/equipment/measure of these exercises, so re-running it undoes\n")
    f.write("-- edits made in the app's Library tab. Generated by scripts/library-import/classify.py.\n\n")
    for old, new in RENAMES.items():
        f.write(f"update public.exercise_library set name = {q(new)} where lower(name) = lower({q(old)})\n")
        f.write(f"  and not exists (select 1 from public.exercise_library x where lower(x.name) = lower({q(new)}));\n")
    for dup, keep in MERGES.items():
        f.write(f"\n-- Merge {dup} into {keep}\n")
        f.write(f"update public.exercise_prescriptions ep set exercise_name = k.name, exercise_library_id = k.id\n")
        f.write(f"  from public.exercise_library k where lower(k.name) = lower({q(keep)})\n")
        f.write(f"  and (lower(ep.exercise_name) = lower({q(dup)}) or ep.exercise_library_id in (select id from public.exercise_library where lower(name) = lower({q(dup)})));\n")
        f.write(f"delete from public.exercise_library where lower(name) = lower({q(dup)})\n")
        f.write(f"  and exists (select 1 from public.exercise_library k where lower(k.name) = lower({q(keep)}));\n")
    f.write("\ninsert into public.exercise_library (name, library_tab, pattern, movement, equipment, measure, video_url) values\n")
    f.write(",\n".join(f"  ({q(n)}, {q(tab)}, {q(SLOT.get(mv, mv) if mv in SLOT else mv)}, {q(mv)}, {arr(eq)}, {q(me)}, {q(v)})" for n, mv, eq, me, v, tab in rows))
    f.write("\non conflict ((lower(name))) do update set name = excluded.name, movement = excluded.movement,\n")
    f.write("  equipment = excluded.equipment, measure = excluded.measure,\n")
    f.write("  library_tab = coalesce(public.exercise_library.library_tab, excluded.library_tab),\n")
    f.write("  pattern = excluded.pattern,\n")
    f.write("  video_url = coalesce(excluded.video_url, public.exercise_library.video_url);\n")
print(len(rows), "exercises;", sum(1 for r in rows if r[4]), "with video")
