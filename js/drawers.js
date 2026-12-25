import { INTEREST_LEVEL_ORDER, INTEREST_LEVEL_STYLES } from './config.js';
import {
  store,
  escapeHTML,
  parseCostNumber,
  formatDuration,
  getOverlapMinutes,
  isFlexibleDemoOverlap,
  getActiveConvention,
  isAdmin,
  isAttendingConvention,
  canEditItinerary,
  getEventDeleteBlocker,
  canDeleteEvent,
  getMemberKeys,
  getMemberMeta,
  getTypeStyle,
  getPinnedUsersForSession,
  getMyPinnedSessions,
  eventHasAnyInterestOrPin,
  getUserInterestedEvents,
  getCombinedInterestedEvents,
  showToast,
  rebuildScheduleData
} from './state.js';
import { doc, setDoc } from './firebase.js';
import {
  renderDayTabs,
  renderTimeline,
  highlightConflicts,
  clearConflictHighlights,
  hideTooltip,
  updatePinnedCounters,
  updateInterestCounters
} from './timeline.js';
import { openEditEventModal } from './event-modal.js';

export function isInterestsDrawerOpen() {
  const drawer = document.getElementById('interestsDrawer');
  return Boolean(drawer && !drawer.classList.contains('hidden'));
}

export function closeHelpDrawer() {
  document.getElementById('helpBackdrop')?.classList.add('hidden');
  document.getElementById('helpDrawer')?.classList.add('hidden');
}

export function isHelpDrawerOpen() {
  const el = document.getElementById('helpDrawer');
  return Boolean(el && !el.classList.contains('hidden'));
}

export function renderHelpContent() {
  const container = document.getElementById('helpContent');
  if (!container) return;
  const sections = [
    {
      title: 'Getting Started & Signing In',
      open: true,
      body: `
        <ul class="list-disc pl-4 space-y-1.5 text-slate-300">
          <li>Click <strong class="text-slate-100">Sign in</strong> in the top bar and sign in with your invited <strong class="text-slate-100">Google account</strong>.</li>
          <li>Access is <strong class="text-slate-100">invite-only</strong>. If you can't sign in, ask an admin to add your email.</li>
          <li><strong class="text-slate-100">Joining a convention:</strong> Signing in does not automatically add you to a convention. Click <strong class="text-slate-100">+ Join Con</strong> to add yourself as attending (and <strong class="text-slate-100">Leave Con</strong> to remove yourself and clear your pins and interests from that convention only — with a confirmation warning if you have any pinned or interested events).</li>
          <li><strong class="text-slate-100">Live Cloud Sync:</strong> Changes sync automatically in real time. Look for the green <strong class="text-emerald-400">Live Cloud Sync</strong> dot under the title.</li>
        </ul>
      `
    },
    {
      title: 'Conventions & Default Login Convention',
      body: `
        <ul class="list-disc pl-4 space-y-1.5 text-slate-300">
          <li>Use the <strong class="text-slate-100">convention dropdown</strong> to switch conventions. Switching automatically resets the view to that convention's <strong class="text-slate-100">first day</strong>.</li>
          <li><strong class="text-slate-100">Set your default:</strong> Click <strong class="text-slate-100">☆ Set Default</strong> next to the dropdown so that convention opens automatically on sign-in. Your default is marked with a <strong class="text-amber-300">★</strong>.</li>
          <li>If you are only attending <strong class="text-slate-100">one</strong> convention, it is automatically set as your default.</li>
          <li><strong class="text-slate-100">Creating a convention:</strong> Any signed-in user can click <strong class="text-slate-100">+ New Con</strong>, enter a name, start/end dates, and daily hours.</li>
          <li><strong class="text-slate-100">Deleting a convention:</strong> You can delete conventions <strong class="text-slate-100">you created</strong>. If any event has marked interest or pinned sessions, a warning displays counts and requires confirming the checkbox before deleting.</li>
        </ul>
      `
    },
    {
      title: 'Schedule Grid & Filters',
      body: `
        <ul class="list-disc pl-4 space-y-1.5 text-slate-300">
          <li><strong class="text-slate-100">Day tabs</strong> switch which day is shown.</li>
          <li><strong class="text-slate-100">Search box:</strong> Filters by event name, type, system, host, location, description, event #, or shared notes.</li>
          <li><strong class="text-slate-100">★ Interested / Pinned toggle:</strong> Quickly collapses large convention schedules down to only events someone in your group has marked interest in or pinned.</li>
          <li><strong class="text-slate-100">All Interests dropdown:</strong> Filter to events a specific person (or everyone) is interested in.</li>
          <li><strong class="text-slate-100">Event type pills:</strong> Click <strong class="text-slate-100">RPG</strong>, <strong class="text-slate-100">Class</strong>, <strong class="text-slate-100">Demo</strong>, <strong class="text-slate-100">Game</strong>, or <strong class="text-slate-100">Event</strong> (or any custom type), or <strong class="text-slate-100">All Types</strong> to reset.</li>
          <li><strong class="text-slate-100">Sticky headers:</strong> The time header (day &amp; hours) freezes at the top when scrolling down, and the event name column stays pinned on the left when swiping across hours.</li>
          <li><strong class="text-slate-100">Desktop hover:</strong> Hovering over an event bar shows a quick preview tooltip and highlights overlapping events.</li>
        </ul>
      `
    },
    {
      title: 'Event Details, Conflicts & Pinning',
      body: `
        <p class="text-slate-300 mb-1.5">Tap or click any event row or bar to open its <strong class="text-slate-100">Event Details</strong> sidebar:</p>
        <ul class="list-disc pl-4 space-y-1.5 text-slate-300">
          <li><strong class="text-slate-100">Conflict highlighting on the grid:</strong>
            <div class="mt-1 space-y-0.5 pl-1">
              <div><span class="font-bold text-slate-100">White ring:</span> Selected slot</div>
              <div><span class="font-bold text-amber-300">Amber ring:</span> Hard conflict (fixed-time overlap)</div>
              <div><span class="font-bold text-teal-300">Dashed teal ring:</span> Flexible <strong class="text-slate-100">Demo</strong> overlap (drop-in/drop-out — does <strong class="text-slate-100">not</strong> count as a hard conflict)</div>
            </div>
          </li>
          <li><strong class="text-slate-100">Multi-slot events:</strong> Slots are ordered by convention day. Tap any slot card or <strong class="text-slate-100">Show conflicts on grid</strong> to switch to that day and highlight its overlaps.</li>
          <li><strong class="text-slate-100">Pinning:</strong> Click <strong class="text-slate-100">+ Pin</strong> on a slot to add it to <strong class="text-slate-100">My Itinerary</strong> (<strong class="text-slate-100">Pinned ✓</strong> removes it). Pinned bars show an outline on the grid.</li>
          <li><strong class="text-slate-100">One-click interest rating:</strong> Tap <strong class="text-slate-100">High</strong>, <strong class="text-slate-100">Med</strong>, <strong class="text-slate-100">Low</strong>, or <strong class="text-slate-100">None</strong> next to your name.</li>
          <li>View cost, supplies, location/room/table, ticket status, shared notes, and listing links.</li>
        </ul>
      `
    },
    {
      title: 'Adding, Editing & Deleting Events',
      body: `
        <ul class="list-disc pl-4 space-y-1.5 text-slate-300">
          <li><strong class="text-slate-100">Add an event:</strong> Click <strong class="text-slate-100">+ Add Event</strong> to add one or multiple time slots, optional per-slot URLs, cost, supplies, location, ticket status, and shared notes. Non-admins can only set their own interest level.</li>
          <li><strong class="text-slate-100">Edit an event:</strong> Open an event and click <strong class="text-slate-100">Edit Event</strong>. Non-admins can update details and their own interest without changing others' ratings.</li>
          <li><strong class="text-slate-100">Delete an event:</strong> Open an event and click <strong class="text-slate-100">Delete</strong> (always asks for confirmation first). Non-admins can only delete events if <strong class="text-slate-100">no one</strong> has marked interest, <strong class="text-slate-100">no one</strong> has pinned it, and ticket status is <strong class="text-slate-100">not Registered</strong>.</li>
        </ul>
      `
    },
    {
      title: 'My Interests',
      body: `
        <p class="text-slate-300 mb-1.5">Click <strong class="text-slate-100">My Interests</strong> (or <strong class="text-slate-100">★</strong> on phones). Always opens on <strong class="text-slate-100">My List</strong>:</p>
        <ul class="list-disc pl-4 space-y-1.5 text-slate-300">
          <li><strong class="text-slate-100">My List:</strong> Your events grouped by High, Medium, and Low interest, with time slots, cost, location, Pinned badge, and quick-rating buttons.</li>
          <li><strong class="text-slate-100">By Person:</strong> Cards stacked vertically showing each attending member's interested events and counts.</li>
          <li><strong class="text-slate-100">Combined:</strong> Every event anyone is interested in, ranked with shared favorites (2+ users) at the top, showing each interested member's colored badge and level.</li>
          <li>Filter any view with <strong class="text-slate-100">All</strong>, <strong class="text-slate-100">High</strong>, <strong class="text-slate-100">Med</strong>, or <strong class="text-slate-100">Low</strong>. Export with <strong class="text-slate-100">CSV</strong> or <strong class="text-slate-100">Print / PDF</strong>.</li>
        </ul>
      `
    },
    {
      title: 'My Itinerary',
      body: `
        <p class="text-slate-300 mb-1.5">Click <strong class="text-slate-100">My Itinerary</strong> (or <strong class="text-slate-100">Plan</strong> on phones). Always opens on your own itinerary:</p>
        <ul class="list-disc pl-4 space-y-1.5 text-slate-300">
          <li>Lists pinned sessions grouped by day in chronological order.</li>
          <li>Click <strong class="text-slate-100">×</strong> to unpin a session, or <strong class="text-slate-100">Clear</strong> to empty your itinerary.</li>
          <li>Click <strong class="text-slate-100">Compare Everyone</strong> to view everyone's pinned schedules stacked vertically by member for each day.</li>
          <li>Use <strong class="text-slate-100">Export CSV</strong> or <strong class="text-slate-100">Print / PDF</strong> to save or print your schedule.</li>
        </ul>
      `
    },
    {
      title: 'Profile, Badge Color & Theme',
      body: `
        <ul class="list-disc pl-4 space-y-1.5 text-slate-300">
          <li><strong class="text-slate-100">Me: dropdown:</strong> Switch whose itinerary and interests you're viewing (others' selections are read-only for non-admins).</li>
          <li><strong class="text-slate-100">Edit profile:</strong> Change your Display Name, Short Badge (1–2 letters), and Badge Color (13 options with live preview). Your color follows you across conventions. Non-admins can only edit their own profile.</li>
          <li><strong class="text-slate-100">Light / Dark mode:</strong> Click <strong class="text-slate-100">☀ Light</strong> / <strong class="text-slate-100">☾ Dark</strong> in the header (or the icon on the phone slim bar). Syncs to your account.</li>
        </ul>
      `
    },
    {
      title: 'Phone, Tablet & Home Screen Tips',
      body: `
        <ul class="list-disc pl-4 space-y-1.5 text-slate-300">
          <li><strong class="text-slate-100">Compact slim bar:</strong> On phones (portrait &amp; landscape), the header auto-collapses to a slim bar with <strong class="text-slate-100">☰</strong> (Menu), theme toggle, day tabs, <strong class="text-slate-100">★</strong> (Interests), and <strong class="text-slate-100">Plan</strong> (Itinerary).</li>
          <li>A badge on the Menu button shows how many filters are active. Expand <strong class="text-slate-100">Menu</strong> to access conventions, account, Add Event, filters, and <strong class="text-slate-100">? Help</strong>.</li>
          <li><strong class="text-slate-100">Auto-hide:</strong> Scrolling down hides the slim bar so the time header locks to the top; scrolling up reveals it again.</li>
          <li><strong class="text-slate-100">Desktop collapse:</strong> Click <strong class="text-slate-100">▲ Hide</strong> anytime for extra grid space.</li>
          <li><strong class="text-slate-100">Add to Home Screen:</strong>
            <div class="mt-1 space-y-0.5 pl-1">
              <div><strong class="text-slate-100">iPhone / iPad (Safari):</strong> Share → Add to Home Screen</div>
              <div><strong class="text-slate-100">Android (Chrome):</strong> ⋮ Menu → Add to Home screen / Install app</div>
            </div>
          </li>
        </ul>
      `
    }
  ];

  if (isAdmin()) {
    sections.push({
      title: 'Admin Guide & Permissions',
      isAdminSection: true,
      body: `
        <div class="space-y-2.5 text-slate-300">
          <ul class="list-disc pl-4 space-y-1.5">
            <li><strong class="text-slate-100">Users (Manage Users):</strong> Invite Google accounts, link member slots, toggle <strong class="text-slate-100">Attending</strong> per convention, grant/revoke <strong class="text-slate-100">Admin</strong> roles, pre-set <strong class="text-slate-100">Default Con</strong>, and pick user <strong class="text-slate-100">Color</strong> swatches.</li>
            <li><strong class="text-slate-100">Import CSV (Tabletop Events):</strong> Visible only to admins. Bulk-import or re-sync a convention's schedule from a Tabletop Events CSV while preserving group interests, notes, ticket statuses, and pins. See <strong class="text-purple-300">Admin Guide: Importing Event CSV Data</strong> below for the full walkthrough.</li>
            <li><strong class="text-slate-100">Full edit/delete access:</strong> Admins can edit any user's profile, color, interests, and itinerary, and delete any event or convention (with warnings when interests/pins exist).</li>
            <li><strong class="text-slate-100">Owner safeguards:</strong> The primary owner (<code class="px-1 rounded bg-slate-800 text-purple-300">scott</code>) and your own signed-in email cannot have Admin revoked by accident.</li>
          </ul>
          <div class="overflow-x-auto pt-1">
            <table class="w-full text-[10px] border-collapse">
              <thead>
                <tr class="border-b border-slate-700 text-slate-200">
                  <th class="text-left py-1 pr-2 font-bold">Action</th>
                  <th class="text-center py-1 px-2 font-bold">Member</th>
                  <th class="text-center py-1 pl-2 font-bold text-purple-300">Admin</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/70">
                <tr><td class="py-1 pr-2">View schedules, interests &amp; itineraries</td><td class="text-center text-emerald-400">Yes</td><td class="text-center text-emerald-400">Yes</td></tr>
                <tr><td class="py-1 pr-2">Join/leave cons &amp; set own default</td><td class="text-center text-emerald-400">Yes</td><td class="text-center text-emerald-400">Yes</td></tr>
                <tr><td class="py-1 pr-2">Edit own profile, color, interests &amp; pins</td><td class="text-center text-emerald-400">Yes</td><td class="text-center text-emerald-400">Yes</td></tr>
                <tr><td class="py-1 pr-2">Edit others' profiles, colors, interests &amp; pins</td><td class="text-center text-rose-400">No</td><td class="text-center text-emerald-400">Yes</td></tr>
                <tr><td class="py-1 pr-2">Create cons/events &amp; edit event details</td><td class="text-center text-emerald-400">Yes</td><td class="text-center text-emerald-400">Yes</td></tr>
                <tr><td class="py-1 pr-2">Delete conventions</td><td class="text-center text-amber-300">Own</td><td class="text-center text-emerald-400">Any</td></tr>
                <tr><td class="py-1 pr-2">Delete events</td><td class="text-center text-amber-300">Unused</td><td class="text-center text-emerald-400">Any</td></tr>
                <tr><td class="py-1 pr-2">Bulk Import CSV &amp; Manage Users</td><td class="text-center text-rose-400">No</td><td class="text-center text-emerald-400">Yes</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      `
    });

    sections.push({
      title: 'Admin Guide: Importing Event CSV Data',
      isAdminSection: true,
      body: `
        <div class="space-y-3 text-slate-300">
          <p>Use <strong class="text-slate-100">Import CSV</strong> in the top bar (or inside <strong class="text-slate-100">Menu</strong> on phones) to load or update a convention's event schedule from a <strong class="text-slate-100">Tabletop Events</strong> CSV export.</p>

          <div class="space-y-1.5">
            <div class="text-[11px] font-bold uppercase tracking-wider text-purple-300">Supported CSV Format &amp; Columns</div>
            <ul class="list-disc pl-4 space-y-1.5">
              <li><strong class="text-slate-100">Getting the file:</strong> Export the convention's events schedule CSV from Tabletop Events (<code class="px-1 rounded bg-slate-800 text-indigo-300">tabletop.events</code>). Keep the header row intact. Multi-line descriptions and quoted commas (RFC 4180) are handled automatically.</li>
              <li><strong class="text-slate-100">Required columns:</strong>
                <div class="mt-1 flex flex-wrap gap-1">
                  <code class="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-200">Event Name</code>
                  <code class="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-200">Event Number</code>
                  <code class="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-200">Event Type</code>
                  <code class="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-200">Starts</code>
                  <code class="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-200">Start Date (UTC)</code>
                  <code class="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-200">Duration (minutes)</code>
                </div>
              </li>
              <li><strong class="text-slate-100">Standard optional columns:</strong> <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Host Names</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Description</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Price</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Age Range</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Max Tickets</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Sold Count</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Wait Count</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">More Info</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Room</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Space</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Date Created</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Date Updated</code>, and <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">View URI</code> (used for direct listing links and convention slug detection).</li>
              <li><strong class="text-slate-100">Recognized custom columns:</strong> <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Game System</code> / <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">System</code> / <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Rule System</code>, <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Player Experience</code> / <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Experience</code>, and <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Player Needs</code> / <code class="whitespace-nowrap px-1 rounded bg-slate-800 text-[10px] text-slate-200">Supplies</code>. Other custom columns (such as host contact info) are safely ignored, and duplicate custom headers never overwrite standard columns.</li>
            </ul>
          </div>

          <div class="space-y-1.5">
            <div class="text-[11px] font-bold uppercase tracking-wider text-purple-300">Step-by-Step Import Wizard</div>
            <ol class="list-decimal pl-4 space-y-1.5">
              <li><strong class="text-slate-100">Select or paste the CSV:</strong> Choose a <code class="px-1 rounded bg-slate-800 text-[10px] text-slate-200">.csv</code> file, or expand <strong class="text-slate-100">Or paste raw CSV text</strong> and click <strong class="text-slate-100">Parse Pasted CSV</strong>. A summary banner confirms parsed event counts, detected convention slug, date range, days, hours, and custom columns. Click <strong class="text-slate-100">Clear / Choose Another</strong> anytime to start over.</li>
              <li><strong class="text-slate-100">Choose destination convention:</strong>
                <ul class="list-disc pl-4 mt-1 space-y-1">
                  <li><strong class="text-slate-100">Import into active convention:</strong> Adds new events and updates existing ones in the currently open convention. Warns automatically if the CSV's convention slug or dates appear to mismatch, and offers a checkbox to expand the convention's days or daily hours if the CSV runs outside current bounds.</li>
                  <li><strong class="text-slate-100">Create new convention from CSV:</strong> Auto-fills a suggested name, start/end dates, days, and daily hours so you can spin up a brand-new convention and import its schedule in one click.</li>
                </ul>
              </li>
              <li><strong class="text-slate-100">Review Event Type mapping:</strong> Each raw CSV category is auto-mapped to <strong class="text-slate-100">RPG</strong>, <strong class="text-slate-100">Class</strong>, <strong class="text-slate-100">Demo</strong>, <strong class="text-slate-100">Game</strong>, or <strong class="text-slate-100">Event</strong> (e.g., tournaments/panels/shows → Event, demos/learn &amp; play → Demo, workshops/painting/seminars → Class, RPG/LARP → RPG). Override any mapping via its dropdown or click <strong class="text-slate-100">Reset Auto-Suggestions</strong>.</li>
              <li><strong class="text-slate-100">Filter, group &amp; preview:</strong>
                <ul class="list-disc pl-4 mt-1 space-y-1">
                  <li>Combine multi-select chips for <strong class="text-slate-100">Mapped Types</strong>, <strong class="text-slate-100">CSV Types</strong>, and <strong class="text-slate-100">Days</strong> (with <strong class="text-slate-100">All | None</strong> shortcuts) plus the live <strong class="text-slate-100">Search</strong> box (name, #, host, system, location, description).</li>
                  <li><strong class="text-slate-100">Group multi-slot events</strong> (on by default): Merges rows with the same Event Name and mapped Type into a single multi-slot event (<code class="px-1 rounded bg-slate-800 text-[10px] text-indigo-300">×N</code> badge) while preserving each slot's individual event #, room/table, host, cost, ticket counts, and link. Uncheck to import every row separately.</li>
                  <li>Check live diff pills (<span class="text-emerald-400 font-bold">+New</span>, <span class="text-amber-300 font-bold">↻Updated</span>, <span class="text-slate-400 font-semibold">=Unchanged</span>), fine-tune individual checkboxes or use <strong class="text-slate-100">Select Matching</strong> / <strong class="text-slate-100">Deselect Matching</strong>, then click the green <strong class="text-slate-100">Import</strong> button to batch-sync changes to Cloud Firestore.</li>
                </ul>
              </li>
            </ol>
          </div>

          <div class="space-y-1.5">
            <div class="text-[11px] font-bold uppercase tracking-wider text-purple-300">Re-Importing &amp; Data Safety</div>
            <ul class="list-disc pl-4 space-y-1.5">
              <li><strong class="text-slate-100">Smart diff sync:</strong> Re-importing a newer CSV matches existing events by Event Number (or group key) and only writes new or changed events — unchanged rows are skipped.</li>
              <li><strong class="text-slate-100">Group data is always preserved:</strong> Member interests (keeping the highest level if previously ungrouped events merge), shared notes, ticket statuses (<code class="px-1 rounded bg-slate-800 text-[10px] text-slate-200">Registered &gt; Waitlisted &gt; Not Purchased</code>), pinned sessions, and manually added time slots are never overwritten.</li>
              <li><strong class="text-slate-100">Unlisted / canceled events:</strong> Previously imported events missing from a newer CSV that have any interest or pins are <strong class="text-slate-100">kept and flagged</strong> with an <span class="text-rose-300 font-bold">Unlisted</span> badge (same for pinned slots removed from a multi-slot event). Unlisted events with <strong class="text-slate-100">no</strong> interests or pins are left untouched unless you check <strong class="text-slate-100">Remove unlisted previously-imported events</strong>.</li>
              <li><strong class="text-slate-100">Manual events stay untouched:</strong> Events created manually via <strong class="text-slate-100">+ Add Event</strong> have no Tabletop Events number and are never modified or removed by a CSV import.</li>
            </ul>
          </div>

          <div class="p-2.5 rounded-lg bg-obsidian-900 border border-slate-800 space-y-1 text-[11px]">
            <div class="font-bold text-slate-100">Tips for Large Schedules</div>
            <ul class="list-disc pl-4 space-y-1 text-slate-400">
              <li>The preview table renders the first <strong class="text-slate-200">200</strong> matching rows for speed; click <strong class="text-indigo-300">Show all</strong> beneath the table if you need to inspect more.</li>
              <li>Sessions running past midnight are flagged <strong class="text-amber-300">+1d</strong> in the preview and align cleanly on the timeline.</li>
              <li>After importing hundreds of events, tell your group to toggle <strong class="text-slate-200">★ Interested / Pinned</strong> in the schedule header to focus only on events people care about.</li>
            </ul>
          </div>
        </div>
      `
    });
  }

  container.innerHTML = sections.map(s => `
    <details class="group rounded-xl bg-obsidian-950 border ${s.isAdminSection ? 'border-purple-500/40' : 'border-slate-800'} overflow-hidden" ${s.open ? 'open' : ''}>
      <summary class="list-none cursor-pointer select-none px-3.5 py-2.5 flex items-center justify-between gap-2 font-bold ${s.isAdminSection ? 'text-purple-300' : 'text-slate-100'} hover:bg-obsidian-850/60 transition">
        <span class="flex items-center gap-2">
          <span class="help-chevron inline-block text-[10px] text-slate-400 transition-transform duration-150">&#9654;</span>
          <span>${escapeHTML(s.title)}</span>
          ${s.isAdminSection ? `<span class="shrink-0 whitespace-nowrap px-1.5 py-0.2 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 text-[9px] font-bold">Admin Only</span>` : ''}
        </span>
      </summary>
      <div class="px-3.5 pb-3.5 pt-2 border-t border-slate-800/70">
        ${s.body}
      </div>
    </details>
  `).join('');
}

export function openHelpDrawer() {
  closeEventDrawer();
  closeInterestsDrawer();
  document.getElementById('itineraryBackdrop')?.classList.add('hidden');
  document.getElementById('itineraryDrawer')?.classList.add('hidden');
  renderHelpContent();
  document.getElementById('helpBackdrop')?.classList.remove('hidden');
  document.getElementById('helpDrawer')?.classList.remove('hidden');
}

export function openInterestsDrawer() {
  closeEventDrawer();
  closeHelpDrawer();
  store.interestsViewMode = 'single';
  renderInterests();
  document.getElementById('interestsBackdrop').classList.remove('hidden');
  document.getElementById('interestsDrawer').classList.remove('hidden');
}

export function closeInterestsDrawer() {
  document.getElementById('interestsBackdrop').classList.add('hidden');
  document.getElementById('interestsDrawer').classList.add('hidden');
}

export function renderInterests() {
  const con = getActiveConvention();
  const userLabel = getMemberMeta(store.activeUser).label;
  const canEdit = isAdmin() || store.activeUser === store.loggedInUserKey;

  const modeBar = document.getElementById('interestsViewModeBar');
  if (modeBar) {
    const modeOpts = [
      { val: 'single', label: 'My List' },
      { val: 'byPerson', label: 'By Person' },
      { val: 'combined', label: 'Combined' }
    ];
    modeBar.innerHTML = modeOpts.map(opt => {
      const active = store.interestsViewMode === opt.val;
      return `<button type="button" data-interests-mode="${opt.val}" class="px-2 py-1.5 rounded-lg text-[11px] font-bold transition ${active ? 'bg-teal-600 text-white shadow' : 'text-slate-300 hover:text-white hover:bg-obsidian-850/60'}">${opt.label}</button>`;
    }).join('');
    modeBar.querySelectorAll('[data-interests-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        store.interestsViewMode = btn.dataset.interestsMode;
        renderInterests();
      });
    });
  }

  const filterBar = document.getElementById('interestsLevelFilterBar');
  if (filterBar) {
    const filterOpts = [
      { val: 'ALL', label: 'All' },
      { val: 'High', label: 'High' },
      { val: 'Medium', label: 'Med' },
      { val: 'Low', label: 'Low' }
    ];
    filterBar.innerHTML = filterOpts.map(opt => {
      const active = store.interestsLevelFilter === opt.val;
      return `<button type="button" data-interests-filter="${opt.val}" class="px-2 py-1 rounded-lg text-[10px] font-bold border transition ${active ? 'bg-teal-600 border-teal-400 text-white' : 'bg-obsidian-900 border-slate-700 text-slate-300 hover:text-white'}">${opt.label}</button>`;
    }).join('');
    filterBar.querySelectorAll('[data-interests-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        store.interestsLevelFilter = btn.dataset.interestsFilter;
        renderInterests();
      });
    });
  }

  const content = document.getElementById('interestsContent');
  if (!content) return;

  if (store.interestsViewMode === 'combined') {
    const memberKeys = getMemberKeys();
    const combinedRows = getCombinedInterestedEvents(store.interestsLevelFilter);
    const sharedCount = combinedRows.filter(r => r.count >= 2).length;
    document.getElementById('interestsHeading').textContent = 'Combined Interests';
    document.getElementById('interestsSubheading').textContent = `${con.name} • ${combinedRows.length} event${combinedRows.length === 1 ? '' : 's'}${sharedCount ? ` • ${sharedCount} shared (2+ users)` : ''}${store.interestsLevelFilter === 'ALL' ? '' : ` • Filter: ${store.interestsLevelFilter === 'Medium' ? 'Med' : store.interestsLevelFilter}`}`;
    if (!combinedRows.length) {
      content.innerHTML = `<div class="p-6 text-center text-slate-400">${store.interestsLevelFilter === 'ALL' ? 'No events have any group interests yet.' : 'No events match this interest level filter.'}</div>`;
      return;
    }
    content.innerHTML = combinedRows.map(({ event: ev, entries, count }) => {
      const typeStyle = getTypeStyle(ev.type);
      const isFree = parseCostNumber(ev.cost) === 0;
      const isShared = count >= 2;
      const slotSummary = ev.sessions.map(s => `${s.day.slice(0, 3)} ${s.rangeStr}`).join(' • ');
      const userPillsHTML = entries.map(({ key, level }) => {
        const meta = getMemberMeta(key);
        const shortLvl = level === 'Medium' ? 'Med' : level;
        return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold ${meta.pill}"><span>${escapeHTML(meta.label)}:</span><span>${escapeHTML(shortLvl)}</span></span>`;
      }).join('');
      return `
        <div class="p-3 rounded-xl bg-obsidian-950 border ${isShared ? 'border-indigo-500/50' : 'border-slate-800'} space-y-2">
          <div class="flex items-start justify-between gap-2">
            <button type="button" data-interests-open-event="${escapeHTML(ev.id)}" class="text-left min-w-0 flex-1 group">
              <div class="font-bold text-slate-100 group-hover:text-indigo-300 transition leading-snug">${escapeHTML(ev.name)}</div>
              <div class="flex flex-wrap items-center gap-1.5 mt-1">
                <span class="px-1.5 py-0.2 rounded border text-[9px] font-bold ${typeStyle.badge}">${escapeHTML(ev.type)}</span>
                <span class="text-[10px] font-semibold ${isFree ? 'text-emerald-400' : 'text-amber-300'}">${escapeHTML(isFree ? 'Free' : ev.cost)}</span>
                ${ev.location ? `<span class="text-[10px] text-slate-400 truncate">${escapeHTML(ev.location)}</span>` : ''}
              </div>
            </button>
            <span class="shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-bold ${isShared ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300' : 'bg-slate-800 border-slate-700 text-slate-300'}">${count}${memberKeys.length ? `/${memberKeys.length}` : ''}</span>
          </div>
          ${slotSummary ? `<div class="text-[10px] text-slate-400 leading-relaxed">${escapeHTML(slotSummary)}</div>` : ''}
          <div class="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-800/70">${userPillsHTML}</div>
        </div>
      `;
    }).join('');
    content.querySelectorAll('[data-interests-open-event]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeInterestsDrawer();
        openEventDrawer(btn.dataset.interestsOpenEvent);
      });
    });
    return;
  }

  if (store.interestsViewMode === 'byPerson') {
    document.getElementById('interestsHeading').textContent = 'Interests by Person';
    document.getElementById('interestsSubheading').textContent = `${con.name} • Everyone's event interests${store.interestsLevelFilter === 'ALL' ? '' : ` (${store.interestsLevelFilter === 'Medium' ? 'Med' : store.interestsLevelFilter})`}`;
    const memberKeys = getMemberKeys();
    if (!memberKeys.length) {
      content.innerHTML = `<div class="p-6 text-center text-slate-400">No members in this convention yet.</div>`;
      return;
    }
    content.innerHTML = memberKeys.map(u => {
      const meta = getMemberMeta(u);
      const allUserEvents = getUserInterestedEvents(u, 'ALL');
      const shownEvents = getUserInterestedEvents(u, store.interestsLevelFilter);
      const hCnt = allUserEvents.filter(e => e[u] === 'High').length;
      const mCnt = allUserEvents.filter(e => e[u] === 'Medium').length;
      const lCnt = allUserEvents.filter(e => e[u] === 'Low').length;
      return `
        <div class="p-3 rounded-xl bg-obsidian-950 border border-slate-800 space-y-2">
          <div class="flex items-center justify-between gap-2 border-b border-slate-800/70 pb-1.5">
            <span class="px-1.5 py-0.5 rounded border text-[11px] font-bold ${meta.pill}">${escapeHTML(meta.label)}</span>
            <span class="text-[10px] font-semibold text-slate-400">${hCnt} High • ${mCnt} Med • ${lCnt} Low</span>
          </div>
          ${shownEvents.length ? shownEvents.map(ev => {
            const lvl = ev[u];
            const lvlStyle = INTEREST_LEVEL_STYLES[lvl];
            const shortLvl = lvl === 'Medium' ? 'Med' : lvl;
            return `
              <button type="button" data-interests-open-event="${escapeHTML(ev.id)}" class="w-full text-left flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-obsidian-850/60 transition">
                <span class="truncate text-slate-100 font-semibold">${escapeHTML(ev.name)}</span>
                <span class="shrink-0 px-1.5 py-0.5 rounded border text-[9px] font-bold ${lvlStyle.pill}">${shortLvl}</span>
              </button>
            `;
          }).join('') : `<div class="text-[10px] text-slate-500">No matching interested events</div>`}
        </div>
      `;
    }).join('');
    content.querySelectorAll('[data-interests-open-event]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeInterestsDrawer();
        openEventDrawer(btn.dataset.interestsOpenEvent);
      });
    });
    return;
  }

  const allUserEvents = getUserInterestedEvents(store.activeUser, 'ALL');
  const hCnt = allUserEvents.filter(e => e[store.activeUser] === 'High').length;
  const mCnt = allUserEvents.filter(e => e[store.activeUser] === 'Medium').length;
  const lCnt = allUserEvents.filter(e => e[store.activeUser] === 'Low').length;
  const shownEvents = getUserInterestedEvents(store.activeUser, store.interestsLevelFilter);

  document.getElementById('interestsHeading').textContent = `${userLabel}'s Interests`;
  document.getElementById('interestsSubheading').textContent = `${con.name} • ${allUserEvents.length} event${allUserEvents.length === 1 ? '' : 's'} (${hCnt} High • ${mCnt} Med • ${lCnt} Low)${canEdit ? '' : ' (Read-only)'}`;

  if (!shownEvents.length) {
    content.innerHTML = `<div class="p-6 text-center text-slate-400">${allUserEvents.length ? 'No events match this interest level filter.' : `No interests marked for ${escapeHTML(userLabel)} yet. Click any event bar to set High / Med / Low interest.`}</div>`;
    return;
  }

  const myPins = new Set(store.groupPins[store.activeUser] || []);
  const levelsToRender = store.interestsLevelFilter === 'ALL' ? INTEREST_LEVEL_ORDER : [store.interestsLevelFilter];

  content.innerHTML = levelsToRender.map(lvl => {
    const groupEvents = shownEvents.filter(e => e[store.activeUser] === lvl);
    if (!groupEvents.length) return '';
    const lvlStyle = INTEREST_LEVEL_STYLES[lvl];
    return `
      <div class="space-y-2">
        <div class="flex items-center justify-between border-b border-slate-800 pb-1">
          <span class="text-[11px] font-bold uppercase tracking-wider ${lvlStyle.heading}">${lvlStyle.label} Interest</span>
          <span class="text-[10px] font-bold text-slate-400">${groupEvents.length}</span>
        </div>
        ${groupEvents.map(ev => {
          const typeStyle = getTypeStyle(ev.type);
          const isFree = parseCostNumber(ev.cost) === 0;
          const isPinned = ev.sessions.some(s => myPins.has(s.id));
          const slotSummary = ev.sessions.map(s => `${s.day.slice(0, 3)} ${s.rangeStr}`).join(' • ');
          const quickLevels = [
            { val: 'High', label: 'High' },
            { val: 'Medium', label: 'Med' },
            { val: 'Low', label: 'Low' },
            { val: '', label: 'None' }
          ];
          return `
            <div class="p-3 rounded-xl bg-obsidian-950 border border-slate-800 space-y-2">
              <div class="flex items-start justify-between gap-2">
                <button type="button" data-interests-open-event="${escapeHTML(ev.id)}" class="text-left min-w-0 flex-1 group">
                  <div class="font-bold text-slate-100 group-hover:text-indigo-300 transition leading-snug">${escapeHTML(ev.name)}</div>
                  <div class="flex flex-wrap items-center gap-1.5 mt-1">
                    <span class="px-1.5 py-0.2 rounded border text-[9px] font-bold ${typeStyle.badge}">${escapeHTML(ev.type)}</span>
                    <span class="text-[10px] font-semibold ${isFree ? 'text-emerald-400' : 'text-amber-300'}">${escapeHTML(isFree ? 'Free' : ev.cost)}</span>
                    ${ev.location ? `<span class="text-[10px] text-slate-400 truncate">${escapeHTML(ev.location)}</span>` : ''}
                    ${isPinned ? `<span class="px-1.5 py-0.2 rounded bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-[9px] font-bold">Pinned</span>` : ''}
                  </div>
                </button>
              </div>
              ${slotSummary ? `<div class="text-[10px] text-slate-400 leading-relaxed">${escapeHTML(slotSummary)}</div>` : ''}
              <div class="flex items-center justify-end gap-1 pt-1.5 border-t border-slate-800/70">
                ${quickLevels.map(l => {
                  const active = ev[store.activeUser] === l.val;
                  return `<button type="button" data-quick-interest-event="${escapeHTML(ev.id)}" data-quick-interest-val="${l.val}" ${canEdit ? '' : 'disabled'} class="px-2 py-1 rounded text-[10px] font-bold border transition ${active ? 'bg-teal-600 border-teal-400 text-white' : 'bg-obsidian-900 border-slate-700 text-slate-400 hover:text-white'} ${canEdit ? '' : 'opacity-40 cursor-not-allowed'}">${l.label}</button>`;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }).join('');

  content.querySelectorAll('[data-interests-open-event]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeInterestsDrawer();
      openEventDrawer(btn.dataset.interestsOpenEvent);
    });
  });
  content.querySelectorAll('[data-quick-interest-event]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!canEdit) return;
      await updateEventInterest(btn.dataset.quickInterestEvent, store.activeUser, btn.dataset.quickInterestVal);
    });
  });
}

export function exportInterestsCSV() {
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  let headers;
  let rows;
  let fileSuffix;
  if (store.interestsViewMode === 'combined' || store.interestsViewMode === 'byPerson') {
    const memberKeys = getMemberKeys();
    const combined = getCombinedInterestedEvents(store.interestsLevelFilter);
    headers = ['Interested Count', 'Event Name', 'Type', 'Time Slots', 'Cost', 'Location', ...memberKeys.map(k => getMemberMeta(k).label), 'Notes', 'Event Link'];
    rows = combined.map(({ event: ev, count }) => {
      const slots = ev.sessions.map(s => `${s.day} ${s.rangeStr}`).join('; ');
      const link = (ev.links && ev.links[0]) || '';
      return [count, ev.name, ev.type, slots, ev.cost, ev.location, ...memberKeys.map(k => ev[k] || ''), ev.notes, link].map(esc).join(',');
    });
    fileSuffix = 'combined-interests';
  } else {
    const events = getUserInterestedEvents(store.activeUser, store.interestsLevelFilter);
    headers = ['Interest Level', 'Event Name', 'Type', 'Time Slots', 'Cost', 'Location', 'Ticket Status', 'Supplies', 'Notes', 'Event Link'];
    rows = events.map(ev => {
      const slots = ev.sessions.map(s => `${s.day} ${s.rangeStr}`).join('; ');
      const link = (ev.links && ev.links[0]) || '';
      return [ev[store.activeUser], ev.name, ev.type, slots, ev.cost, ev.location, ev.ticketStatus, ev.supplies, ev.notes, link].map(esc).join(',');
    });
    fileSuffix = `${store.activeUser}-interests`;
  }
  const csv = [headers.map(esc).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${store.activeConventionId}-${fileSuffix}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function printInterests() {
  const con = getActiveConvention();
  const printArea = document.getElementById('printArea');
  if (store.interestsViewMode === 'combined' || store.interestsViewMode === 'byPerson') {
    const combined = getCombinedInterestedEvents(store.interestsLevelFilter);
    printArea.innerHTML = `
      <h1 style="font-size:20px;font-weight:800;margin-bottom:4px;">${escapeHTML(con.name)} — Combined Group Interests</h1>
      <p style="font-size:12px;color:#475569;margin-bottom:16px;">${combined.length} event(s)${store.interestsLevelFilter === 'ALL' ? '' : ` • Filter: ${escapeHTML(store.interestsLevelFilter)}`}</p>
      ${combined.map(({ event: ev, entries, count }) => {
        const slots = ev.sessions.map(s => `${s.day} ${s.rangeStr}`).join(' | ');
        const who = entries.map(({ key, level }) => `${getMemberMeta(key).label}: ${level === 'Medium' ? 'Med' : level}`).join(', ');
        return `
          <div style="border-bottom:1px solid #cbd5e1;padding:8px 0;font-size:12px;">
            <strong>${escapeHTML(ev.name)}</strong> (${escapeHTML(ev.type)} • ${count} interested)
            <div style="color:#0f172a;font-weight:600;">${escapeHTML(who)}</div>
            ${slots ? `<div style="color:#334155;">${escapeHTML(slots)}</div>` : ''}
            ${ev.location ? `<div>Location: ${escapeHTML(ev.location)} | Cost: ${escapeHTML(ev.cost || '$0')}</div>` : `<div>Cost: ${escapeHTML(ev.cost || '$0')}</div>`}
          </div>
        `;
      }).join('')}
    `;
    window.print();
    return;
  }
  const userLabel = getMemberMeta(store.activeUser).label;
  const events = getUserInterestedEvents(store.activeUser, store.interestsLevelFilter);
  printArea.innerHTML = `
    <h1 style="font-size:20px;font-weight:800;margin-bottom:4px;">${escapeHTML(con.name)} — ${escapeHTML(userLabel)}'s Interests</h1>
    <p style="font-size:12px;color:#475569;margin-bottom:16px;">${events.length} event(s)${store.interestsLevelFilter === 'ALL' ? '' : ` • Filter: ${escapeHTML(store.interestsLevelFilter)}`}</p>
    ${events.map(ev => {
      const slots = ev.sessions.map(s => `${s.day} ${s.rangeStr}`).join(' | ');
      return `
        <div style="border-bottom:1px solid #cbd5e1;padding:8px 0;font-size:12px;">
          <strong>[${escapeHTML(ev[store.activeUser])}] ${escapeHTML(ev.name)}</strong> (${escapeHTML(ev.type)})
          ${slots ? `<div style="color:#334155;">${escapeHTML(slots)}</div>` : ''}
          ${ev.location ? `<div>Location: ${escapeHTML(ev.location)} | Cost: ${escapeHTML(ev.cost || '$0')}</div>` : `<div>Cost: ${escapeHTML(ev.cost || '$0')}</div>`}
          ${ev.notes ? `<div style="color:#475569;font-style:italic;">${escapeHTML(ev.notes)}</div>` : ''}
        </div>
      `;
    }).join('')}
  `;
  window.print();
}

export async function togglePin(sessionId) {
  if (!canEditItinerary(store.activeUser)) {
    if (store.currentAuthUser && !isAttendingConvention(store.activeUser)) {
      showToast('Join this convention (+ Join Con) before pinning events.', 'warn');
    }
    return;
  }
  const list = [...(store.groupPins[store.activeUser] || [])];
  const idx = list.indexOf(sessionId);
  if (idx >= 0) list.splice(idx, 1);
  else list.push(sessionId);
  store.groupPins[store.activeUser] = list;
  updatePinnedCounters();
  renderTimeline();
  if (store.db) {
    try {
      await setDoc(doc(store.db, 'conventions', store.activeConventionId, 'pins', store.activeUser), { sessions: list });
    } catch (err) { console.warn('Pin save error:', err); }
  }
}

export function openEventDrawer(eventId, focusSessionId = null) {
  const event = store.EVENTS.find(e => String(e.id) === String(eventId));
  if (!event) return;
  hideTooltip();
  closeHelpDrawer();
  store.state.activeEventId = event.id;
  const focusedFromArg = focusSessionId && event.sessions.some(s => s.id === focusSessionId)
    ? focusSessionId
    : null;
  const defaultDaySession = event.sessions.find(s => s.day === store.state.day);
  const targetConflictSessionId = focusedFromArg || (defaultDaySession ? defaultDaySession.id : null);
  store.state.activeConflictSessionId = targetConflictSessionId;
  clearConflictHighlights();
  if (targetConflictSessionId) {
    const targetSess = store.ALL_SESSIONS.find(s => s.id === targetConflictSessionId);
    if (targetSess && targetSess.day === store.state.day) {
      highlightConflicts(targetConflictSessionId);
    }
  }
  const style = getTypeStyle(event.type);
  const myPins = store.groupPins[store.activeUser] || [];
  const editablePin = canEditItinerary(store.activeUser);
  const pinDisabledTitle = !store.currentAuthUser
    ? 'Sign in to pin events'
    : !isAttendingConvention(store.activeUser)
      ? 'Join this convention (+ Join Con) to pin events'
      : 'You can only edit your own itinerary';

  const isMultiSlot = event.sessions.length > 1;
  document.getElementById('drawerTypeBadge').innerHTML = `
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${style.badge}">${escapeHTML(event.type)}${event.type === 'Demo' ? ' • Drop-in (30–60m)' : ''}</span>
      ${isMultiSlot
        ? `<span class="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold">${event.sessions.length} time slots</span>`
        : (event.eventNumber ? `<span class="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono font-bold">#${escapeHTML(event.eventNumber)}</span>` : '')}
      ${event.canceledInImport ? `<span class="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-bold">Unlisted in Latest CSV</span>` : ''}
    </div>
  `;
  document.getElementById('drawerTitle').textContent = event.name;

  const uniqueLinks = [...new Set((event.links || []).filter(Boolean))];
  const isFree = parseCostNumber(event.cost) === 0 && !String(event.cost || '').includes('–');
  const eventById = new Map(store.EVENTS.map(ev => [String(ev.id), ev]));
  const primaryDesc = String(event.description || '').trim();

  const slotsHTML = event.sessions.map(sess => {
    const pinned = myPins.includes(sess.id);
    const isHighlighted = store.state.activeConflictSessionId === sess.id;
    const others = getPinnedUsersForSession(sess.id).filter(u => u !== store.activeUser);
    const overlaps = store.ALL_SESSIONS.filter(s => s.id !== sess.id && s.day === sess.day && getOverlapMinutes(sess, s) > 0);
    const hardCount = overlaps.filter(s => !isFlexibleDemoOverlap(sess, s)).length;
    const flexCount = overlaps.length - hardCount;

    const prioritizedOverlaps = [...overlaps].sort((a, b) => {
      const aEv = eventById.get(String(a.eventId));
      const bEv = eventById.get(String(b.eventId));
      const aScore = (getPinnedUsersForSession(a.id).length > 0 ? 2 : 0) + (eventHasAnyInterestOrPin(aEv) ? 1 : 0);
      const bScore = (getPinnedUsersForSession(b.id).length > 0 ? 2 : 0) + (eventHasAnyInterestOrPin(bEv) ? 1 : 0);
      return bScore - aScore || a.startMin - b.startMin || a.eventName.localeCompare(b.eventName);
    });
    const OVERLAP_LIMIT = 8;
    const renderOverlapLine = (o) => {
      const oEv = eventById.get(String(o.eventId));
      const hasFocus = getPinnedUsersForSession(o.id).length > 0 || eventHasAnyInterestOrPin(oEv);
      return `<div class="text-[10px] ${isFlexibleDemoOverlap(sess, o) ? 'text-teal-300' : 'text-amber-300'} ${hasFocus ? 'font-bold' : ''}">${hasFocus ? '★ ' : '• '}${escapeHTML(o.eventName)} (${escapeHTML(o.rangeStr)})</div>`;
    };
    const visibleOverlapsHTML = prioritizedOverlaps.slice(0, OVERLAP_LIMIT).map(renderOverlapLine).join('');
    const extraOverlaps = prioritizedOverlaps.slice(OVERLAP_LIMIT);
    const extraOverlapsHTML = extraOverlaps.length
      ? `<details class="pt-1"><summary class="cursor-pointer text-[10px] text-slate-400 hover:text-slate-200 font-semibold select-none">Show ${extraOverlaps.length} more overlapping event${extraOverlaps.length === 1 ? '' : 's'}...</summary><div class="pt-1 space-y-0.5">${extraOverlaps.map(renderOverlapLine).join('')}</div></details>`
      : '';

    const slotMetaParts = [];
    if (isMultiSlot) {
      if (sess.location) slotMetaParts.push(`<span><span class="text-slate-500">Loc:</span> <strong class="text-slate-200">${escapeHTML(sess.location)}</strong></span>`);
      if (sess.hostNames) slotMetaParts.push(`<span><span class="text-slate-500">GM:</span> <strong class="text-slate-200">${escapeHTML(sess.hostNames)}</strong></span>`);
      if (sess.cost && sess.cost !== event.cost) {
        const slotFree = parseCostNumber(sess.cost) === 0;
        slotMetaParts.push(`<span><span class="text-slate-500">Cost:</span> <strong class="${slotFree ? 'text-emerald-400' : 'text-amber-300'}">${escapeHTML(sess.cost)}</strong></span>`);
      }
      if (sess.maxTickets !== undefined && sess.maxTickets !== null && Number(sess.maxTickets) > 0) {
        const sSold = Number(sess.soldCount || 0);
        const sMax = Number(sess.maxTickets || 0);
        const sWait = Number(sess.waitCount || 0);
        const sOut = sSold >= sMax;
        slotMetaParts.push(`<span><span class="text-slate-500">Tickets:</span> <strong class="${sOut ? 'text-rose-300' : 'text-emerald-400'}">${sSold}/${sMax}${sWait > 0 ? ` (+${sWait} wait)` : ''}</strong></span>`);
      }
    }
    const slotDesc = String(sess.description || '').trim();
    const slotDiffDescHTML = (isMultiSlot && slotDesc && slotDesc !== primaryDesc)
      ? `<details class="pt-1"><summary class="cursor-pointer text-[10px] text-indigo-300 hover:text-indigo-200 font-semibold select-none">Slot-specific description</summary><div class="pt-1 text-[11px] text-slate-300 whitespace-pre-wrap leading-relaxed">${escapeHTML(slotDesc)}</div></details>`
      : '';

    return `
      <div data-focus-slot="${escapeHTML(sess.id)}" class="p-3.5 rounded-xl bg-obsidian-950 border cursor-pointer transition ${isHighlighted ? 'border-amber-400/80 ring-1 ring-amber-400/40' : pinned ? 'border-indigo-500/70' : 'border-slate-800 hover:border-slate-600'} space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="font-bold text-slate-100 flex flex-wrap items-center gap-1.5">
              <span>${escapeHTML(sess.day)} • ${escapeHTML(sess.rangeStr)}${sess.endMin > 24 * 60 ? ' <span class="text-amber-300 text-[10px]">(+1d)</span>' : ''}</span>
              ${isMultiSlot && sess.eventNumber ? `<span class="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 text-slate-400 text-[9px] font-mono">#${escapeHTML(sess.eventNumber)}</span>` : ''}
              ${sess.isManual ? `<span class="px-1.5 py-0.2 rounded bg-teal-500/20 border border-teal-400/40 text-teal-300 text-[9px] font-bold" title="Manually added slot (preserved across CSV re-imports)">Manual</span>` : ''}
              ${sess.canceledInImport ? `<span class="px-1.5 py-0.2 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[9px] font-bold">Unlisted</span>` : ''}
            </div>
            <div class="text-[11px] text-slate-400">
              ${formatDuration(sess.duration)} •
              <span class="${hardCount ? 'text-amber-300' : 'text-emerald-400'}">${hardCount} hard conflict${hardCount === 1 ? '' : 's'}</span>
              ${flexCount ? ` • <span class="text-teal-300">${flexCount} flex demo</span>` : ''}
            </div>
          </div>
          <button type="button" data-pin-session="${escapeHTML(sess.id)}" ${editablePin ? '' : `disabled title="${escapeHTML(pinDisabledTitle)}"`} class="shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${pinned ? 'bg-indigo-600 text-white hover:bg-indigo-500' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'} ${editablePin ? '' : 'opacity-40 cursor-not-allowed'}">
            ${pinned ? 'Pinned ✓' : '+ Pin'}
          </button>
        </div>
        ${slotMetaParts.length ? `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] pt-0.5">${slotMetaParts.join('')}</div>` : ''}
        ${slotDiffDescHTML}
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" data-highlight-slot="${escapeHTML(sess.id)}" class="px-2.5 py-1 rounded-lg border text-[10px] font-bold transition ${isHighlighted ? 'bg-amber-500/20 border-amber-400/60 text-amber-200' : 'bg-obsidian-900 border-slate-700 text-slate-300 hover:text-white hover:border-slate-500'}">
            ${isHighlighted ? 'Highlighting on grid' : 'Show conflicts on grid'}
          </button>
        </div>
        ${others.length ? `<div class="flex flex-wrap items-center gap-1.5 text-[10px]"><span class="text-slate-400">Also pinned by:</span>${others.map(u => `<span class="px-1.5 py-0.5 rounded border font-bold ${getMemberMeta(u).pill}">${escapeHTML(getMemberMeta(u).label)}</span>`).join('')}</div>` : ''}
        ${overlaps.length ? `<div class="pt-1 border-t border-slate-800/70 space-y-0.5">${visibleOverlapsHTML}${extraOverlapsHTML}</div>` : ''}
        <div class="flex flex-wrap items-center gap-3">
          ${sess.link ? `<a href="${escapeHTML(sess.link)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300 font-semibold">Open Tabletop Events listing ↗</a>` : ''}
          ${isMultiSlot && sess.moreInfoUrl && sess.moreInfoUrl !== event.moreInfoUrl ? `<a href="${escapeHTML(sess.moreInfoUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[11px] text-teal-400 hover:text-teal-300 font-semibold">More Info ↗</a>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const interestRowsHTML = getMemberKeys().map(person => {
    const currentVal = event[person] || '';
    const canSet = isAdmin() || person === store.loggedInUserKey;
    const levels = [
      { val: 'High', label: 'High' },
      { val: 'Medium', label: 'Med' },
      { val: 'Low', label: 'Low' },
      { val: '', label: 'None' }
    ];
    return `
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold text-slate-200">${escapeHTML(getMemberMeta(person).label)}</span>
        <div class="flex items-center gap-1">
          ${levels.map(l => {
            const active = currentVal === l.val;
            return `<button type="button" data-interest-person="${escapeHTML(person)}" data-interest-val="${l.val}" ${canSet ? '' : 'disabled'} class="px-2.5 py-1.5 sm:py-1 rounded text-[10px] font-bold border transition ${active ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-obsidian-900 border-slate-700 text-slate-400 hover:text-white'} ${canSet ? '' : 'opacity-40 cursor-not-allowed'}">${l.label}</button>`;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');

  const deleteBlocker = getEventDeleteBlocker(event);
  const allowDelete = canDeleteEvent(event);
  const deleteTitle = !store.currentAuthUser
    ? 'Sign in to delete events'
    : allowDelete
      ? 'Delete this event'
      : `Cannot delete: ${deleteBlocker.reasons.join(', ')}`;

  const hasTicketStats = event.maxTickets !== undefined && event.maxTickets !== null && Number(event.maxTickets) > 0;
  const soldCnt = Number(event.soldCount || 0);
  const maxTix = Number(event.maxTickets || 0);
  const waitCnt = Number(event.waitCount || 0);
  const isSoldOut = hasTicketStats && soldCnt >= maxTix;
  const descText = String(event.description || '').trim();
  const descLong = descText.length > 360;
  const descHTML = descText
    ? (descLong
      ? `<div class="pt-2 border-t border-slate-800">
          <div class="text-[10px] font-bold uppercase text-slate-500 mb-1">Description</div>
          <div id="drawerDescShort" class="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">${escapeHTML(descText.slice(0, 360))}…</div>
          <div id="drawerDescFull" class="hidden text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">${escapeHTML(descText)}</div>
          <button type="button" id="drawerDescToggleBtn" class="mt-1 text-[11px] font-bold text-indigo-400 hover:text-indigo-300">Show full description</button>
        </div>`
      : `<div class="pt-2 border-t border-slate-800"><div class="text-[10px] font-bold uppercase text-slate-500 mb-1">Description</div><div class="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">${escapeHTML(descText)}</div></div>`)
    : '';

  document.getElementById('drawerContent').innerHTML = `
    <div class="p-4 rounded-xl bg-obsidian-950 border border-slate-800 space-y-3">
      <div class="flex items-center justify-end gap-2 pb-2 border-b border-slate-800">
        <button type="button" id="drawerEditEventBtn" ${store.currentAuthUser ? '' : 'disabled title="Sign in to edit events"'} class="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-300 text-[11px] font-bold transition ${store.currentAuthUser ? '' : 'opacity-40 cursor-not-allowed'}">Edit Event</button>
        <button type="button" id="drawerDeleteEventBtn" ${allowDelete ? '' : 'disabled'} title="${escapeHTML(deleteTitle)}" class="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 text-[11px] font-bold transition ${allowDelete ? '' : 'opacity-40 cursor-not-allowed'}">Delete</button>
      </div>
      ${event.canceledInImport ? `<div class="text-[10px] text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg px-2.5 py-1.5 font-semibold">This event was missing from the latest CSV import (preserved because of group interests or pins).</div>` : ''}
      ${!allowDelete && store.currentAuthUser ? `<div class="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">Cannot delete: ${escapeHTML(deleteBlocker.reasons.join(', '))}. Only admins can delete this event.</div>` : ''}
      <div class="grid grid-cols-2 gap-3">
        <div><div class="text-[10px] font-bold uppercase text-slate-500">Cost</div><div class="text-sm font-extrabold ${isFree ? 'text-emerald-400' : 'text-amber-300'}">${escapeHTML(isFree ? '$0 (Free)' : event.cost)}</div></div>
        <div><div class="text-[10px] font-bold uppercase text-slate-500">Supplies</div><div class="text-xs font-semibold text-slate-200">${escapeHTML(event.supplies || 'NA')}</div></div>
        <div><div class="text-[10px] font-bold uppercase text-slate-500">Location / Table</div><div class="text-xs font-semibold text-slate-200">${escapeHTML(event.location || 'TBD')}</div></div>
        <div><div class="text-[10px] font-bold uppercase text-slate-500">Ticket Status</div><div class="text-xs font-bold ${event.ticketStatus === 'Registered' ? 'text-emerald-400' : event.ticketStatus === 'Waitlisted' ? 'text-amber-300' : 'text-slate-300'}">${escapeHTML(event.ticketStatus || 'Not Purchased')}</div></div>
        ${event.hostNames ? `<div><div class="text-[10px] font-bold uppercase text-slate-500">Host / GM</div><div class="text-xs font-semibold text-slate-200">${escapeHTML(event.hostNames)}</div></div>` : ''}
        ${event.system ? `<div><div class="text-[10px] font-bold uppercase text-slate-500">System</div><div class="text-xs font-semibold text-slate-200">${escapeHTML(event.system)}</div></div>` : ''}
        ${event.experience ? `<div class="col-span-2"><div class="text-[10px] font-bold uppercase text-slate-500">Experience</div><div class="text-xs font-semibold text-slate-200">${escapeHTML(event.experience)}</div></div>` : ''}
        ${event.ageRange ? `<div><div class="text-[10px] font-bold uppercase text-slate-500">Age Range</div><div class="text-xs font-semibold text-slate-200">${escapeHTML(event.ageRange)}</div></div>` : ''}
        ${hasTicketStats ? `<div><div class="text-[10px] font-bold uppercase text-slate-500">Tickets</div><div class="text-xs font-bold ${isSoldOut ? 'text-rose-300' : 'text-emerald-400'}">${soldCnt} / ${maxTix} sold${waitCnt > 0 ? ` • ${waitCnt} waitlist` : ''}</div></div>` : ''}
      </div>
      ${descHTML}
      ${event.notes ? `<div class="pt-2 border-t border-slate-800"><div class="text-[10px] font-bold uppercase text-slate-500 mb-1">Shared Notes</div><div class="text-xs text-slate-200 whitespace-pre-wrap">${escapeHTML(event.notes)}</div></div>` : ''}
      <div class="pt-2 border-t border-slate-800 space-y-2"><div class="text-[10px] font-bold uppercase text-slate-500">Group Interest (One-Click)</div>${interestRowsHTML}</div>
      ${(uniqueLinks.length || event.moreInfoUrl) ? `<div class="pt-2 border-t border-slate-800 space-y-1">
        <div class="text-[10px] font-bold uppercase text-slate-500">Event Links</div>
        ${uniqueLinks.map((url, idx) => `<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer" class="block truncate text-indigo-400 hover:text-indigo-300 font-medium">${uniqueLinks.length > 1 ? `Listing #${idx + 1}: ` : 'Tabletop Events: '}${escapeHTML(url)} ↗</a>`).join('')}
        ${event.moreInfoUrl && !uniqueLinks.includes(event.moreInfoUrl) ? `<a href="${escapeHTML(event.moreInfoUrl)}" target="_blank" rel="noopener noreferrer" class="block truncate text-teal-400 hover:text-teal-300 font-medium">More Info: ${escapeHTML(event.moreInfoUrl)} ↗</a>` : ''}
      </div>` : ''}
    </div>
    <div class="space-y-2.5">
      <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Available Time Slots (${event.totalSlots})</div>
      ${slotsHTML}
    </div>
  `;

  document.getElementById('drawerDescToggleBtn')?.addEventListener('click', e => {
    const shortEl = document.getElementById('drawerDescShort');
    const fullEl = document.getElementById('drawerDescFull');
    const expanded = !fullEl.classList.contains('hidden');
    shortEl.classList.toggle('hidden', !expanded);
    fullEl.classList.toggle('hidden', expanded);
    e.target.textContent = expanded ? 'Show full description' : 'Show less';
  });

  document.getElementById('drawerEditEventBtn')?.addEventListener('click', () => {
    if (!store.currentAuthUser) return;
    openEditEventModal(event.id);
  });
  document.getElementById('drawerDeleteEventBtn')?.addEventListener('click', () => {
    if (!canDeleteEvent(event)) {
      showToast(deleteTitle, 'warn');
      return;
    }
    store.pendingDeleteEventId = event.id;
    document.getElementById('deleteEventMessage').textContent = `Permanently delete "${event.name}" and all of its time slots?`;
    document.getElementById('deleteEventModal').classList.remove('hidden');
  });
  document.querySelectorAll('[data-interest-person]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await updateEventInterest(event.id, btn.dataset.interestPerson, btn.dataset.interestVal);
      openEventDrawer(event.id, store.state.activeConflictSessionId);
    });
  });
  document.querySelectorAll('[data-pin-session]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      if (!editablePin) return;
      togglePin(btn.dataset.pinSession);
      openEventDrawer(event.id, btn.dataset.pinSession);
    });
  });
  const focusSlotOnGrid = (sessionId) => {
    const sess = store.ALL_SESSIONS.find(s => s.id === sessionId);
    if (!sess) return;
    if (sess.day !== store.state.day) {
      store.state.day = sess.day;
      renderDayTabs();
    }
    store.state.activeConflictSessionId = sessionId;
    renderTimeline();
    openEventDrawer(event.id, sessionId);
  };
  document.querySelectorAll('[data-highlight-slot]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      focusSlotOnGrid(btn.dataset.highlightSlot);
    });
  });
  document.querySelectorAll('[data-focus-slot]').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('a, button')) return;
      focusSlotOnGrid(card.dataset.focusSlot);
    });
  });

  document.getElementById('eventDrawerBackdrop').classList.remove('hidden');
  document.getElementById('eventDrawer').classList.remove('hidden');
}

export function closeEventDrawer() {
  document.getElementById('eventDrawerBackdrop').classList.add('hidden');
  document.getElementById('eventDrawer').classList.add('hidden');
  store.state.activeEventId = null;
  store.state.activeConflictSessionId = null;
  clearConflictHighlights();
  hideTooltip();
}

export async function updateEventInterest(eventId, person, level) {
  const target = store.customEvents.find(e => String(e.id) === String(eventId));
  if (!target) return;
  target[person] = level;
  rebuildScheduleData();
  updateInterestCounters();
  renderTimeline();
  if (isInterestsDrawerOpen()) renderInterests();
  if (store.db) {
    try {
      await setDoc(doc(store.db, 'conventions', store.activeConventionId, 'customEvents', String(eventId)), { [person]: level }, { merge: true });
    } catch (err) { console.warn('Interest save error:', err); }
  }
}

export function renderItinerary() {
  const con = getActiveConvention();
  const userLabel = getMemberMeta(store.activeUser).label;
  const toggleBtn = document.getElementById('toggleCompareBtn');
  if (toggleBtn) toggleBtn.textContent = store.compareMode ? 'Single View' : 'Compare Everyone';
  const clearBtn = document.getElementById('clearItineraryBtn');
  if (clearBtn) clearBtn.disabled = !canEditItinerary(store.activeUser);

  const content = document.getElementById('itineraryContent');
  if (store.compareMode) {
    document.getElementById('itineraryHeading').textContent = 'Compare Everyone';
    document.getElementById('itinerarySubheading').textContent = `${con.name} • Side-by-side pinned schedules`;
    const memberKeys = getMemberKeys();
    content.innerHTML = store.DAYS.map(day => `
      <div class="space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-indigo-300 border-b border-slate-800 pb-1">${escapeHTML(day)}</div>
        <div class="grid grid-cols-1 gap-2">
          ${memberKeys.map(u => {
            const pins = store.groupPins[u] || [];
            const daySessions = store.ALL_SESSIONS.filter(s => s.day === day && pins.includes(s.id)).sort((a, b) => a.startMin - b.startMin);
            const meta = getMemberMeta(u);
            return `
              <div class="p-2.5 rounded-xl bg-obsidian-950 border border-slate-800 space-y-1">
                <div class="text-[11px] font-bold"><span class="px-1.5 py-0.5 rounded border ${meta.pill}">${escapeHTML(meta.label)}</span></div>
                ${daySessions.length ? daySessions.map(s => `<div class="text-[11px] text-slate-200">• <strong>${escapeHTML(s.rangeStr)}</strong> — ${escapeHTML(s.eventName)}</div>`).join('') : `<div class="text-[10px] text-slate-500">Free all day</div>`}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `).join('');
    return;
  }

  const sessions = getMyPinnedSessions();
  document.getElementById('itineraryHeading').textContent = `${userLabel}'s Itinerary`;
  document.getElementById('itinerarySubheading').textContent = `${con.name} • ${sessions.length} pinned session${sessions.length === 1 ? '' : 's'}${canEditItinerary(store.activeUser) ? '' : ' (Read-only)'}`;
  if (!sessions.length) {
    content.innerHTML = `<div class="p-6 text-center text-slate-400">No sessions pinned yet. Click any event bar to pin slots.</div>`;
    return;
  }
  content.innerHTML = store.DAYS.map(day => {
    const daySess = sessions.filter(s => s.day === day);
    if (!daySess.length) return '';
    return `
      <div class="space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-indigo-300 border-b border-slate-800 pb-1">${escapeHTML(day)}</div>
        ${daySess.map(s => `
          <div class="p-3 rounded-xl bg-obsidian-950 border border-slate-800 flex items-start justify-between gap-2">
            <div>
              <div class="font-bold text-slate-100">${escapeHTML(s.eventName)}</div>
              <div class="text-[11px] text-slate-400">${escapeHTML(s.rangeStr)} • ${formatDuration(s.duration)} ${s.location ? `• ${escapeHTML(s.location)}` : ''}</div>
            </div>
            ${canEditItinerary(store.activeUser) ? `<button type="button" data-unpin-id="${escapeHTML(s.id)}" class="text-rose-400 hover:text-rose-300 text-sm font-bold">&times;</button>` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }).join('');
  content.querySelectorAll('[data-unpin-id]').forEach(btn => {
    btn.addEventListener('click', () => { togglePin(btn.dataset.unpinId); renderItinerary(); });
  });
}

export function exportItineraryCSV() {
  const sessions = getMyPinnedSessions();
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = ['Day', 'Time', 'Duration', 'Type', 'Event Name', 'Cost', 'Supplies', 'Location', 'Ticket Status', 'Notes', 'Sean', 'Laura', 'Dave', 'Scott', 'Event Link'];
  const rows = sessions.map(s => [s.day, s.rangeStr, formatDuration(s.duration), s.eventType, s.eventName, s.cost, s.supplies, s.location, s.ticketStatus, s.notes, s.sean, s.laura, s.dave, s.scott, s.link].map(esc).join(','));
  const csv = [headers.map(esc).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${store.activeConventionId}-${store.activeUser}-itinerary.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function printItinerary() {
  const con = getActiveConvention();
  const sessions = getMyPinnedSessions();
  const printArea = document.getElementById('printArea');
  printArea.innerHTML = `
    <h1 style="font-size:20px;font-weight:800;margin-bottom:4px;">${escapeHTML(con.name)} — ${escapeHTML(getMemberMeta(store.activeUser).label)}'s Itinerary</h1>
    <p style="font-size:12px;color:#475569;margin-bottom:16px;">${sessions.length} pinned session(s)</p>
    ${sessions.map(s => `
      <div style="border-bottom:1px solid #cbd5e1;padding:8px 0;font-size:12px;">
        <strong>${escapeHTML(s.day)} • ${escapeHTML(s.rangeStr)}</strong> — ${escapeHTML(s.eventName)} (${escapeHTML(s.eventType)})
        ${s.location ? ` | Location: ${escapeHTML(s.location)}` : ''}
        ${s.notes ? `<div style="color:#475569;font-style:italic;">${escapeHTML(s.notes)}</div>` : ''}
      </div>
    `).join('')}
  `;
  window.print();
}

export function bindDrawerEvents() {
  document.getElementById('closeEventDrawerBtn').addEventListener('click', closeEventDrawer);
  document.getElementById('eventDrawerBackdrop').addEventListener('click', closeEventDrawer);

  document.getElementById('openHelpBtn')?.addEventListener('click', openHelpDrawer);
  document.getElementById('closeHelpBtn')?.addEventListener('click', closeHelpDrawer);
  document.getElementById('helpBackdrop')?.addEventListener('click', closeHelpDrawer);
  document.getElementById('helpExpandAllBtn')?.addEventListener('click', () => {
    document.querySelectorAll('#helpContent details').forEach(d => { d.open = true; });
  });
  document.getElementById('helpCollapseAllBtn')?.addEventListener('click', () => {
    document.querySelectorAll('#helpContent details').forEach(d => { d.open = false; });
  });

  document.getElementById('openInterestsBtn')?.addEventListener('click', openInterestsDrawer);
  document.getElementById('openInterestsCompactBtn')?.addEventListener('click', openInterestsDrawer);
  document.getElementById('closeInterestsBtn')?.addEventListener('click', closeInterestsDrawer);
  document.getElementById('interestsBackdrop')?.addEventListener('click', closeInterestsDrawer);
  document.getElementById('exportInterestsCsvBtn')?.addEventListener('click', exportInterestsCSV);
  document.getElementById('printInterestsBtn')?.addEventListener('click', printInterests);

  const openItinerary = () => {
    closeInterestsDrawer();
    closeHelpDrawer();
    store.compareMode = false;
    renderItinerary();
    document.getElementById('itineraryBackdrop').classList.remove('hidden');
    document.getElementById('itineraryDrawer').classList.remove('hidden');
  };
  document.getElementById('openItineraryBtn').addEventListener('click', openItinerary);
  document.getElementById('openItineraryCompactBtn')?.addEventListener('click', openItinerary);

  document.getElementById('toggleCompareBtn').addEventListener('click', () => {
    store.compareMode = !store.compareMode;
    renderItinerary();
  });
  const closeItin = () => {
    document.getElementById('itineraryBackdrop').classList.add('hidden');
    document.getElementById('itineraryDrawer').classList.add('hidden');
  };
  document.getElementById('closeItineraryBtn').addEventListener('click', closeItin);
  document.getElementById('itineraryBackdrop').addEventListener('click', closeItin);
  document.getElementById('exportCsvBtn').addEventListener('click', exportItineraryCSV);
  document.getElementById('printItineraryBtn').addEventListener('click', printItinerary);
  document.getElementById('clearItineraryBtn').addEventListener('click', async () => {
    if (!canEditItinerary(store.activeUser)) return;
    store.groupPins[store.activeUser] = [];
    if (store.db) {
      try { await setDoc(doc(store.db, 'conventions', store.activeConventionId, 'pins', store.activeUser), { sessions: [] }); } catch (err) { console.warn(err); }
    }
    updatePinnedCounters();
    renderItinerary();
    renderTimeline();
  });
}
