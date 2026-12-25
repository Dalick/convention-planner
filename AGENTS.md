# Project Rules: Zero-Build Modular Web App

## Architecture & Constraints
- Keep the application as a zero-build static web app using vanilla HTML5 (`index.html`), CSS3 (`styles.css`), and native ES6+ modules (`js/*.js`).
- Do not introduce build steps, bundlers, frameworks, or external npm dependencies unless explicitly requested.
- Organize JavaScript by feature/domain under `js/`:
  - `js/config.js` — Firebase config, constants, palettes, and static defaults.
  - `js/state.js` — Shared mutable `store`, pure helpers, selectors, and schedule builder.
  - `js/firebase.js` — Firebase Auth, Firestore subscriptions, batch commits, and cloud sync.
  - `js/admin.js` — Conventions, invites, attendance, member profiles/badges, and admin modals.
  - `js/timeline.js` — Day tabs, type filters, timeline grid rendering, conflict highlights, and tooltips.
  - `js/drawers.js` — Event details, Interests, Itinerary, Help guide drawers, and CSV/print exports.
  - `js/event-modal.js` — Add/Edit/Delete event modal logic.
  - `js/csv-import.js` — Tabletop Events CSV parser, grouping/diffing, and import wizard.
  - `js/main.js` — Entry point, core UI/scroll/filter wiring, and app boot.
- Keep `firebaseConfig` in `js/config.js` untouched unless explicitly instructed.
- This app is hosted live on GitHub Pages; pushing to `main` deploys to production.

## Firebase & Data Safety Guardrails
- **Preserve Firebase Config:** Never modify, remove, or replace existing `firebaseConfig` keys, project IDs, or initialization blocks unless explicitly instructed.
- **No Destructive Writes During Testing:** When testing in the browser, never delete, overwrite, or bulk-modify existing production records in Firestore, Realtime Database, or Cloud Storage. Create clearly labeled test entries (e.g., prefixed with `[TEST]`) and clean them up afterward.
- **Confirm Schema Changes:** Before adding, renaming, or changing the structure of any Firebase collections, document fields, database paths, or security rules, pause and ask for confirmation first.
- **Backward Compatibility:** Ensure any new fields or data reads gracefully handle older records that may not contain the new properties.

## Mandatory Browser Verification Workflow
After making any UI, layout, or JavaScript change:
1. **Ensure Server Is Running:** Check if `http://localhost:3000` is reachable. If not, start the dev server in the background using `live-server --port=3000 --no-browser .` before proceeding.
2. **Inspect Live Preview:** Open `http://localhost:3000` using your browser preview tools (or refresh the active preview tab).
3. **Check Console & Network Errors:** Inspect browser console logs and network requests (including Firebase connection status). Fix any runtime errors, uncaught exceptions, or permission errors before finishing your response.
4. **Verify Layout & Responsiveness:**
   - Take a screenshot or inspect the rendered DOM to confirm elements are aligned, legible, and free of overlap or horizontal overflow.
   - Test both desktop (`1280x800`) and mobile (`390x844`) viewports when making layout changes.
   - Click through any newly added buttons, forms, or interactive states to verify they work end-to-end.
5. **Report Verification:** Briefly confirm in your final summary what you tested in the browser and that the console is clean.
