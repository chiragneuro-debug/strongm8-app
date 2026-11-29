# Rebuilding `supabase/data/library_and_templates.sql`

Run these when the program templates or the Exercise Library sheet change.

1. Download the three template files from the Drive folder "Program Templates"
   into a work folder as `beginner.xlsx`, `intermediate.xlsx` and `advanced.xlsx`
   (inside a `templates/` subfolder).
2. Refresh `library_sheet.json` from the Exercise Library sheet. The format is
   `{ "<tab>": [[name, url], ...] }`, and it goes in the work folder.
3. Run the two scripts (they need `openpyxl`):

```bash
python parse_templates.py WORK/templates/beginner.xlsx WORK/templates/intermediate.xlsx WORK/templates/advanced.xlsx WORK/templates.json
```

```bash
python gen_sql.py WORK ../../supabase/data/library_and_templates.sql
```

Then run the generated SQL in the Supabase SQL Editor. It's safe to re-run:
- the library updates in place by name
- templates are replaced
- existing programs aren't touched

Resistance Band exercises are prefixed "Band ..." so they don't collide with
the Upper body tab's names (e.g. Band Lat Pulldown vs Lat Pulldown).
