# Importing a client's history from Google Sheets

These scripts turn a client's **Program** sheet and **Assessments** sheet into
SQL for Supabase, plus a data-quality report. Client data never goes into this
repository: everything is written to `import-output/`, which git ignores.

## 1. Download the sheets (Claude does this)

Each sheet is fetched through the Sheets API (`spreadsheets.get` with grid
data) and converted to a compact grid file. Ask for the link fields too, or
most video links are lost (they're smart chips or links on the text):
`sheets.properties.title, sheets.data.startRow, sheets.data.startColumn,
sheets.data.rowData.values.formattedValue, .hyperlink,
.chipRuns.chip.richLinkProperties.uri, .textFormatRuns.format.link.uri`

```bash
python to_grid.py <api-response.json> WORK/raw/<key>.json
```

```bash
python to_grid.py <assessments-response.json> WORK/raw/assess_<key>.json
```

## 2. Parse the Program sheet

```bash
python parse_program.py WORK/raw/<key>.json WORK/parsed/<key>.json kg
```

It reads:
- every `Week N` tab (all three layouts used so far)
- Weight tracking, Goals, and the older Feedback tab

## 3. Generate SQL and the report

List the clients in `import-output/clients.json`:

```json
[{"key": "client1", "name": "Client Name", "email": "...", "latest_week_start": "2026-11-23", "weight_unit": "kg"}]
```

`latest_week_start` is the Monday the client's newest Week tab started. The
sheets have no dates, so every other week is counted back from it, 7 days per
week number.

```bash
python gen_import_sql.py ../../import-output/clients.json WORK/parsed ../../import-output
```

```bash
python gen_assessments_sql.py ../../import-output/clients.json WORK/raw ../../import-output
```

## 4. Run the SQL

In the Supabase SQL Editor, for each client, run `import_<key>.sql` first, then
`import_<key>_assessments.sql`.

Every file is safe to re-run. It replaces that client's previous import and
leaves anything logged in the app untouched:
- the program marked `sheets_import`
- the imported weights, nutrition, cardio logs, goals and assessments

## What isn't imported yet

- **Coaching Notes docs and intake sheets.** During the pilot the assistant
  coach keeps writing to the Docs, so importing a copy now would leave two
  versions drifting apart. They move over at cutover (Phase 10).
- **Green progression highlights on past weeks.** Weeks built in the app get
  them; imported history doesn't need them.
