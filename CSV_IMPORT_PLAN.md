# Tabletop Events CSV Import — Analysis & Planning

Analysis of the 6 sample Tabletop Events CSV exports in `C:\Users\scott\Downloads\Convention_CSV` against the existing data model and CSV importer in `index.html`.

---

## 1. Sample Files Overview

| File | Rows | Total Cols | Custom Cols | Multiline Cells | Short Rows (< Header) | Local Dates |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `captaincon-2027-schedule.csv` | 233 | 24 | 5 | 122 | 0 | Fri–Sun (Feb 5–7, 2027) |
| `mainecon-2027-schedule.csv` | 10 | 19 | 0 | 2 | 0 | Sat (Feb 27, 2027) |
| `mayhem-gaming-convention-2027-schedule.csv` | 70 | 23 | 4 | 20 | 52 | Fri–Sun (Apr 9–11, 2027) |
| `rising-phoenix-gamecon-2027-schedule.csv` | 114 | 26 | 7 | 17 | 114 | Thu–Sun (Apr 22–25, 2027) |
| `snowcon-17-schedule.csv` | 17 | 19 | 0 | 7 | 0 | Sat–Sun (Jan 16–17, 2027) |
| `total-con-41-schedule.csv` | 791 | 34 | 15 | 228 | 761 | Thu–Sun (Feb 18–21, 2027) |

All 6 files are UTF-8 (no BOM) with Unix (`\n`) line endings.

---

## 2. Column Analysis: Standard vs. Convention-Specific

### A. Standard Columns (Common to All 6 Files)

Every file starts with the **exact same 19 columns (indices `0`–`18`) in the exact same order**:

| Col # | Header | Observed Format / Notes | Current App Mapping (`index.html`) |
| ---: | :--- | :--- | :--- |
| 0 | `Event Name` | String; often repeated across multiple rows (different time slots) | `name` |
| 1 | `Event Number` | Unique integer per row within a con (has gaps when events are canceled) | *Not stored* (ideal stable external ID) |
| 2 | `Event Type` | Con-specific category string (2–10 unique values per file) | `type` |
| 3 | `Host Names` | GM/Host name(s); occasionally blank (e.g., 7/10 in MaineCon) | *Not stored* |
| 4 | `Description` | Multi-line text, up to ~2,265 chars, occasional Markdown | *Not stored* (`notes` is currently your group's shared notes) |
| 5 | `Price` | Bare integer string (`0`, `10`, `30`) — no `$` sign | `cost` (currently formatted `$0`, `$20`) |
| 6 | `Age Range` | Con-defined strings (`All Ages`, `Teen (13+)`, `Rated PG 13`, etc.) | *Not stored* |
| 7 | `Max Tickets` | Integer (`0` to `290`) | *Not stored* |
| 8 | `Sold Count` | Integer | *Not stored* |
| 9 | `Wait Count` | Integer | *Not stored* |
| 10 | `Starts` | Local day label + local start time (inconsistent formats — see below) | `slots` (day + start time) |
| 11 | `Start Date (UTC)` | `YYYY-MM-DDTHH:MM:SS` (UTC, without `Z` suffix) | Useful for exact date & timezone math |
| 12 | `Duration (minutes)` | Integer minutes (`30` to `1440`) | Used with start time to compute end time |
| 13 | `More Info` | External URL — ~50%+ are placeholder `http://` or malformed | Secondary link |
| 14 | `Room` | Room / hall name | `location` (combined with `Space`) |
| 15 | `Space` | Table / booth (sometimes semicolon-separated, e.g., `B6; B7; B8`) | `location` (combined with `Room`) |
| 16 | `Date Created` | ISO-like UTC timestamp | Metadata (optional) |
| 17 | `Date Updated` | ISO-like UTC timestamp | Useful for change detection on re-import |
| 18 | `View URI` | Relative path, e.g. `/conventions/captaincon-2027/schedule/1` | `links` (needs `https://tabletop.events` prefix) |

### B. Convention-Specific Custom Columns (Index `19+`)

Every column after index `18` is unique to a single convention (0% overlap by exact name across the 6 files), though several represent similar concepts under different spellings:

- **MaineCon & SnowCon:** None (19 columns total).
- **CaptainCon (5 custom):** `40K Tournament`, `Age of Sigmar Tournament`, `Dungeons and Dragons`, `Pathfinder/Starfinder`, `Warmachine` — all are `0` on every row in this export.
- **Mayhem (4 custom):** `Game System/Rules`, **`Event Type`** *(duplicate header — empty on all rows)*, `Is this a Game Club event?`, `Game Club Name`.
- **Rising Phoenix (7 custom):** `Game Title`, `Player Experience`, `Tournament Game`, `Table size`, `Game System`, `Player Needs` *(maps nicely to `supplies`)*, `Panelists` *(empty)*.
- **TotalCon (15 custom):** `Game system`, `Manufacturer`, `Table Size`, `Mask at Table Required?`, `Submission Process Review`, `Organization`, `Experience`, `Does this event count towards "Chairman of the Board"?`, **`Mask at table Required?`** *(case-variant duplicate)*, **`Email`** *(populated host PII)*, **`Phone Number`** *(populated host PII)*, `Number of Tables`, `Is this event a tournament?`, `GM Playing the Game?` *(empty)*, `Game copies requested?`.

Naming drift for equivalent concepts across conventions:
- **System:** `Game System` vs `Game system` vs `Game System/Rules`
- **Experience:** `Player Experience` vs `Experience`
- **Table size:** `Table Size` vs `Table size`
- **Tournament flag:** `Tournament Game` vs `Is this event a tournament?`

---

## 3. Potential Issues & Proposed Solutions

### Issue 1: CSV Parsing & Structural Quirks
- **Problems:**
  - **Quoted multiline cells:** 396 cells across the 6 files contain embedded `\n` line breaks inside quoted `Description` fields. The existing placeholder importer in `index.html` uses `.split(/\r?\n/)` and `.split(',')`, which will break these rows completely.
  - **Ragged/short rows:** Tabletop Events omits trailing empty custom columns per row (e.g., 761/791 rows in TotalCon and 114/114 in Rising Phoenix have fewer fields than the header). All rows have at least the 19 standard columns (`0`–`18`), and custom cells remain aligned by column index.
  - **Duplicate column names:** Mayhem has `Event Type` at both col `2` and col `20`. Mapping headers naively into `{ [header]: val }` would overwrite the real `Event Type` with an empty string. TotalCon also has `Mask at Table Required?` and `Mask at table Required?`.
- **Proposed Solutions:**
  - Implement a standards-compliant vanilla JS RFC-4180 CSV parser (character state machine handling quotes, escaped `""`, commas, and embedded newlines — keeping the zero-dependency single-file architecture).
  - Pad short rows to header length with `""`.
  - Match standard columns by **first occurrence** (or canonical index `0`–`18` after header verification) and deduplicate/disambiguate custom column headers.

### Issue 2: Date, Day Name, Time Format, & Timezone Inconsistencies
- **Problems:**
  - **`Starts` day labels aren't standardized:** CaptainCon/Rising Phoenix/SnowCon/TotalCon use weekday names (`Friday`), Mayhem uses full dates (`Friday, April 9th, 2027`), and MaineCon uses a custom string (`MaineCon 27 Convention Day!`).
  - **`Starts` time formats differ:** CaptainCon uses 24-hour (`09:30`), while the other 5 use 12-hour with extra spaces (` 1:00 PM`).
  - **`Start Date (UTC)` shifts evening events to the next day:** In TotalCon, **208 of 791** rows have a UTC date one day ahead of the local convention day (e.g., SnowCon `Saturday at 7:00 PM` = `2027-01-17T00:00:00` UTC Sunday). Parsing the day from UTC without timezone adjustment puts evening events on the wrong day.
  - **Hours outside the default `9 AM – Midnight` grid & multi-day durations:** CaptainCon has events starting at `7:30 AM` and a `1440`-minute (24-hour) Hobby Hangout ending at `37:00` (next day `1:00 PM`); TotalCon has events running `11:00 PM – 1:00 AM` (`25:00`). Right now `renderTimeline()` clamps bars to `[START_HOUR, END_HOUR]` and `addConForm` caps `END_HOUR` at `24`.
- **Proposed Solutions:**
  - Parse local start time from `Starts` (supporting both `HH:MM` and `h:mm AM/PM` with flexible whitespace).
  - Compute the convention's exact UTC offset by comparing the local start time in `Starts` against `Start Date (UTC)`, then subtract that offset from `Start Date (UTC)` to derive the **exact local calendar date and weekday** (`Saturday` for MaineCon, `Friday` for Mayhem, etc.).
  - During import, auto-detect the convention's actual days and min/max hours and offer to expand the convention's `days` / `startHour` / `endHour` if needed. For 24h or overnight events, clamp/indicate continuation past midnight clearly on the timeline (e.g., `→ +1d` badge).

### Issue 3: Multi-Session Events (Same `Event Name`, Multiple Rows)
- **Problems:**
  - Tabletop Events outputs **one row per scheduled session** (unique `Event Number` and `View URI`).
  - Many games repeat across multiple slots (e.g., 97 repeated titles in TotalCon, 27 in CaptainCon, 14 in Rising Phoenix — like *WarBonds* with 15 sessions or *Blood on the Clocktower* with 6).
  - **Subtle trap:** Rows with the same `Event Name` frequently have **different** `Room`/`Space`, `Price`, `Host Names`, or `Description` (e.g., 18/27 groups in CaptainCon and 19/97 in TotalCon differ in at least one of those fields).
  - The current app groups multiple time slots under one event (`slots: { Friday: [...] }`) with shared `cost`/`location`/`notes`, and builds `session.id` positionally (`${raw.id}__${day}__${linkIdx}`).
- **Proposed Solutions:**
  - Choose between two models (or offer a grouping option on import):
    1. **Group by `Event Name` + `Event Type`** (matching how manual multi-slot events work today), while storing per-slot metadata (`eventNumber`, `location`, `price`, `host`, `viewUri`) so slot-level differences aren't lost.
    2. **One app event per CSV row** (simpler, zero metadata conflicts, every slot has its own exact price/room/GM/sold count — though a game run 15 times appears as 15 rows).
  - Regardless of grouping, key imported sessions using Tabletop Events' stable `Event Number` (e.g., `tte-142`) rather than positional `linkIdx`, so re-imports never orphan users' pinned sessions.

### Issue 4: Re-Importing Updated Schedules Without Destroying Group Data
- **Problems:**
  - Conventions add, reschedule, and cancel events right up until con weekend.
  - Because member interests (`scott`, `sean`, etc.), `notes`, and `ticketStatus` live on the event document in `conventions/{conId}/customEvents/{eventId}` and pins live in `conventions/{conId}/pins/{userKey}`, a naive re-import would either create duplicates or wipe out your group's ratings, notes, and pins.
- **Proposed Solutions:**
  - Track the Tabletop Events `Event Number` (and convention slug from `View URI`) on imported events/sessions.
  - On re-import, **diff & preview** changes:
    - **New events:** Add.
    - **Existing events (matched by `Event Number`):** Update schedule fields (time, room, price, sold/wait counts, description) while **strictly preserving** all member interests, `notes`, `ticketStatus`, and existing pins.
    - **Missing/removed events:** Never auto-delete if anyone has rated or pinned them — flag them for review or mark as canceled.

### Issue 5: Event Types Proliferation & Demo Detection
- **Problems:**
  - The app currently hardcodes 4 primary types (`RPG`, `Class`, `Demo`, `Game`) + a 4-color `CUSTOM_PALETTE`, and renders every unique type as a button in the top filter bar.
  - Real CSVs have up to 10 verbose types (e.g., `Demo Session (all game types)`, `Board Game Puffin' Billy`, `Black Powder Era Miniatures`).
  - `isFlexibleDemoOverlap` checks `eventType === 'Demo'`, so `"Demo Session (all game types)"` wouldn't get flexible demo overlap behavior.
- **Proposed Solutions:**
  - In the import preview modal, provide an **Event Type Mapping table** with smart auto-suggestions (e.g., `RPG Session` → `RPG`, `Demo Session (all game types)` → `Demo`, `Class or Seminar` → `Class`, `Board Game*` → `Game`, or "Keep original"), while optionally preserving the original TTE category as a `subType` / tag.
  - Also expand the type filter UI (e.g., scrollable pill strip or dropdown when >6 types exist) and color palette so keeping raw types also looks clean.

### Issue 6: Dirty Data, Relative URLs, Descriptions vs. Notes, & Host PII
- **Problems:**
  - **Relative URLs:** `View URI` is `/conventions/<slug>/schedule/<num>` — must be prefixed with `https://tabletop.events`.
  - **Broken `More Info` URLs:** Over half of all rows contain bare `http://`, and several have double schemes like `http://https://...` or `http://http//...`.
  - **Price formatting:** Numeric `0`, `15` needs normalizing to `$0`, `$15` so `parseCostNumber()` and display match manual events.
  - **Description vs. Shared Notes:** Putting a 2,000-character TTE description into `notes` would clutter tooltips and mix official copy with your group's personal notes.
  - **Host PII in custom columns:** `total-con-41-schedule.csv` includes populated `Email` (750 rows) and `Phone Number` (791 rows) columns for event hosts.
- **Proposed Solutions:**
  - Prefix `View URI` with `https://tabletop.events`.
  - Sanitize `More Info`: strip empty `http://`/`https://`, repair `http://https://...` double prefixes, and ignore invalid URLs.
  - Keep `description` (and optional fields like `host`, `ageRange`, `maxTickets`, `soldCount`, `waitCount`) separate from `notes`, displayed in a collapsible section in the Event Details drawer (and searchable).
  - **Never import custom columns blindly** — default to importing only the standard 19 columns, with an optional allowlist (explicitly ignoring/redacting PII columns like `Email` and `Phone Number`).

### Issue 7: Scale, Firestore Write Limits, & Timeline Usability
- **Problems:**
  - TotalCon has **791 rows** (~265 events on Friday and Saturday alone).
  - The current placeholder importer runs sequential `await setDoc(...)` calls one by one (791 round-trips; slow and vulnerable to half-finished writes). Deleting a convention similarly deletes docs one by one.
  - Showing 265+ rows on a single day in the timeline makes finding your group's games noisy, and every hover recalculates overlaps across `ALL_SESSIONS`.
- **Proposed Solutions:**
  - Use Firestore `writeBatch` (chunked at 400–450 ops per batch, under Firestore's 500-op batch limit) with a progress indicator.
  - Support **pre-import filtering** in the import preview modal (e.g., filter by Event Type, Day, or search/checkboxes if you only want to import specific events, OR import the full catalog).
  - Consider adding a quick **"Interested / Pinned Only"** filter toggle on the timeline so you can browse all 791 events when scouting, then collapse the timeline down to just the 20–30 events your group cares about.

### Issue 8: Wrong-Convention Guard & Auto-Setup
- **Problems:**
  - `View URI` always contains the convention slug (`/conventions/total-con-41/schedule/...`) and the CSV contains exact dates. Importing a CSV into the wrong active convention would mix two schedules together.
- **Proposed Solutions:**
  - Auto-extract the convention slug, display name, dates, and hours from the CSV in the import preview.
  - Warn if the CSV slug/dates don't match the currently selected convention, and offer a one-click **"Create New Convention from this CSV"** option right inside the import flow.

---

## 4. Planning Questions (Add Your Comments Below)

### Question 1: Full catalog vs. curated import
Do you want to import the *entire* convention schedule (e.g., all 233 CaptainCon or 791 TotalCon events) and use filters/search in the app to scout events, or would you prefer to also be able to filter/pick events in the import preview before saving?


### Question 2: Duplicate `Event Name` rows (multi-slot events)
Should rows with the same `Event Name` be merged into one multi-slot event (like your current manual events, with per-slot details stored), or kept as separate rows (or a toggle)?

### Additional Notes / Feature Ideas
> **Comments:**
> Implement your proposed and suggested solutions taking into account the comments that I have made in this file. Before you do so, read back through this file and see if there are any other clarifications or answers you need. Also, let me know if you think we should create a new branch for these changes as they are likely to change a lot about the app.
