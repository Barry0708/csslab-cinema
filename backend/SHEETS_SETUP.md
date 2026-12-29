# Google Sheets backend setup

The existing Worker remains the public API. A private Google Sheet stores a
baseline of the D1 database in `Records`, followed by atomic change events in
`Events`. An Apps Script web app reads and writes the Sheet under a script
lock. Its shared token must stay in Script Properties and Worker secrets. The
GitHub Pages frontend does not receive this token or direct Sheet access.

The Worker uses D1 until `SHEETS_BACKEND_ENABLED=1`. Keep the D1 binding and
database for rollback. Do not activate the flag on an empty spreadsheet.

## 1. Prepare the private spreadsheet

Use the **CSSLAB Cinema data** Google Sheet created for the owner account
`P76154812@gs.ncku.edu.tw`. It has exactly these tabs and headers:

| Tab | Row 1 | Initial content |
| --- | --- | --- |
| Meta | `revision` | A2 is `0` |
| Records | `table, key, json` | No data rows until import |
| Events | `revision, timestamp, changes` | No data rows until cutover |

Keep sharing private. The Sheet contains password hashes, sessions, account
identifiers and encrypted Discord configuration after import.

## 2. Deploy the Apps Script gateway

In the Sheet, open **Extensions → Apps Script**. Replace the script with
`sheets-gateway/Code.gs`. In **Project Settings → Script properties**, add:

- `SPREADSHEET_ID`: the private spreadsheet ID.
- `GATEWAY_TOKEN`: a new random secret of at least 32 bytes. Do not place it
  in source control or in a chat message.

Deploy a new **Web app**, executing as the Sheet owner, with access set to
**Anyone**. The spreadsheet itself stays private; every gateway request
requires the shared token. If the school's Google Workspace policy forbids
this web app access level, stop here and use a service account with a different
gateway rather than making the spreadsheet public.

Save the `.../exec` web app URL. Set the Worker secrets
`SHEETS_GATEWAY_URL` and `SHEETS_GATEWAY_TOKEN` to that URL and the same token.
Keep `SHEETS_BACKEND_ENABLED` unset at this stage.

## 3. Export and import the complete D1 database

First deploy the new Worker code with Sheets mode still off. Then temporarily
set the Worker secret `MIGRATION_READ_ONLY=1` to prevent writes during the
snapshot. Reads remain available; POST requests return HTTP 503.

From a machine authenticated to the **old** Cloudflare account:

```bash
cd backend
npx wrangler d1 export csslab-cinema --remote --output=database.sql
python3 scripts/d1_to_records.py database.sql records.csv
```

The converter prints a count for every table. Import `records.csv` into the
existing **Records** tab, replacing its empty contents only. Confirm all rows
arrived, `Meta!A2` is still `0`, and `Events` still has only its header.
The converter also retains the legacy `films`, `votes` and `ballots` tables
as archived records. Do not put `database.sql` or `records.csv` in GitHub.

For a migration performed with this assistant, upload the D1 SQL export
privately. It can convert and import the rows into the owner's Sheet and compare
table counts before cutover.

## 4. Cut over and verify

Check that the gateway returns the same table counts as the export. Set the
Worker secret `SHEETS_BACKEND_ENABLED=1`, then remove
`MIGRATION_READ_ONLY`. The Worker URL and frontend configuration stay the
same. Confirm Google sign-in, member list, existing ballots, a test ballot,
runoff voting, reviews, admin functions, and Discord channel settings.

Retain the D1 export and database until the Sheet has been verified in
production. To roll back, remove `SHEETS_BACKEND_ENABLED` and redeploy the
Worker; writes made in Sheets after cutover will need a separate reconciliation
before rollback.

The original `NOTIFICATION_KEY` must remain configured. It decrypts webhook
payloads that were imported from D1. If it has been lost, restore the Discord
channels through the admin interface after cutover.

## Read behavior

Each ordinary authenticated API GET makes one gateway read of the private
Sheet. The frontend refreshes at most once every 60 seconds while visible.
Each mutation reads the current revision and appends one event under the script
lock. The scheduled Worker checks deadlines once per minute. Neither the
Sheets path nor the frontend makes a D1 query after cutover.

The whole state is read on each request, so this design fits a small club.
Monitor Apps Script executions, Sheet size and latency. If the event log becomes
large, plan a verified snapshot compaction before it affects response time.
