import {
  DEFAULT_CAPTAINCON,
  EMPTY_FALLBACK_CON,
  USER_META,
  BADGE_COLOR_OPTIONS,
  MEMBER_BADGE_PALETTE,
  TYPE_STYLES,
  CUSTOM_PALETTE,
  NON_MEMBER_EVENT_FIELDS,
  INTEREST_LEVEL_ORDER,
  INTEREST_LEVEL_SCORE,
  SESSION_CON_STORAGE_KEY,
  SESSION_DAY_STORAGE_KEY
} from './config.js';

export const store = {
  // Firebase handles & subscriptions
  app: null,
  db: null,
  auth: null,
  currentAuthUser: null,
  unsubConventions: null,
  unsubCustomEvents: null,
  unsubPins: null,
  unsubMembers: null,
  unsubAllowedUsers: null,
  unsubMyAllowedUser: null,
  unsubUserPrefs: null,

  // Cloud & domain data
  allowedUsers: [],
  allowedUserDocs: {},
  allUserPrefsByEmail: {},
  conventions: [],
  activeConventionId: '',
  authStateResolved: false,
  lastBuiltConventionId: null,
  userDefaultConventionId: null,
  userDefaultPrefLoaded: false,
  hasResolvedInitialCon: false,
  resolvingInitialCon: false,
  dynamicMembers: {},
  customEvents: [],
  isLoadingEvents: false,
  groupPins: { scott: [], sean: [], laura: [], dave: [] },

  // Active user & UI state
  activeUser: 'scott',
  loggedInUserKey: 'scott',
  currentUserRole: '',
  currentAuthDisplayName: '',
  selectedProfilePill: BADGE_COLOR_OPTIONS[0].pill,
  editingEventId: null,
  pendingDeleteEventId: null,
  pendingAdminAction: null,
  compareMode: false,
  interestsViewMode: 'single', // 'single' | 'byPerson' | 'combined'
  interestsLevelFilter: 'ALL',
  toastTimer: null,
  lastHiddenAt: 0,
  isReconnecting: false,
  lastIsCompact: false,
  headerExpanded: true,
  lastScrollY: 0,

  // Derived schedule data
  DAYS: [...DEFAULT_CAPTAINCON.days],
  START_HOUR: DEFAULT_CAPTAINCON.startHour,
  END_HOUR: DEFAULT_CAPTAINCON.endHour,
  EVENTS: [],
  ALL_SESSIONS: [],
  SESSION_BY_ID: new Map(),

  // Filter / active selection state
  state: {
    day: 'Friday',
    search: '',
    focusedOnly: false,
    groupInterest: 'all',
    typeFilter: 'ALL',
    activeEventId: null,
    activeConflictSessionId: null
  }
};

export function getBadgeColorLabel(pill) {
  return BADGE_COLOR_OPTIONS.find(c => c.pill === pill)?.label || 'Custom';
}

export function pickUnusedMemberPill(excludeKey = null) {
  const used = new Set();
  Object.entries(USER_META).forEach(([k, m]) => {
    if (k === excludeKey) return;
    used.add(store.dynamicMembers?.[k]?.pill || m.pill);
  });
  Object.entries(store.dynamicMembers || {}).forEach(([k, m]) => {
    if (k !== excludeKey && m?.pill) used.add(m.pill);
  });
  const available = MEMBER_BADGE_PALETTE.find(p => !used.has(p));
  if (available) return available;
  const anyAvailable = BADGE_COLOR_OPTIONS.find(c => !used.has(c.pill));
  if (anyAvailable) return anyAvailable.pill;
  const count = Object.keys(store.dynamicMembers || {}).length;
  return MEMBER_BADGE_PALETTE[count % MEMBER_BADGE_PALETTE.length];
}

export function getEffectiveMemberPill(email, memberKey) {
  const emailLower = String(email || '').toLowerCase();
  return (
    (memberKey && store.dynamicMembers?.[memberKey]?.pill) ||
    (emailLower && store.allowedUserDocs?.[emailLower]?.badgePill) ||
    (memberKey && getMemberMeta(memberKey).pill) ||
    BADGE_COLOR_OPTIONS[0].pill
  );
}

export function getCurrentTheme() {
  return document.documentElement.classList.contains('light') ? 'light' : 'dark';
}

export function updateThemeToggleButtons() {
  const isLight = getCurrentTheme() === 'light';
  const fullBtn = document.getElementById('themeToggleBtn');
  if (fullBtn) {
    fullBtn.innerHTML = isLight ? '&#9790; Dark' : '&#9728; Light';
    fullBtn.title = isLight ? 'Switch to Dark mode' : 'Switch to Light mode';
  }
  const compactBtn = document.getElementById('themeToggleCompactBtn');
  if (compactBtn) {
    compactBtn.innerHTML = isLight ? '&#9790;' : '&#9728;';
    compactBtn.title = isLight ? 'Switch to Dark mode' : 'Switch to Light mode';
  }
}

export function isCompactViewport() {
  return window.innerWidth < 1024 || window.innerHeight < 520;
}

export function canUseMouseHover() {
  return window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export function updateTimelineHeaderOffset() {
  const header = document.getElementById('appHeader');
  const stickyHeader = document.getElementById('timelineHeaderSticky');
  if (!header || !stickyHeader) return;
  const hidden = header.classList.contains('-translate-y-full');
  const offset = hidden ? 0 : Math.ceil(header.getBoundingClientRect().height);
  stickyHeader.style.top = `${offset}px`;
}

export function showHeaderBar() {
  const header = document.getElementById('appHeader');
  if (header) header.classList.remove('-translate-y-full');
  updateTimelineHeaderOffset();
}

export function applyHeaderState() {
  const slimBar = document.getElementById('headerSlimBar');
  const fullPanel = document.getElementById('headerFullPanel');
  if (!slimBar || !fullPanel) return;
  slimBar.classList.toggle('hidden', store.headerExpanded);
  fullPanel.classList.toggle('hidden', !store.headerExpanded);
  showHeaderBar();
  updateActiveFilterBadge();
  requestAnimationFrame(updateTimelineHeaderOffset);
}

export function updateActiveFilterBadge() {
  const badge = document.getElementById('activeFilterBadge');
  if (!badge) return;
  let count = 0;
  if (store.state.search) count++;
  if (store.state.focusedOnly) count++;
  if (store.state.groupInterest && store.state.groupInterest !== 'all') count++;
  if (store.state.typeFilter && store.state.typeFilter !== 'ALL') count++;
  badge.textContent = String(count);
  badge.classList.toggle('hidden', count === 0);
}

export function updateFocusedOnlyButton() {
  const btn = document.getElementById('focusedOnlyToggleBtn');
  if (!btn) return;
  const active = Boolean(store.state.focusedOnly);
  btn.setAttribute('aria-pressed', String(active));
  btn.className = `px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition whitespace-nowrap flex items-center gap-1 ${
    active
      ? 'bg-teal-600 border-teal-400 text-white shadow'
      : 'bg-obsidian-900 border-slate-700 text-slate-300 hover:text-white'
  }`;
}

export function escapeHTML(str) {
  return String(str ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

export function parseCostNumber(cost) {
  const n = parseFloat(String(cost || '0').replace(/[^0-9.]/g, ''));
  return Number.isNaN(n) ? 0 : n;
}

export function parseTimeToMinutes(timeStr) {
  const m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return 720;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ampm = (m[3] || '').toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return h * 60 + min;
}

export function formatTime24To12(t24) {
  const [hStr, mStr] = String(t24 || '12:00').split(':');
  let h = parseInt(hStr, 10);
  const m = parseInt(mStr || '0', 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${h}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function formatHourLabel(hour) {
  const h = hour % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h > 12 ? `${h - 12} PM` : `${h} AM`;
}

export function formatDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

export function getOverlapMinutes(a, b) {
  return Math.max(0, Math.min(a.endMin, b.endMin) - Math.max(a.startMin, b.startMin));
}

export function isFlexibleDemoOverlap(a, b) {
  return a.eventType === 'Demo' || b.eventType === 'Demo';
}

export function getActiveConvention() {
  return store.conventions.find(c => c.id === store.activeConventionId) || store.conventions[0] || EMPTY_FALLBACK_CON;
}

export function isAdmin() {
  if (!store.currentAuthUser) return false;
  return store.currentUserRole === 'admin' || store.loggedInUserKey === 'scott';
}

export function isUserAdminDoc(email, memberKey = '') {
  const emailLower = String(email || '').toLowerCase();
  const docData = store.allowedUserDocs?.[emailLower] || {};
  if (docData.role === 'admin') return true;
  if (memberKey === 'scott') return true;
  return false;
}

export function isMemberAdmin(memberKey) {
  if (memberKey === 'scott') return true;
  return Object.values(store.allowedUserDocs || {}).some(d => d && d.memberKey === memberKey && d.role === 'admin');
}

export function showToast(message, tone = 'info') {
  const toast = document.getElementById('appToast');
  if (!toast) return;
  const styles = {
    info: 'border-indigo-500/50 text-indigo-200',
    success: 'border-emerald-500/50 text-emerald-200',
    warn: 'border-amber-500/50 text-amber-200'
  };
  toast.className = `fixed bottom-4 right-4 z-[70] max-w-sm px-3.5 py-2.5 rounded-xl bg-obsidian-950/95 border shadow-2xl text-xs font-semibold backdrop-blur-md ${styles[tone] || styles.info}`;
  toast.textContent = message;
  if (store.toastTimer) clearTimeout(store.toastTimer);
  store.toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
    store.toastTimer = null;
  }, 3600);
}

export function getLocalDefaultConKey() {
  return store.currentAuthUser?.uid ? `convPlanner_defaultCon_${store.currentAuthUser.uid}` : null;
}

export function readLocalDefaultCon() {
  const key = getLocalDefaultConKey();
  if (!key) return null;
  try { return localStorage.getItem(key) || null; } catch (e) { return null; }
}

export function writeLocalDefaultCon(conId) {
  const key = getLocalDefaultConKey();
  if (!key) return;
  try {
    if (conId) localStorage.setItem(key, conId);
    else localStorage.removeItem(key);
  } catch (e) {}
}

export function saveSessionConvention(conId, day = null) {
  try {
    if (conId) sessionStorage.setItem(SESSION_CON_STORAGE_KEY, conId);
    else sessionStorage.removeItem(SESSION_CON_STORAGE_KEY);
    if (day) sessionStorage.setItem(SESSION_DAY_STORAGE_KEY, day);
    else if (day === '') sessionStorage.removeItem(SESSION_DAY_STORAGE_KEY);
  } catch (e) {}
}

export function readSessionConvention() {
  try {
    return {
      conId: sessionStorage.getItem(SESSION_CON_STORAGE_KEY) || null,
      day: sessionStorage.getItem(SESSION_DAY_STORAGE_KEY) || null
    };
  } catch (e) {
    return { conId: null, day: null };
  }
}

export function canEditProfile(targetUser) {
  if (!store.currentAuthUser) return false;
  return isAdmin() || targetUser === store.loggedInUserKey;
}

export function isAttendingConvention(memberKey) {
  return !!(store.dynamicMembers && Object.prototype.hasOwnProperty.call(store.dynamicMembers, memberKey));
}

export function canEditItinerary(targetUser) {
  if (!store.currentAuthUser || !targetUser) return false;
  if (!isAttendingConvention(targetUser)) return false;
  return isAdmin() || targetUser === store.loggedInUserKey;
}

export function getEventDeleteBlocker(event) {
  const reasons = [];
  if (!event) return { blocked: true, reasons: ['Event not found'] };
  if (event.ticketStatus === 'Registered') {
    reasons.push('ticket status is Registered');
  }
  const hasInterest = Object.keys(event).some(
    k => !NON_MEMBER_EVENT_FIELDS.has(k) && INTEREST_LEVEL_ORDER.includes(event[k])
  );
  if (hasInterest) {
    reasons.push('one or more users marked interest');
  }
  const sessionIds = new Set((event.sessions || []).map(s => s.id));
  const hasPin = Object.values(store.groupPins || {}).some(
    list => Array.isArray(list) && list.some(sid => sessionIds.has(sid))
  );
  if (hasPin) {
    reasons.push('one or more users pinned this event');
  }
  return { blocked: reasons.length > 0, reasons };
}

export function canDeleteEvent(event) {
  if (!store.currentAuthUser) return false;
  if (isAdmin()) return true;
  return !getEventDeleteBlocker(event).blocked;
}

export function canDeleteConvention(con) {
  if (!store.currentAuthUser || !con || store.conventions.length <= 1) return false;
  if (isAdmin()) return true;
  const emailLower = (store.currentAuthUser.email || '').toLowerCase();
  return Boolean(
    (con.createdBy && con.createdBy === store.currentAuthUser.uid) ||
    (con.createdByEmail && con.createdByEmail.toLowerCase() === emailLower) ||
    (con.createdByKey && con.createdByKey === store.loggedInUserKey)
  );
}

export function getActiveConImpactCounts() {
  let interestedEvents = 0;
  store.customEvents.forEach(ev => {
    const hasInterest = Object.keys(ev || {}).some(
      k => !NON_MEMBER_EVENT_FIELDS.has(k) && INTEREST_LEVEL_ORDER.includes(ev[k])
    );
    if (hasInterest) interestedEvents++;
  });
  let pinnedSessions = 0;
  Object.values(store.groupPins || {}).forEach(list => {
    if (Array.isArray(list)) pinnedSessions += list.length;
  });
  return { interestedEvents, pinnedSessions };
}

export function getMemberConImpactCounts(memberKey) {
  if (!memberKey) return { interestedEvents: 0, pinnedSessions: 0 };
  let interestedEvents = 0;
  store.customEvents.forEach(ev => {
    if (INTEREST_LEVEL_ORDER.includes(ev?.[memberKey])) interestedEvents++;
  });
  const pinnedSessions = Array.isArray(store.groupPins?.[memberKey]) ? store.groupPins[memberKey].length : 0;
  return { interestedEvents, pinnedSessions };
}

export function getMemberKeys() {
  const keys = Object.keys(store.dynamicMembers || {});
  if (keys.length) return keys.sort();
  return [];
}

export function getMemberMeta(key) {
  if (USER_META[key]) return {
    ...USER_META[key],
    label: store.dynamicMembers[key]?.displayName || USER_META[key].label,
    short: store.dynamicMembers[key]?.shortCode || USER_META[key].short,
    pill: store.dynamicMembers[key]?.pill || USER_META[key].pill
  };
  const m = store.dynamicMembers[key];
  let pill = m?.pill;
  if (!pill) {
    const dynamicKeys = Object.keys(store.dynamicMembers || {}).filter(k => !USER_META[k]).sort();
    const idx = Math.max(0, dynamicKeys.indexOf(key));
    pill = MEMBER_BADGE_PALETTE[idx % MEMBER_BADGE_PALETTE.length];
  }
  return {
    label: m?.displayName || key,
    short: m?.shortCode || String(key).slice(0, 2),
    pill
  };
}

export function getTypeStyle(type) {
  if (TYPE_STYLES[type]) return TYPE_STYLES[type];
  const hash = [...String(type)].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return CUSTOM_PALETTE[hash % CUSTOM_PALETTE.length];
}

export function getInterestBadgeHTML(personShort, level, colorClass) {
  if (!level) return '';
  const shortLevel = level === 'Medium' ? 'Med' : level;
  return `<span class="px-1.5 py-0.2 rounded-full text-[9px] font-bold border ${colorClass}">${escapeHTML(personShort)}:${escapeHTML(shortLevel)}</span>`;
}

export function getDaysFromDates(startStr, endStr) {
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const start = new Date(`${startStr}T12:00:00`);
  const end = new Date(`${endStr}T12:00:00`);
  if (isNaN(start) || isNaN(end) || end < start) return ['Friday', 'Saturday', 'Sunday'];
  const out = [];
  const cur = new Date(start);
  let guard = 0;
  while (cur <= end && guard < 14) {
    out.push(names[cur.getDay()]);
    cur.setDate(cur.getDate() + 1);
    guard++;
  }
  return out.length ? out : ['Friday', 'Saturday', 'Sunday'];
}

export function getPinnedUsersForSession(sessionId) {
  return getMemberKeys().filter(u => (store.groupPins[u] || []).includes(sessionId));
}

export function getMyPinnedSessions() {
  const ids = new Set(store.groupPins[store.activeUser] || []);
  return store.ALL_SESSIONS.filter(s => ids.has(s.id)).sort((a, b) => store.DAYS.indexOf(a.day) - store.DAYS.indexOf(b.day) || a.startMin - b.startMin);
}

export function eventHasAnyInterestOrPin(event) {
  if (!event) return false;
  const hasInterest = Object.keys(event).some(
    k => !NON_MEMBER_EVENT_FIELDS.has(k) && INTEREST_LEVEL_ORDER.includes(event[k])
  );
  if (hasInterest) return true;
  return (event.sessions || []).some(s => getPinnedUsersForSession(s.id).length > 0);
}

export function getUserInterestedEvents(memberKey, levelFilter = 'ALL') {
  const out = store.EVENTS.filter(ev => {
    const lvl = ev[memberKey] || '';
    if (!INTEREST_LEVEL_ORDER.includes(lvl)) return false;
    if (levelFilter !== 'ALL' && lvl !== levelFilter) return false;
    return true;
  });
  out.sort((a, b) => {
    const rankDiff = INTEREST_LEVEL_ORDER.indexOf(a[memberKey]) - INTEREST_LEVEL_ORDER.indexOf(b[memberKey]);
    return rankDiff !== 0 ? rankDiff : a.name.localeCompare(b.name);
  });
  return out;
}

export function getCombinedInterestedEvents(levelFilter = 'ALL') {
  const memberKeys = getMemberKeys();
  const rows = [];
  store.EVENTS.forEach(ev => {
    const entries = memberKeys
      .map(k => ({ key: k, level: ev[k] || '' }))
      .filter(item => INTEREST_LEVEL_ORDER.includes(item.level));
    if (!entries.length) return;
    if (levelFilter !== 'ALL' && !entries.some(item => item.level === levelFilter)) return;
    entries.sort((a, b) => {
      const rankDiff = INTEREST_LEVEL_ORDER.indexOf(a.level) - INTEREST_LEVEL_ORDER.indexOf(b.level);
      if (rankDiff !== 0) return rankDiff;
      return getMemberMeta(a.key).label.localeCompare(getMemberMeta(b.key).label);
    });
    const score = entries.reduce((sum, item) => sum + (INTEREST_LEVEL_SCORE[item.level] || 0), 0);
    rows.push({ event: ev, entries, count: entries.length, score });
  });
  rows.sort((a, b) => b.count - a.count || b.score - a.score || a.event.name.localeCompare(b.event.name));
  return rows;
}

export function openNativePicker(input) {
  if (!input) return;
  if (typeof input.showPicker === 'function') {
    try {
      input.showPicker();
      return;
    } catch (e) {}
  }
  input.focus();
}

export function rebuildScheduleData() {
  const con = getActiveConvention();
  store.DAYS = Array.isArray(con.days) && con.days.length ? [...con.days] : ['Friday', 'Saturday', 'Sunday'];
  store.START_HOUR = typeof con.startHour === 'number' ? con.startHour : 9;
  store.END_HOUR = typeof con.endHour === 'number' ? con.endHour : 24;
  const switchedCon = store.lastBuiltConventionId !== store.activeConventionId;
  store.lastBuiltConventionId = store.activeConventionId;
  if (switchedCon || !store.DAYS.includes(store.state.day)) store.state.day = store.DAYS[0];

  const map = new Map();
  store.customEvents.forEach(ev => map.set(String(ev.id), ev));
  const merged = [...map.values()];

  store.EVENTS = [];
  store.ALL_SESSIONS = [];
  store.SESSION_BY_ID = new Map();

  merged.forEach(raw => {
    const sessions = [];
    const hasSlotDetails = Array.isArray(raw.slotDetails) && raw.slotDetails.length > 0;
    if (hasSlotDetails) {
      raw.slotDetails.forEach((sd, idx) => {
        if (!sd || !sd.day || !sd.rangeStr) return;
        const parts = String(sd.rangeStr).split(' - ');
        const startMin = Number.isFinite(Number(sd.startMin))
          ? Number(sd.startMin)
          : (parts.length === 2 ? parseTimeToMinutes(parts[0]) : 540);
        const durNum = Number(sd.durationMinutes);
        let endMin = Number.isFinite(Number(sd.endMin))
          ? Number(sd.endMin)
          : (Number.isFinite(durNum) && durNum > 0
            ? startMin + durNum
            : (parts.length === 2 ? parseTimeToMinutes(parts[1]) : startMin + 60));
        if (endMin <= startMin) endMin += 24 * 60;
        const sessionId = sd.sessionId || (sd.eventNumber ? `tte-${sd.eventNumber}__s0` : `${raw.id}__s${idx}`);
        const sess = {
          id: sessionId,
          eventId: raw.id,
          eventName: raw.name,
          eventType: raw.type || 'Game',
          day: sd.day,
          rangeStr: sd.rangeStr,
          startMin,
          endMin,
          duration: endMin - startMin,
          cost: sd.cost || raw.cost || '$0',
          supplies: sd.supplies || raw.supplies || 'NA',
          sean: raw.sean || '',
          laura: raw.laura || '',
          dave: raw.dave || '',
          scott: raw.scott || '',
          location: sd.location || raw.location || '',
          room: sd.room || '',
          space: sd.space || '',
          ticketStatus: raw.ticketStatus || 'Not Purchased',
          notes: raw.notes || '',
          hostNames: sd.hostNames || raw.hostNames || '',
          description: sd.description || raw.description || '',
          system: sd.system || raw.system || '',
          experience: sd.experience || raw.experience || '',
          ageRange: sd.ageRange || raw.ageRange || '',
          eventNumber: sd.eventNumber || '',
          maxTickets: sd.maxTickets,
          soldCount: sd.soldCount,
          waitCount: sd.waitCount,
          moreInfoUrl: sd.moreInfoUrl || '',
          isManual: Boolean(sd.isManual),
          canceledInImport: Boolean(sd.canceledInImport || raw.canceledInImport),
          link: sd.listingUrl || (raw.links && raw.links[idx]) || ''
        };
        sessions.push(sess);
        store.ALL_SESSIONS.push(sess);
        store.SESSION_BY_ID.set(sess.id, sess);
      });
    } else {
      let linkIdx = 0;
      const slotsObj = raw.slots || {};
      const isTteImported = Boolean(raw.eventNumber !== undefined && raw.eventNumber !== null && String(raw.eventNumber).trim() !== '');
      Object.keys(slotsObj).forEach(day => {
        (slotsObj[day] || []).forEach(rangeStr => {
          const parts = String(rangeStr).split(' - ');
          if (parts.length !== 2) return;
          const startMin = parseTimeToMinutes(parts[0]);
          let endMin = parseTimeToMinutes(parts[1]);
          const rawDur = Number(raw.durationMinutes);
          if (isTteImported && Number.isFinite(rawDur) && rawDur > 0 && Object.keys(slotsObj).length === 1 && (slotsObj[day] || []).length === 1) {
            endMin = startMin + rawDur;
          } else if (endMin <= startMin) {
            endMin += 24 * 60;
          }
          const link = (raw.links && (raw.links[linkIdx] || raw.links[0])) || '';
          const sessionId = isTteImported ? `${raw.id}__s${linkIdx}` : `${raw.id}__${day}__${linkIdx}`;
          const sess = {
            id: sessionId,
            eventId: raw.id,
            eventName: raw.name,
            eventType: raw.type || 'Game',
            day,
            rangeStr,
            startMin,
            endMin,
            duration: endMin - startMin,
            cost: raw.cost || '$0',
            supplies: raw.supplies || 'NA',
            sean: raw.sean || '',
            laura: raw.laura || '',
            dave: raw.dave || '',
            scott: raw.scott || '',
            location: raw.location || '',
            room: raw.room || '',
            space: raw.space || '',
            ticketStatus: raw.ticketStatus || 'Not Purchased',
            notes: raw.notes || '',
            hostNames: raw.hostNames || '',
            description: raw.description || '',
            system: raw.system || '',
            experience: raw.experience || '',
            ageRange: raw.ageRange || '',
            eventNumber: raw.eventNumber || '',
            maxTickets: raw.maxTickets,
            soldCount: raw.soldCount,
            waitCount: raw.waitCount,
            moreInfoUrl: raw.moreInfoUrl || '',
            canceledInImport: Boolean(raw.canceledInImport),
            link
          };
          sessions.push(sess);
          store.ALL_SESSIONS.push(sess);
          store.SESSION_BY_ID.set(sess.id, sess);
          linkIdx++;
        });
      });
    }

    const dayOrder = (d) => {
      const idx = store.DAYS.indexOf(d);
      return idx >= 0 ? idx : store.DAYS.length;
    };
    sessions.sort((a, b) => dayOrder(a.day) - dayOrder(b.day) || a.startMin - b.startMin);

    store.EVENTS.push({
      ...raw,
      sessions,
      totalSlots: sessions.length
    });
  });
}
