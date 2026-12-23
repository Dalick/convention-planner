# Project Rules: Single-File Web App

## Architecture & Constraints
- Keep the entire application self-contained in a single HTML file (`index.html`), including HTML, CSS, and JavaScript.
- Do not introduce build steps, bundlers, or external npm dependencies unless explicitly requested.
- Use clean, modern vanilla HTML5, CSS3, and ES6+ JavaScript.

## Mandatory Browser Verification Workflow
After making any UI, layout, or JavaScript change:
1. **Ensure Server Is Running:** Check if `http://localhost:3000` is reachable. If not, start the dev server in the background using `live-server --port=3000 --no-browser .` before proceeding.
2. **Inspect Live Preview:** Open `http://localhost:3000` using your browser preview tools (or refresh the active preview tab).
3. **Check Console & Network Errors:** Inspect browser console logs and network requests. Fix any runtime errors, uncaught exceptions, or broken resource links before finishing your response.
4. **Verify Layout & Responsiveness:**
   - Take a screenshot or inspect the rendered DOM to confirm elements are aligned, legible, and free of overlap or horizontal overflow.
   - Test both desktop (`1280x800`) and mobile (`390x844`) viewports when making layout changes.
   - Click through any newly added buttons, forms, or interactive states to verify they work end-to-end.
5. **Report Verification:** Briefly confirm in your final summary what you tested in the browser and that the console is clean.
