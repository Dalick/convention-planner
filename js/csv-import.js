import {
  USERS,
  CORE_EVENT_TYPES,
  NON_MEMBER_EVENT_FIELDS,
  INTEREST_LEVEL_SCORE,
  TTE_STANDARD_HEADERS,
  TTE_REQUIRED_HEADERS,
  WEEKDAY_NAMES
} from './config.js';
import {
  store,
  escapeHTML,
  parseCostNumber,
  formatHourLabel,
  getDaysFromDates,
  getActiveConvention,
  isAdmin,
  getTypeStyle,
  getPinnedUsersForSession,
  eventHasAnyInterestOrPin,
  showToast,
  saveSessionConvention,
  updateFocusedOnlyButton,
  rebuildScheduleData
} from './state.js';
import {
  doc,
  setDoc,
  commitFirestoreBatches,
  subscribeActiveConvention
} from './firebase.js';
import { renderConventionSelect } from './admin.js';
import { renderDayTabs, renderTypeControls, renderTimeline } from './timeline.js';

export function parseRFC4180CSV(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = clean.length;

  while (i < n) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < n && clean[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i++;
        }
      } else {
        field += ch;
        i++;
      }
    } else {
      if (ch === '"' && field.length === 0) {
        inQuotes = true;
        i++;
      } else if (ch === ',') {
        row.push(field);
        field = '';
        i++;
      } else if (ch === '\r' || ch === '\n') {
        row.push(field);
        field = '';
        if (row.some(c => c !== '')) rows.push(row);
        row = [];
        if (ch === '\r' && i + 1 < n && clean[i + 1] === '\n') i += 2;
        else i++;
      } else {
        field += ch;
        i++;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some(c => c !== '')) rows.push(row);
  }
  return rows;
}

export function formatMinutesTo12(totalMins) {
  const mod = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  let h = Math.floor(mod / 60);
  const m = mod % 60;
  const ampm = h >= 12 ? 'PM' : 'AM';
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${h}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function parseTteDateTime(startsRaw, startDateUtc, durationRaw) {
  const durNum = parseInt(String(durationRaw || '').trim(), 10);
  const durationMinutes = Number.isFinite(durNum) && durNum > 0 ? durNum : 60;
  const startsStr = String(startsRaw || '').trim();
  const atMatch = startsStr.match(/^(.*?)\s+at\s+(.+)$/i);
  let startMin = null;
  if (atMatch) {
    const timePart = atMatch[2].trim();
    const tm = timePart.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (tm) {
      let h = parseInt(tm[1], 10);
      const m = parseInt(tm[2], 10);
      const ap = (tm[3] || '').toUpperCase();
      if (ap === 'PM' && h < 12) h += 12;
      if (ap === 'AM' && h === 12) h = 0;
      startMin = h * 60 + m;
    }
  }

  let localDateStr = '';
  let day = '';
  const utcStr = String(startDateUtc || '').trim();
  const utcIso = utcStr ? (/[zZ]|[+-]\d{2}:?\d{2}$/.test(utcStr) ? utcStr : `${utcStr}Z`) : '';
  const utcDate = utcIso ? new Date(utcIso) : null;

  if (utcDate && !isNaN(utcDate.getTime())) {
    const utcMin = utcDate.getUTCHours() * 60 + utcDate.getUTCMinutes();
    if (startMin === null) startMin = utcMin;
    let offsetMin = utcMin - startMin;
    if (offsetMin < -720) offsetMin += 1440;
    if (offsetMin > 720) offsetMin -= 1440;
    const localDate = new Date(utcDate.getTime() - offsetMin * 60000);
    const yyyy = localDate.getUTCFullYear();
    const mm = String(localDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(localDate.getUTCDate()).padStart(2, '0');
    localDateStr = `${yyyy}-${mm}-${dd}`;
    day = WEEKDAY_NAMES[localDate.getUTCDay()];
  } else {
    if (startMin === null) startMin = 9 * 60;
    const foundDay = WEEKDAY_NAMES.find(w => startsStr.toLowerCase().includes(w.toLowerCase()));
    day = foundDay || store.DAYS[0] || 'Friday';
  }

  const endMin = startMin + durationMinutes;
  const rangeStr = `${formatMinutesTo12(startMin)} - ${formatMinutesTo12(endMin)}`;
  return {
    localDateStr,
    day,
    startMin,
    endMin,
    durationMinutes,
    rangeStr,
    overnight: endMin > 24 * 60
  };
}

export function sanitizeMoreInfoUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\/$/i.test(s)) return '';
  s = s.replace(/^https?:\/\/(https?:\/\/)/i, '$1');
  s = s.replace(/^https?:\/\/http\/\//i, 'http://');
  s = s.replace(/^https?:\/\/https\/\//i, 'https://');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if ((u.protocol === 'http:' || u.protocol === 'https:') && u.hostname && u.hostname.includes('.')) {
      return u.href;
    }
  } catch (e) {}
  return '';
}

export function buildTteListingUrl(viewUri) {
  const s = String(viewUri || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('/')) return `https://tabletop.events${s}`;
  return '';
}

export function extractTteSlug(viewUri) {
  const m = String(viewUri || '').trim().match(/\/conventions\/([^/]+)/i);
  return m ? m[1].toLowerCase() : '';
}

export function prettyNameFromSlug(slug) {
  if (!slug) return 'Imported Convention';
  return slug
    .split('-')
    .filter(Boolean)
    .map(part => {
      if (/^\d+$/.test(part)) return part;
      if (/con$/i.test(part) && part.length > 3) {
        const stem = part.slice(0, -3);
        return stem.charAt(0).toUpperCase() + stem.slice(1) + 'Con';
      }
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
}

export function normalizeTtePrice(raw) {
  const n = parseFloat(String(raw || '0').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return '$0';
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

export function combineRoomAndSpace(room, space) {
  const r = String(room || '').trim();
  const s = String(space || '').trim();
  if (r && s) return `${r} — ${s}`;
  return r || s || '';
}

export function suggestAppEventType(rawType) {
  const t = String(rawType || '').toLowerCase();
  if (/\btournament\w*\b/.test(t)) return 'Event';
  if (/\bdemo\b|learn\s*(and|&)\s*play/.test(t)) return 'Demo';
  if (/\b(class|classes|seminar|seminars|workshop|workshops|paint|hobby|clinic)\b/.test(t)) return 'Class';
  if (/\b(rpg|role[\s-]*playing|larp|d&d|pathfinder|ttrpg)\b/.test(t)) return 'RPG';
  if (/\b(panel|panels|show|shows|podcast|podcasts|ceremon\w*|performances?|special\s*events?|activity|activities|flea\s*market|auctions?|contests?|karaoke|trivia|social|mixer|party|concerts?|charity|swap)\b/.test(t)) return 'Event';
  return 'Game';
}

export function parseTabletopEventsCsv(rawText, fileName = '') {
  const matrix = parseRFC4180CSV(rawText);
  if (matrix.length < 2) {
    return { error: 'CSV file must contain a header row and at least one event row.' };
  }
  const header = matrix[0].map(h => String(h || '').trim());
  // Match standard columns by FIRST occurrence so duplicate custom headers (e.g. second "Event Type") never overwrite standard cols
  const stdIdx = {};
  header.forEach((h, idx) => {
    const lower = h.toLowerCase();
    TTE_STANDARD_HEADERS.forEach(stdName => {
      if (lower === stdName.toLowerCase() && stdIdx[stdName] === undefined) {
        stdIdx[stdName] = idx;
      }
    });
  });

  const missingReq = TTE_REQUIRED_HEADERS.filter(h => stdIdx[h] === undefined);
  if (missingReq.length) {
    return {
      error: `This does not look like a Tabletop Events schedule CSV. Missing required column(s): ${missingReq.join(', ')}.`
    };
  }

  const stdIndexSet = new Set(Object.values(stdIdx));
  let systemIdx = -1;
  let experienceIdx = -1;
  let playerNeedsIdx = -1;
  let ignoredCustomCols = 0;

  header.forEach((h, idx) => {
    if (stdIndexSet.has(idx)) return;
    const lower = h.toLowerCase();
    if (systemIdx === -1 && (lower === 'game system' || lower === 'game system/rules' || lower === 'system' || lower === 'rule system' || lower === 'rules system')) {
      systemIdx = idx;
    } else if (experienceIdx === -1 && (lower === 'player experience' || lower === 'experience' || lower === 'experience level')) {
      experienceIdx = idx;
    } else if (playerNeedsIdx === -1 && (lower === 'player needs' || lower === 'supplies')) {
      playerNeedsIdx = idx;
    } else if (h) {
      ignoredCustomCols++;
    }
  });

  const getCell = (row, idx) => (idx !== undefined && idx >= 0 && idx < row.length) ? String(row[idx] || '').trim() : '';
  const getInt = (row, idx) => {
    const n = parseInt(getCell(row, idx), 10);
    return Number.isFinite(n) ? n : 0;
  };

  const rows = [];
  let skipped = 0;
  const slugCounts = {};
  const dateSet = new Set();
  const rawTypeCounts = {};
  let minStartMin = 24 * 60;
  let maxEndMin = 0;

  for (let r = 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    const name = getCell(rawRow, stdIdx['Event Name']);
    const eventNumber = getCell(rawRow, stdIdx['Event Number']);
    if (!name || !eventNumber) {
      skipped++;
      continue;
    }
    const rawType = getCell(rawRow, stdIdx['Event Type']) || 'Game';
    const hostNames = getCell(rawRow, stdIdx['Host Names']);
    const description = getCell(rawRow, stdIdx['Description']);
    const priceRaw = getCell(rawRow, stdIdx['Price']);
    const cost = normalizeTtePrice(priceRaw);
    const ageRange = getCell(rawRow, stdIdx['Age Range']);
    const maxTickets = getInt(rawRow, stdIdx['Max Tickets']);
    const soldCount = getInt(rawRow, stdIdx['Sold Count']);
    const waitCount = getInt(rawRow, stdIdx['Wait Count']);
    const startsRaw = getCell(rawRow, stdIdx['Starts']);
    const startDateUtc = getCell(rawRow, stdIdx['Start Date (UTC)']);
    const durationRaw = getCell(rawRow, stdIdx['Duration (minutes)']);
    const moreInfoUrl = sanitizeMoreInfoUrl(getCell(rawRow, stdIdx['More Info']));
    const room = getCell(rawRow, stdIdx['Room']);
    const space = getCell(rawRow, stdIdx['Space']);
    const location = combineRoomAndSpace(room, space);
    const dateCreated = getCell(rawRow, stdIdx['Date Created']);
    const dateUpdated = getCell(rawRow, stdIdx['Date Updated']);
    const viewUri = getCell(rawRow, stdIdx['View URI']);
    const listingUrl = buildTteListingUrl(viewUri);
    const tteSlug = extractTteSlug(viewUri);
    if (tteSlug) slugCounts[tteSlug] = (slugCounts[tteSlug] || 0) + 1;

    const system = getCell(rawRow, systemIdx);
    const experience = getCell(rawRow, experienceIdx);
    const supplies = getCell(rawRow, playerNeedsIdx) || 'NA';

    const dt = parseTteDateTime(startsRaw, startDateUtc, durationRaw);
    if (dt.localDateStr) dateSet.add(dt.localDateStr);
    if (dt.startMin < minStartMin) minStartMin = dt.startMin;
    const cappedEnd = Math.min(24 * 60, dt.endMin);
    if (cappedEnd > maxEndMin) maxEndMin = cappedEnd;

    rawTypeCounts[rawType] = (rawTypeCounts[rawType] || 0) + 1;

    rows.push({
      id: `tte-${eventNumber}`,
      eventNumber,
      tteSlug,
      name,
      rawType,
      hostNames,
      description,
      cost,
      supplies,
      ageRange,
      maxTickets,
      soldCount,
      waitCount,
      startsRaw,
      startDateUtc,
      durationMinutes: dt.durationMinutes,
      localDateStr: dt.localDateStr,
      day: dt.day,
      startMin: dt.startMin,
      endMin: dt.endMin,
      rangeStr: dt.rangeStr,
      overnight: dt.overnight,
      moreInfoUrl,
      room,
      space,
      location,
      dateCreated,
      dateUpdated,
      viewUri,
      listingUrl,
      system,
      experience
    });
  }

  if (!rows.length) {
    return { error: 'No valid Tabletop Events rows were found in the CSV.' };
  }

  const primarySlug = Object.entries(slugCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  const sortedDates = [...dateSet].sort();
  const startDate = sortedDates[0] || '';
  const endDate = sortedDates[sortedDates.length - 1] || '';
  const days = (startDate && endDate)
    ? getDaysFromDates(startDate, endDate)
    : [...new Set(rows.map(r => r.day))];
  const detectedStartHour = Math.max(0, Math.min(23, Math.floor(minStartMin / 60)));
  const detectedEndHour = Math.max(detectedStartHour + 1, Math.min(24, Math.ceil(maxEndMin / 60)));

  const detectedCustomCols = [];
  if (systemIdx >= 0) detectedCustomCols.push(`System (${header[systemIdx]})`);
  if (experienceIdx >= 0) detectedCustomCols.push(`Experience (${header[experienceIdx]})`);
  if (playerNeedsIdx >= 0) detectedCustomCols.push(`Supplies (${header[playerNeedsIdx]})`);

  return {
    fileName,
    rows,
    skipped,
    primarySlug,
    suggestedConName: prettyNameFromSlug(primarySlug || fileName.replace(/-schedule\.csv$/i, '').replace(/\.csv$/i, '')),
    startDate,
    endDate,
    days,
    detectedStartHour,
    detectedEndHour,
    rawTypeCounts,
    detectedCustomCols,
    ignoredCustomCols
  };
}

export const csvWizard = {
  parsed: null,
  destMode: 'active', // 'active' | 'new'
  groupByName: true,
  typeMap: {},
  filterMappedTypes: new Set(CORE_EVENT_TYPES),
  filterRawTypes: new Set(),
  filterDays: new Set(),
  search: '',
  selectedIds: new Set(),
  showAllRows: false,
  isImporting: false
};

export function hashTteGroupKey(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function getEventNumbersFromDoc(ev) {
  if (!ev) return [];
  if (Array.isArray(ev.slotDetails) && ev.slotDetails.length) {
    return ev.slotDetails
      .map(sd => (sd && sd.eventNumber !== undefined && sd.eventNumber !== null) ? String(sd.eventNumber).trim() : '')
      .filter(Boolean);
  }
  if (ev.eventNumber !== undefined && ev.eventNumber !== null && String(ev.eventNumber).trim() !== '') {
    return String(ev.eventNumber).split(',').map(s => s.trim()).filter(Boolean);
  }
  return [];
}

export function getCsvRowMappedType(row) {
  return csvWizard.typeMap[row.rawType] || suggestAppEventType(row.rawType);
}

export function getCsvRowGroupKey(row) {
  const mappedType = getCsvRowMappedType(row);
  if (!csvWizard.groupByName) return `single::${row.eventNumber}`;
  return `${row.name.trim().toLowerCase()}||${mappedType.toLowerCase()}`;
}

export function buildCsvEventGroups(rows) {
  const groupsMap = new Map();
  rows.forEach(row => {
    const key = getCsvRowGroupKey(row);
    if (!groupsMap.has(key)) {
      groupsMap.set(key, { groupKey: key, name: row.name, mappedType: getCsvRowMappedType(row), rows: [] });
    }
    groupsMap.get(key).rows.push(row);
  });
  const dayOrder = (d) => {
    const idx = (csvWizard.parsed?.days || store.DAYS).indexOf(d);
    return idx >= 0 ? idx : 99;
  };
  const groups = [...groupsMap.values()];
  groups.forEach(g => {
    g.rows.sort((a, b) =>
      String(a.localDateStr || '').localeCompare(String(b.localDateStr || '')) ||
      dayOrder(a.day) - dayOrder(b.day) ||
      a.startMin - b.startMin ||
      Number(a.eventNumber) - Number(b.eventNumber)
    );
  });
  return groups;
}

export function findExistingDocsForGroup(group, sourceEvents = store.customEvents) {
  if (csvWizard.destMode !== 'active') return [];
  const groupNums = new Set(group.rows.map(r => String(r.eventNumber)));
  const matches = [];
  sourceEvents.forEach(ev => {
    if (csvWizard.groupByName && ev.tteGroupKey && ev.tteGroupKey === group.groupKey) {
      matches.push(ev);
      return;
    }
    const evNums = getEventNumbersFromDoc(ev);
    if (evNums.some(n => groupNums.has(n))) {
      matches.push(ev);
    }
  });
  return matches;
}

export function buildSlotDetailFromCsvRow(row) {
  return {
    sessionId: `tte-${row.eventNumber}__s0`,
    eventNumber: String(row.eventNumber),
    day: row.day,
    rangeStr: row.rangeStr,
    startMin: row.startMin,
    endMin: row.endMin,
    durationMinutes: row.durationMinutes,
    startsRaw: row.startsRaw,
    startDateUtc: row.startDateUtc,
    cost: row.cost,
    supplies: row.supplies || 'NA',
    room: row.room,
    space: row.space,
    location: row.location,
    hostNames: row.hostNames,
    description: row.description,
    ageRange: row.ageRange,
    maxTickets: row.maxTickets,
    soldCount: row.soldCount,
    waitCount: row.waitCount,
    moreInfoUrl: row.moreInfoUrl,
    dateCreated: row.dateCreated,
    dateUpdated: row.dateUpdated,
    viewUri: row.viewUri,
    listingUrl: row.listingUrl,
    system: row.system,
    experience: row.experience,
    canceledInImport: false
  };
}

export function summarizeCostRange(costs) {
  const uniq = [...new Set(costs.filter(Boolean))];
  if (!uniq.length) return '$0';
  if (uniq.length === 1) return uniq[0];
  const nums = uniq.map(c => parseCostNumber(c)).sort((a, b) => a - b);
  const fmt = n => Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
  return nums[0] === nums[nums.length - 1] ? fmt(nums[0]) : `${fmt(nums[0])}–${fmt(nums[nums.length - 1])}`;
}

export function buildEventDocFromCsvGroup(group, matchedExistingDocs = [], csvAllEventNums = null) {
  const primaryExisting = matchedExistingDocs[0] || null;
  const rows = group.rows;
  const isSingle = rows.length === 1;
  const first = rows[0];
  const defaultId = isSingle
    ? `tte-${first.eventNumber}`
    : `tte-grp-${hashTteGroupKey(group.groupKey)}`;

  const slotDetails = rows.map(buildSlotDetailFromCsvRow);
  const presentNums = new Set(slotDetails.map(sd => sd.eventNumber));
  const presentManualSids = new Set();

  if (matchedExistingDocs.length) {
    matchedExistingDocs.forEach(ev => {
      const prevSlots = Array.isArray(ev.slotDetails) && ev.slotDetails.length
        ? ev.slotDetails
        : (ev.eventNumber ? [{
            sessionId: `tte-${ev.eventNumber}__s0`,
            eventNumber: String(ev.eventNumber),
            day: Object.keys(ev.slots || {})[0] || store.DAYS[0],
            rangeStr: (Object.values(ev.slots || {})[0] || [''])[0] || '',
            startMin: 540,
            endMin: 600,
            durationMinutes: ev.durationMinutes || 60,
            cost: ev.cost || '$0',
            supplies: ev.supplies || 'NA',
            location: ev.location || '',
            hostNames: ev.hostNames || '',
            description: ev.description || '',
            listingUrl: (ev.links && ev.links[0]) || ''
          }] : []);
      prevSlots.forEach(sd => {
        if (sd.isManual) {
          const msid = sd.sessionId || `manual-${sd.day}-${sd.rangeStr}`;
          if (!presentManualSids.has(msid)) {
            presentManualSids.add(msid);
            slotDetails.push({ ...sd, sessionId: msid, isManual: true, canceledInImport: false });
          }
          return;
        }
        if (!csvAllEventNums) return;
        const num = String(sd.eventNumber || '');
        if (!num || presentNums.has(num) || csvAllEventNums.has(num)) return;
        const sid = sd.sessionId || `tte-${num}__s0`;
        if (getPinnedUsersForSession(sid).length > 0) {
          presentNums.add(num);
          slotDetails.push({ ...sd, sessionId: sid, canceledInImport: true });
        }
      });
    });
  }

  const slotDayOrder = (d) => {
    const i = (csvWizard.parsed?.days || store.DAYS).indexOf(d);
    return i >= 0 ? i : 99;
  };
  slotDetails.sort((a, b) => slotDayOrder(a.day) - slotDayOrder(b.day) || (a.startMin || 0) - (b.startMin || 0));

  const slotsObj = {};
  const linksArr = [];
  slotDetails.forEach(sd => {
    if (!slotsObj[sd.day]) slotsObj[sd.day] = [];
    slotsObj[sd.day].push(sd.rangeStr);
    linksArr.push(sd.listingUrl || '');
  });

  const uniqNonEmpty = (arr) => [...new Set(arr.map(v => String(v || '').trim()).filter(Boolean))];
  const uniqLocations = uniqNonEmpty(slotDetails.map(s => s.location));
  const uniqRooms = uniqNonEmpty(slotDetails.map(s => s.room));
  const uniqSpaces = uniqNonEmpty(slotDetails.map(s => s.space));
  const uniqHosts = uniqNonEmpty(slotDetails.map(s => s.hostNames));
  const uniqSupplies = uniqNonEmpty(slotDetails.map(s => s.supplies).filter(v => v && v.toUpperCase() !== 'NA'));
  const uniqSystems = uniqNonEmpty(slotDetails.map(s => s.system));
  const uniqExperiences = uniqNonEmpty(slotDetails.map(s => s.experience));
  const uniqAges = uniqNonEmpty(slotDetails.map(s => s.ageRange));
  const uniqMoreInfo = uniqNonEmpty(slotDetails.map(s => s.moreInfoUrl));
  const firstDesc = slotDetails.map(s => String(s.description || '').trim()).find(Boolean) || '';

  const summaryLocation = uniqLocations.length <= 1
    ? (uniqLocations[0] || '')
    : (uniqRooms.length === 1 ? `${uniqRooms[0]} (multiple tables)` : `Multiple locations (${uniqRooms.slice(0, 2).join(', ')}${uniqRooms.length > 2 ? '…' : ''})`);
  const summaryHosts = uniqHosts.length <= 3
    ? uniqHosts.join(', ')
    : `${uniqHosts.slice(0, 3).join(', ')} +${uniqHosts.length - 3} more`;

  const ticketRank = { Registered: 3, Waitlisted: 2, 'Not Purchased': 1 };
  let bestTicketStatus = 'Not Purchased';
  matchedExistingDocs.forEach(ev => {
    const ts = ev.ticketStatus || 'Not Purchased';
    if ((ticketRank[ts] || 0) > (ticketRank[bestTicketStatus] || 0)) bestTicketStatus = ts;
  });
  const mergedNotes = uniqNonEmpty(matchedExistingDocs.map(ev => ev.notes)).join('\n');

  const activeSlots = slotDetails.filter(s => !s.canceledInImport);
  const csvActiveSlots = activeSlots.filter(s => !s.isManual);
  const totalMaxTickets = csvActiveSlots.reduce((sum, s) => sum + (Number(s.maxTickets) || 0), 0);
  const totalSoldCount = csvActiveSlots.reduce((sum, s) => sum + (Number(s.soldCount) || 0), 0);
  const totalWaitCount = csvActiveSlots.reduce((sum, s) => sum + (Number(s.waitCount) || 0), 0);
  const csvNumsOnly = slotDetails.filter(s => !s.isManual && s.eventNumber).map(s => s.eventNumber);

  const docData = {
    id: primaryExisting ? String(primaryExisting.id) : defaultId,
    name: group.name,
    type: group.mappedType,
    slots: slotsObj,
    slotDetails,
    tteGroupKey: csvWizard.groupByName ? group.groupKey : '',
    cost: summarizeCostRange(activeSlots.map(s => s.cost)),
    supplies: uniqSupplies.length ? uniqSupplies.join('; ') : 'NA',
    location: summaryLocation,
    ticketStatus: bestTicketStatus,
    notes: mergedNotes,
    links: linksArr.some(Boolean) ? linksArr : [],
    eventNumber: isSingle ? String(first.eventNumber) : csvNumsOnly.join(','),
    tteSlug: first.tteSlug || '',
    hostNames: summaryHosts,
    description: firstDesc,
    ageRange: uniqAges.join(' / '),
    maxTickets: totalMaxTickets,
    soldCount: totalSoldCount,
    waitCount: totalWaitCount,
    startsRaw: first.startsRaw,
    startDateUtc: first.startDateUtc,
    durationMinutes: first.durationMinutes,
    moreInfoUrl: uniqMoreInfo[0] || '',
    room: uniqRooms.length === 1 ? uniqRooms[0] : '',
    space: uniqSpaces.length === 1 ? uniqSpaces[0] : '',
    dateCreated: first.dateCreated,
    dateUpdated: activeSlots.map(s => s.dateUpdated).filter(Boolean).sort().slice(-1)[0] || first.dateUpdated,
    viewUri: first.viewUri,
    system: uniqSystems.join(' / '),
    experience: uniqExperiences.join(' / '),
    canceledInImport: false,
    importedAt: new Date().toISOString(),
    createdBy: primaryExisting?.createdBy || (store.currentAuthUser?.uid || ''),
    createdByEmail: primaryExisting?.createdByEmail || ((store.currentAuthUser?.email || '').toLowerCase()),
    createdByKey: primaryExisting?.createdByKey || store.loggedInUserKey
  };

  if (matchedExistingDocs.length) {
    matchedExistingDocs.forEach(ev => {
      Object.keys(ev).forEach(k => {
        if (NON_MEMBER_EVENT_FIELDS.has(k)) return;
        const nextVal = ev[k] || '';
        const curVal = docData[k] || '';
        if ((INTEREST_LEVEL_SCORE[nextVal] || 0) > (INTEREST_LEVEL_SCORE[curVal] || 0) || (!curVal && nextVal)) {
          docData[k] = nextVal;
        }
      });
    });
  } else {
    USERS.forEach(u => { docData[u] = ''; });
  }

  return docData;
}

export function isCsvGroupDifferentFromExisting(group, matchedExistingDocs, csvAllEventNums = null) {
  if (!matchedExistingDocs.length) return true;
  if (matchedExistingDocs.length > 1) return true;
  const existing = matchedExistingDocs[0];
  const candidate = buildEventDocFromCsvGroup(group, matchedExistingDocs, csvAllEventNums);
  const stripVolatile = (d) => ({
    name: String(d.name || ''),
    type: String(d.type || ''),
    tteGroupKey: String(d.tteGroupKey || ''),
    slots: d.slots || {},
    slotDetails: Array.isArray(d.slotDetails) ? d.slotDetails : null,
    cost: String(d.cost || '$0'),
    supplies: String(d.supplies || 'NA'),
    location: String(d.location || ''),
    hostNames: String(d.hostNames || ''),
    description: String(d.description || ''),
    ageRange: String(d.ageRange || ''),
    maxTickets: Number(d.maxTickets || 0),
    soldCount: Number(d.soldCount || 0),
    waitCount: Number(d.waitCount || 0),
    moreInfoUrl: String(d.moreInfoUrl || ''),
    system: String(d.system || ''),
    experience: String(d.experience || ''),
    canceledInImport: Boolean(d.canceledInImport)
  });
  return JSON.stringify(stripVolatile(existing)) !== JSON.stringify(stripVolatile(candidate));
}

export function getCsvRowStatus(row, groupStatusMap = null) {
  if (csvWizard.destMode !== 'active') return 'new';
  if (groupStatusMap) {
    const gk = getCsvRowGroupKey(row);
    if (groupStatusMap.has(gk)) return groupStatusMap.get(gk);
  }
  const singleGroup = { groupKey: getCsvRowGroupKey(row), name: row.name, mappedType: getCsvRowMappedType(row), rows: [row] };
  const matched = findExistingDocsForGroup(singleGroup);
  if (!matched.length) return 'new';
  return isCsvGroupDifferentFromExisting(singleGroup, matched) ? 'update' : 'same';
}

export function getCsvMatchingRows() {
  if (!csvWizard.parsed) return [];
  const q = csvWizard.search.trim().toLowerCase();
  return csvWizard.parsed.rows.filter(row => {
    const mappedType = getCsvRowMappedType(row);
    if (!csvWizard.filterMappedTypes.has(mappedType)) return false;
    if (!csvWizard.filterRawTypes.has(row.rawType)) return false;
    if (!csvWizard.filterDays.has(row.day)) return false;
    if (q) {
      const hay = `${row.name} #${row.eventNumber} ${row.eventNumber} ${row.rawType} ${mappedType} ${row.hostNames} ${row.system} ${row.experience} ${row.location} ${row.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getUnlistedExistingTteEvents() {
  if (!csvWizard.parsed || csvWizard.destMode !== 'active') return { protectedList: [], unratedList: [] };
  const csvEventNums = new Set(csvWizard.parsed.rows.map(r => String(r.eventNumber)));
  const protectedList = [];
  const unratedList = [];
  store.EVENTS.forEach(ev => {
    const evNums = getEventNumbersFromDoc(ev);
    if (!evNums.length) return;
    if (evNums.some(n => csvEventNums.has(n))) return;
    if (eventHasAnyInterestOrPin(ev)) protectedList.push(ev);
    else unratedList.push(ev);
  });
  return { protectedList, unratedList };
}

export function resetCsvWizardUI() {
  csvWizard.parsed = null;
  csvWizard.destMode = 'active';
  csvWizard.groupByName = true;
  csvWizard.typeMap = {};
  csvWizard.filterMappedTypes = new Set(CORE_EVENT_TYPES);
  csvWizard.filterRawTypes = new Set();
  csvWizard.filterDays = new Set();
  csvWizard.search = '';
  csvWizard.selectedIds = new Set();
  csvWizard.showAllRows = false;
  csvWizard.isImporting = false;
  document.getElementById('importCsvFile').value = '';
  document.getElementById('importCsvText').value = '';
  document.getElementById('csvPreviewSearch').value = '';
  document.getElementById('importCsvError').classList.add('hidden');
  document.getElementById('csvWizardBody').classList.add('hidden');
  document.getElementById('resetCsvImportBtn').classList.add('hidden');
  document.getElementById('csvImportProgressWrap').classList.add('hidden');
  document.getElementById('csvRemoveUnlistedUnratedChk').checked = false;
  const grpChk = document.getElementById('csvGroupByNameChk');
  if (grpChk) grpChk.checked = true;
  const confirmBtn = document.getElementById('confirmImportCsvBtn');
  confirmBtn.disabled = true;
  confirmBtn.textContent = 'Import Events';
}

export function loadParsedCsvIntoWizard(parsed) {
  csvWizard.parsed = parsed;
  csvWizard.typeMap = {};
  Object.keys(parsed.rawTypeCounts).forEach(rt => {
    csvWizard.typeMap[rt] = suggestAppEventType(rt);
  });
  csvWizard.filterMappedTypes = new Set(CORE_EVENT_TYPES);
  csvWizard.filterRawTypes = new Set(Object.keys(parsed.rawTypeCounts));
  csvWizard.filterDays = new Set(parsed.days);
  csvWizard.search = '';
  csvWizard.selectedIds = new Set(parsed.rows.map(r => r.id));
  csvWizard.showAllRows = false;
  document.getElementById('csvPreviewSearch').value = '';
  document.getElementById('csvRemoveUnlistedUnratedChk').checked = false;

  document.getElementById('csvNewConName').value = parsed.suggestedConName;
  document.getElementById('csvNewConStartDate').value = parsed.startDate;
  document.getElementById('csvNewConEndDate').value = parsed.endDate;

  csvWizard.destMode = 'active';
  document.getElementById('csvDestActiveRadio').checked = true;
  document.getElementById('csvDestNewRadio').checked = false;

  document.getElementById('importCsvError').classList.add('hidden');
  document.getElementById('csvWizardBody').classList.remove('hidden');
  document.getElementById('resetCsvImportBtn').classList.remove('hidden');
  renderCsvWizard();
}

export function renderCsvWizard() {
  const parsed = csvWizard.parsed;
  if (!parsed) return;
  const activeCon = getActiveConvention();

  // 1. Metadata banner
  const metaEl = document.getElementById('csvDetectedMeta');
  const dateRangeStr = (parsed.startDate && parsed.endDate)
    ? (parsed.startDate === parsed.endDate ? parsed.startDate : `${parsed.startDate} → ${parsed.endDate}`)
    : 'Dates not detected';
  const customInfo = parsed.detectedCustomCols.length
    ? `Mapped custom columns: <strong class="text-slate-100">${escapeHTML(parsed.detectedCustomCols.join(', '))}</strong>`
    : 'No optional custom columns detected (standard 19 columns)';
  const ignoredInfo = parsed.ignoredCustomCols > 0
    ? ` • Ignored <strong class="text-slate-200">${parsed.ignoredCustomCols}</strong> other custom column${parsed.ignoredCustomCols === 1 ? '' : 's'} (including any host contact fields)`
    : '';
  metaEl.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="font-bold text-indigo-200">
        Parsed ${parsed.rows.length} event${parsed.rows.length === 1 ? '' : 's'}${parsed.fileName ? ` from ${escapeHTML(parsed.fileName)}` : ''}${parsed.skipped ? ` (${parsed.skipped} skipped)` : ''}
      </div>
      ${parsed.primarySlug ? `<span class="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold">Slug: ${escapeHTML(parsed.primarySlug)}</span>` : ''}
    </div>
    <div class="text-slate-300">
      Dates: <strong class="text-slate-100">${escapeHTML(dateRangeStr)}</strong> (${escapeHTML(parsed.days.join(', '))}) •
      Hours: <strong class="text-slate-100">${formatHourLabel(parsed.detectedStartHour)} – ${formatHourLabel(parsed.detectedEndHour)}</strong>
    </div>
    <div class="text-[10px] text-slate-400">${customInfo}${ignoredInfo}</div>
  `;

  // 2. Destination section
  const activeConDays = (Array.isArray(activeCon.days) && activeCon.days.length) ? activeCon.days : store.DAYS;
  document.getElementById('csvDestActiveName').textContent = `${activeCon.name} (${activeConDays.join(', ')})`;
  const isActiveDest = csvWizard.destMode === 'active';
  document.getElementById('csvDestActiveLabel').classList.toggle('border-indigo-500', isActiveDest);
  document.getElementById('csvDestNewLabel').classList.toggle('border-indigo-500', !isActiveDest);
  document.getElementById('csvActiveConOptions').classList.toggle('hidden', !isActiveDest);
  document.getElementById('csvNewConFields').classList.toggle('hidden', isActiveDest);

  // Mismatch warning & bounds expansion check
  const mismatchEl = document.getElementById('csvConMismatchWarn');
  const expandWrap = document.getElementById('csvExpandBoundsWrap');
  if (isActiveDest) {
    const slugMismatch = Boolean(parsed.primarySlug && activeCon.tteSlug && activeCon.tteSlug !== parsed.primarySlug);
    const idHintMismatch = Boolean(
      parsed.primarySlug && !activeCon.tteSlug && activeCon.id &&
      !activeCon.id.toLowerCase().includes(parsed.primarySlug.split('-')[0]) &&
      store.customEvents.length > 0
    );
    const datesMismatch = Boolean(
      parsed.startDate && parsed.endDate && activeCon.startDate && activeCon.endDate &&
      (parsed.endDate < activeCon.startDate || parsed.startDate > activeCon.endDate)
    );
    if (slugMismatch || datesMismatch || idHintMismatch) {
      const reasons = [];
      if (slugMismatch) reasons.push(`CSV slug "${parsed.primarySlug}" differs from "${activeCon.tteSlug}"`);
      if (datesMismatch) reasons.push(`CSV dates (${dateRangeStr}) do not overlap "${activeCon.name}" (${activeCon.startDate} → ${activeCon.endDate})`);
      if (!reasons.length && idHintMismatch) reasons.push(`CSV slug "${parsed.primarySlug}" may not match "${activeCon.name}"`);
      mismatchEl.innerHTML = `⚠ Possible convention mismatch: ${escapeHTML(reasons.join('; '))}. Consider choosing <strong>"Create new convention from CSV"</strong> above.`;
      mismatchEl.classList.remove('hidden');
    } else {
      mismatchEl.classList.add('hidden');
    }

    const currentDays = activeConDays;
    const missingDays = parsed.days.filter(d => !currentDays.includes(d));
    const needsEarlier = parsed.detectedStartHour < (typeof activeCon.startHour === 'number' ? activeCon.startHour : 9);
    const needsLater = parsed.detectedEndHour > (typeof activeCon.endHour === 'number' ? activeCon.endHour : 24);
    if (missingDays.length || needsEarlier || needsLater) {
      const parts = [];
      if (missingDays.length) parts.push(`add day(s): ${missingDays.join(', ')}`);
      if (needsEarlier || needsLater) {
        const nextStart = Math.min(typeof activeCon.startHour === 'number' ? activeCon.startHour : 9, parsed.detectedStartHour);
        const nextEnd = Math.max(typeof activeCon.endHour === 'number' ? activeCon.endHour : 24, parsed.detectedEndHour);
        parts.push(`expand hours to ${formatHourLabel(nextStart)} – ${formatHourLabel(nextEnd)}`);
      }
      document.getElementById('csvExpandBoundsLabel').textContent = `Automatically update "${activeCon.name}" schedule bounds to ${parts.join(' and ')}`;
      expandWrap.classList.remove('hidden');
    } else {
      expandWrap.classList.add('hidden');
    }
  }

  // 3. Event Type Mapping Table
  const rawTypesSorted = Object.keys(parsed.rawTypeCounts).sort((a, b) => parsed.rawTypeCounts[b] - parsed.rawTypeCounts[a] || a.localeCompare(b));
  const mapBody = document.getElementById('csvTypeMappingBody');
  mapBody.innerHTML = rawTypesSorted.map(rt => {
    const mapped = csvWizard.typeMap[rt] || suggestAppEventType(rt);
    const style = getTypeStyle(mapped);
    return `
      <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-obsidian-900 border border-slate-800">
        <div class="min-w-0">
          <div class="text-[11px] font-semibold text-slate-100 truncate" title="${escapeHTML(rt)}">${escapeHTML(rt)}</div>
          <div class="text-[10px] text-slate-500">${parsed.rawTypeCounts[rt]} event${parsed.rawTypeCounts[rt] === 1 ? '' : 's'}</div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="text-slate-500 text-[10px]">→</span>
          <select data-csv-type-map="${escapeHTML(rt)}" class="px-2 py-1 rounded-lg border text-[11px] font-bold bg-obsidian-950 ${style.badge} focus:outline-none focus:border-indigo-500 cursor-pointer">
            ${CORE_EVENT_TYPES.map(t => `<option value="${escapeHTML(t)}" ${t === mapped ? 'selected' : ''}>${escapeHTML(t)}</option>`).join('')}
          </select>
        </div>
      </div>
    `;
  }).join('');
  mapBody.querySelectorAll('[data-csv-type-map]').forEach(sel => {
    sel.addEventListener('change', () => {
      const rt = sel.dataset.csvTypeMap;
      csvWizard.typeMap[rt] = sel.value;
      csvWizard.filterMappedTypes.add(sel.value);
      renderCsvWizard();
    });
  });

  // 4. Multi-Select Filter Chips
  const mappedCounts = {};
  CORE_EVENT_TYPES.forEach(t => { mappedCounts[t] = 0; });
  parsed.rows.forEach(r => {
    const mt = getCsvRowMappedType(r);
    mappedCounts[mt] = (mappedCounts[mt] || 0) + 1;
  });

  const activeMappedTypes = CORE_EVENT_TYPES.filter(t => (mappedCounts[t] || 0) > 0);
  const mappedContainer = document.getElementById('csvFilterMappedTypes');
  mappedContainer.innerHTML = activeMappedTypes.map(t => {
    const active = csvWizard.filterMappedTypes.has(t);
    const style = getTypeStyle(t);
    const cnt = mappedCounts[t] || 0;
    return `<button type="button" data-csv-filter-mapped="${escapeHTML(t)}" class="px-2 py-0.5 rounded-lg text-[10px] font-bold border transition ${active ? `${style.bar} text-white` : 'bg-obsidian-900 border-slate-700 text-slate-500 line-through hover:text-slate-300'}">${escapeHTML(t)} (${cnt})</button>`;
  }).join('');
  mappedContainer.querySelectorAll('[data-csv-filter-mapped]').forEach(btn => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.csvFilterMapped;
      if (csvWizard.filterMappedTypes.has(t)) csvWizard.filterMappedTypes.delete(t);
      else csvWizard.filterMappedTypes.add(t);
      renderCsvWizardPreview();
      renderCsvWizardFilterStates();
    });
  });

  const rawContainer = document.getElementById('csvFilterRawTypes');
  rawContainer.innerHTML = rawTypesSorted.map(rt => {
    const active = csvWizard.filterRawTypes.has(rt);
    return `<button type="button" data-csv-filter-raw="${escapeHTML(rt)}" class="px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition ${active ? 'bg-indigo-600/30 border-indigo-400/70 text-indigo-100' : 'bg-obsidian-900 border-slate-700 text-slate-500 line-through hover:text-slate-300'}">${escapeHTML(rt)} (${parsed.rawTypeCounts[rt]})</button>`;
  }).join('');
  rawContainer.querySelectorAll('[data-csv-filter-raw]').forEach(btn => {
    btn.addEventListener('click', () => {
      const rt = btn.dataset.csvFilterRaw;
      if (csvWizard.filterRawTypes.has(rt)) csvWizard.filterRawTypes.delete(rt);
      else csvWizard.filterRawTypes.add(rt);
      renderCsvWizardPreview();
      renderCsvWizardFilterStates();
    });
  });

  const dayCounts = {};
  parsed.rows.forEach(r => { dayCounts[r.day] = (dayCounts[r.day] || 0) + 1; });
  const daysContainer = document.getElementById('csvFilterDays');
  daysContainer.innerHTML = parsed.days.map(d => {
    const active = csvWizard.filterDays.has(d);
    return `<button type="button" data-csv-filter-day="${escapeHTML(d)}" class="px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition ${active ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-obsidian-900 border-slate-700 text-slate-500 line-through hover:text-slate-300'}">${escapeHTML(d)} (${dayCounts[d] || 0})</button>`;
  }).join('');
  daysContainer.querySelectorAll('[data-csv-filter-day]').forEach(btn => {
    btn.addEventListener('click', () => {
      const d = btn.dataset.csvFilterDay;
      if (csvWizard.filterDays.has(d)) csvWizard.filterDays.delete(d);
      else csvWizard.filterDays.add(d);
      renderCsvWizardPreview();
      renderCsvWizardFilterStates();
    });
  });

  renderCsvWizardPreview();
}

export function renderCsvWizardFilterStates() {
  document.querySelectorAll('[data-csv-filter-mapped]').forEach(btn => {
    const t = btn.dataset.csvFilterMapped;
    const active = csvWizard.filterMappedTypes.has(t);
    const style = getTypeStyle(t);
    btn.className = `px-2 py-0.5 rounded-lg text-[10px] font-bold border transition ${active ? `${style.bar} text-white` : 'bg-obsidian-900 border-slate-700 text-slate-500 line-through hover:text-slate-300'}`;
  });
  document.querySelectorAll('[data-csv-filter-raw]').forEach(btn => {
    const active = csvWizard.filterRawTypes.has(btn.dataset.csvFilterRaw);
    btn.className = `px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition ${active ? 'bg-indigo-600/30 border-indigo-400/70 text-indigo-100' : 'bg-obsidian-900 border-slate-700 text-slate-500 line-through hover:text-slate-300'}`;
  });
  document.querySelectorAll('[data-csv-filter-day]').forEach(btn => {
    const active = csvWizard.filterDays.has(btn.dataset.csvFilterDay);
    btn.className = `px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition ${active ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-obsidian-900 border-slate-700 text-slate-500 line-through hover:text-slate-300'}`;
  });
}

export function renderCsvWizardPreview() {
  const parsed = csvWizard.parsed;
  if (!parsed) return;
  const matching = getCsvMatchingRows();
  const toImport = matching.filter(r => csvWizard.selectedIds.has(r.id));
  const csvAllEventNums = new Set(parsed.rows.map(r => String(r.eventNumber)));

  const importGroups = buildCsvEventGroups(toImport);
  const groupStatusMap = new Map();
  const groupCountMap = new Map();
  let newCount = 0;
  let updateCount = 0;
  let sameCount = 0;

  importGroups.forEach(g => {
    groupCountMap.set(g.groupKey, g.rows.length);
    let st = 'new';
    if (csvWizard.destMode === 'active') {
      const matched = findExistingDocsForGroup(g);
      if (matched.length) {
        st = isCsvGroupDifferentFromExisting(g, matched, csvAllEventNums) ? 'update' : 'same';
      }
    }
    groupStatusMap.set(g.groupKey, st);
    if (st === 'new') newCount++;
    else if (st === 'update') updateCount++;
    else sameCount++;
  });

  const diffEl = document.getElementById('csvDiffSummary');
  const countSummaryText = csvWizard.groupByName && importGroups.length !== toImport.length
    ? `To Import: ${toImport.length} slots → ${importGroups.length} events`
    : `To Import: ${toImport.length} / ${parsed.rows.length}`;
  diffEl.innerHTML = `
    <span class="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-100 font-bold">${countSummaryText}</span>
    <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold">+${newCount} New</span>
    ${csvWizard.destMode === 'active' ? `<span class="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold">↻${updateCount} Updated</span>` : ''}
    ${csvWizard.destMode === 'active' ? `<span class="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400 font-semibold">=${sameCount} Unchanged</span>` : ''}
  `;

  const { protectedList, unratedList } = getUnlistedExistingTteEvents();
  const unlistedSec = document.getElementById('csvUnlistedSection');
  const protMsg = document.getElementById('csvUnlistedProtectedMsg');
  const remWrap = document.getElementById('csvRemoveUnlistedWrap');
  if (protectedList.length || unratedList.length) {
    unlistedSec.classList.remove('hidden');
    if (protectedList.length) {
      protMsg.textContent = `${protectedList.length} previously imported event${protectedList.length === 1 ? '' : 's'} with group interests or pins ${protectedList.length === 1 ? 'is' : 'are'} missing from this CSV and will be kept & flagged as Unlisted.`;
      protMsg.classList.remove('hidden');
    } else {
      protMsg.classList.add('hidden');
    }
    if (unratedList.length) {
      document.getElementById('csvRemoveUnlistedLabel').textContent = `Remove ${unratedList.length} unlisted previously-imported event${unratedList.length === 1 ? '' : 's'} that have no user interests or pins`;
      remWrap.classList.remove('hidden');
    } else {
      remWrap.classList.add('hidden');
    }
  } else {
    unlistedSec.classList.add('hidden');
  }

  const LIMIT = 200;
  const visibleRows = csvWizard.showAllRows ? matching : matching.slice(0, LIMIT);
  const tbody = document.getElementById('csvPreviewTableBody');
  if (!visibleRows.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400">No CSV events match the current filters.</td></tr>`;
  } else {
    tbody.innerHTML = visibleRows.map(row => {
      const checked = csvWizard.selectedIds.has(row.id);
      const mapped = getCsvRowMappedType(row);
      const style = getTypeStyle(mapped);
      const gk = getCsvRowGroupKey(row);
      const groupSize = csvWizard.groupByName ? (groupCountMap.get(gk) || 1) : 1;
      const status = getCsvRowStatus(row, groupStatusMap);
      const statusBadge = status === 'new'
        ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-bold">New</span>`
        : status === 'update'
          ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-bold">Update</span>`
          : `<span class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 text-[9px] font-semibold">Same</span>`;
      const subParts = [row.location, row.system ? `Sys: ${row.system}` : '', row.hostNames ? `GM: ${row.hostNames}` : ''].filter(Boolean);
      return `
        <tr class="hover:bg-obsidian-850/60 ${checked ? '' : 'opacity-50'}">
          <td class="py-1.5 px-2 text-center"><input type="checkbox" data-csv-row-chk="${escapeHTML(row.id)}" ${checked ? 'checked' : ''} class="accent-indigo-500 cursor-pointer"></td>
          <td class="py-1.5 px-2 text-slate-400 font-mono text-[10px]">#${escapeHTML(row.eventNumber)}</td>
          <td class="py-1.5 px-2 max-w-[260px]">
            <div class="font-semibold text-slate-100 flex items-center gap-1.5">
              <span class="truncate" title="${escapeHTML(row.name)}">${escapeHTML(row.name)}</span>
              ${groupSize > 1 ? `<span class="shrink-0 px-1 py-0.2 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 text-[9px] font-bold" title="Grouped with ${groupSize - 1} other slot${groupSize - 1 === 1 ? '' : 's'}">×${groupSize}</span>` : ''}
            </div>
            ${subParts.length ? `<div class="text-[10px] text-slate-400 truncate" title="${escapeHTML(subParts.join(' • '))}">${escapeHTML(subParts.join(' • '))}</div>` : ''}
          </td>
          <td class="py-1.5 px-2"><span class="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${style.tag}">${escapeHTML(mapped)}</span></td>
          <td class="py-1.5 px-2 whitespace-nowrap text-slate-200 text-[10px]">${escapeHTML(row.day.slice(0, 3))} ${escapeHTML(row.rangeStr)}${row.overnight ? ' <span class="text-amber-300 font-bold">+1d</span>' : ''}</td>
          <td class="py-1.5 px-2 whitespace-nowrap font-semibold ${row.cost === '$0' ? 'text-emerald-400' : 'text-amber-300'}">${escapeHTML(row.cost)}</td>
          <td class="py-1.5 px-2">${statusBadge}</td>
        </tr>
      `;
    }).join('');
    tbody.querySelectorAll('[data-csv-row-chk]').forEach(chk => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.csvRowChk;
        if (chk.checked) csvWizard.selectedIds.add(id);
        else csvWizard.selectedIds.delete(id);
        renderCsvWizardPreview();
      });
    });
  }

  const headerChk = document.getElementById('csvHeaderCheckAll');
  if (headerChk) {
    headerChk.checked = matching.length > 0 && toImport.length === matching.length;
    headerChk.indeterminate = toImport.length > 0 && toImport.length < matching.length;
  }

  const footerNote = document.getElementById('csvPreviewFooterNote');
  if (matching.length > LIMIT && !csvWizard.showAllRows) {
    footerNote.innerHTML = `
      <span>Showing first ${LIMIT} of ${matching.length} matching rows (${toImport.length} slots → ${importGroups.length} events selected).</span>
      <button id="csvShowAllRowsBtn" type="button" class="text-indigo-300 hover:text-indigo-200 font-bold underline">Show all ${matching.length} rows</button>
    `;
    document.getElementById('csvShowAllRowsBtn')?.addEventListener('click', () => {
      csvWizard.showAllRows = true;
      renderCsvWizardPreview();
    });
  } else {
    footerNote.textContent = `Showing ${matching.length} matching row${matching.length === 1 ? '' : 's'} (${toImport.length} slot${toImport.length === 1 ? '' : 's'} → ${importGroups.length} event${importGroups.length === 1 ? '' : 's'} selected).`;
  }

  const removeUnlisted = Boolean(document.getElementById('csvRemoveUnlistedUnratedChk')?.checked) && unratedList.length > 0;
  const hasActionableWork = (newCount + updateCount) > 0 || (csvWizard.destMode === 'new' && importGroups.length > 0) || protectedList.some(e => !e.canceledInImport) || removeUnlisted;
  const confirmBtn = document.getElementById('confirmImportCsvBtn');
  confirmBtn.disabled = csvWizard.isImporting || !hasActionableWork;
  if (csvWizard.destMode === 'new') {
    const slotNote = csvWizard.groupByName && importGroups.length !== toImport.length ? ` (${toImport.length} slots)` : '';
    confirmBtn.textContent = `Create Con & Import ${importGroups.length} Event${importGroups.length === 1 ? '' : 's'}${slotNote}`;
  } else if (newCount + updateCount > 0) {
    confirmBtn.textContent = `Import ${newCount + updateCount} Event Change${newCount + updateCount === 1 ? '' : 's'} (+${newCount} / ↻${updateCount})`;
  } else if (removeUnlisted || protectedList.some(e => !e.canceledInImport)) {
    confirmBtn.textContent = 'Apply Schedule Sync';
  } else {
    confirmBtn.textContent = 'Nothing New to Import';
  }
}

export function bindCsvImportEvents() {
  document.getElementById('openImportCsvBtn').addEventListener('click', () => {
    if (!isAdmin()) return;
    resetCsvWizardUI();
    document.getElementById('importCsvModal').classList.remove('hidden');
  });
  const closeImportCsv = () => {
    if (csvWizard.isImporting) return;
    document.getElementById('importCsvModal').classList.add('hidden');
  };
  document.getElementById('closeImportCsvModalBtn').addEventListener('click', closeImportCsv);
  document.getElementById('cancelImportCsvBtn').addEventListener('click', closeImportCsv);
  document.getElementById('resetCsvImportBtn').addEventListener('click', resetCsvWizardUI);

  document.getElementById('importCsvFile').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const errBox = document.getElementById('importCsvError');
    errBox.classList.add('hidden');
    try {
      const text = await file.text();
      const parsed = parseTabletopEventsCsv(text, file.name);
      if (parsed.error) {
        errBox.textContent = parsed.error;
        errBox.classList.remove('hidden');
        document.getElementById('csvWizardBody').classList.add('hidden');
        return;
      }
      loadParsedCsvIntoWizard(parsed);
    } catch (err) {
      errBox.textContent = `Could not read file: ${err?.message || err}`;
      errBox.classList.remove('hidden');
    }
  });

  document.getElementById('parsePastedCsvBtn').addEventListener('click', () => {
    const errBox = document.getElementById('importCsvError');
    errBox.classList.add('hidden');
    const text = document.getElementById('importCsvText').value;
    const parsed = parseTabletopEventsCsv(text, 'pasted.csv');
    if (parsed.error) {
      errBox.textContent = parsed.error;
      errBox.classList.remove('hidden');
      document.getElementById('csvWizardBody').classList.add('hidden');
      return;
    }
    loadParsedCsvIntoWizard(parsed);
  });

  document.getElementById('csvDestActiveRadio').addEventListener('change', () => {
    csvWizard.destMode = 'active';
    renderCsvWizard();
  });
  document.getElementById('csvDestNewRadio').addEventListener('change', () => {
    csvWizard.destMode = 'new';
    renderCsvWizard();
  });
  document.getElementById('csvResetTypeMapBtn').addEventListener('click', () => {
    if (!csvWizard.parsed) return;
    Object.keys(csvWizard.parsed.rawTypeCounts).forEach(rt => {
      csvWizard.typeMap[rt] = suggestAppEventType(rt);
    });
    csvWizard.filterMappedTypes = new Set(CORE_EVENT_TYPES);
    renderCsvWizard();
  });
  document.getElementById('csvPreviewSearch').addEventListener('input', e => {
    csvWizard.search = e.target.value;
    csvWizard.showAllRows = false;
    renderCsvWizardPreview();
  });
  document.getElementById('csvMappedAllBtn').addEventListener('click', () => {
    csvWizard.filterMappedTypes = new Set(CORE_EVENT_TYPES);
    renderCsvWizardFilterStates();
    renderCsvWizardPreview();
  });
  document.getElementById('csvMappedNoneBtn').addEventListener('click', () => {
    csvWizard.filterMappedTypes = new Set();
    renderCsvWizardFilterStates();
    renderCsvWizardPreview();
  });
  document.getElementById('csvRawAllBtn').addEventListener('click', () => {
    if (!csvWizard.parsed) return;
    csvWizard.filterRawTypes = new Set(Object.keys(csvWizard.parsed.rawTypeCounts));
    renderCsvWizardFilterStates();
    renderCsvWizardPreview();
  });
  document.getElementById('csvRawNoneBtn').addEventListener('click', () => {
    csvWizard.filterRawTypes = new Set();
    renderCsvWizardFilterStates();
    renderCsvWizardPreview();
  });
  document.getElementById('csvDaysAllBtn').addEventListener('click', () => {
    if (!csvWizard.parsed) return;
    csvWizard.filterDays = new Set(csvWizard.parsed.days);
    renderCsvWizardFilterStates();
    renderCsvWizardPreview();
  });
  document.getElementById('csvDaysNoneBtn').addEventListener('click', () => {
    csvWizard.filterDays = new Set();
    renderCsvWizardFilterStates();
    renderCsvWizardPreview();
  });
  document.getElementById('csvSelectMatchingBtn').addEventListener('click', () => {
    getCsvMatchingRows().forEach(r => csvWizard.selectedIds.add(r.id));
    renderCsvWizardPreview();
  });
  document.getElementById('csvDeselectMatchingBtn').addEventListener('click', () => {
    getCsvMatchingRows().forEach(r => csvWizard.selectedIds.delete(r.id));
    renderCsvWizardPreview();
  });
  document.getElementById('csvHeaderCheckAll').addEventListener('change', e => {
    const matching = getCsvMatchingRows();
    if (e.target.checked) matching.forEach(r => csvWizard.selectedIds.add(r.id));
    else matching.forEach(r => csvWizard.selectedIds.delete(r.id));
    renderCsvWizardPreview();
  });
  document.getElementById('csvRemoveUnlistedUnratedChk').addEventListener('change', () => {
    renderCsvWizardPreview();
  });
  document.getElementById('csvGroupByNameChk')?.addEventListener('change', e => {
    csvWizard.groupByName = Boolean(e.target.checked);
    renderCsvWizardPreview();
  });

  document.getElementById('confirmImportCsvBtn').addEventListener('click', async () => {
    if (!isAdmin() || !csvWizard.parsed || csvWizard.isImporting) return;
    const errBox = document.getElementById('importCsvError');
    errBox.classList.add('hidden');
    const parsed = csvWizard.parsed;
    const matching = getCsvMatchingRows();
    const toImport = matching.filter(r => csvWizard.selectedIds.has(r.id));

    let targetConId = store.activeConventionId;
    let createdNewCon = false;

    if (csvWizard.destMode === 'new') {
      const newName = document.getElementById('csvNewConName').value.trim();
      const newStart = document.getElementById('csvNewConStartDate').value || parsed.startDate;
      const newEnd = document.getElementById('csvNewConEndDate').value || parsed.endDate;
      if (!newName) {
        errBox.textContent = 'Please provide a name for the new convention.';
        errBox.classList.remove('hidden');
        return;
      }
      const slugBase = (parsed.primarySlug || newName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'con');
      const id = store.conventions.some(c => c.id === slugBase)
        ? `${slugBase}-${Date.now().toString().slice(-4)}`
        : slugBase;
      const days = (newStart && newEnd) ? getDaysFromDates(newStart, newEnd) : [...parsed.days];
      const newCon = {
        id,
        name: newName,
        startDate: newStart,
        endDate: newEnd,
        days,
        startHour: parsed.detectedStartHour,
        endHour: parsed.detectedEndHour,
        tteSlug: parsed.primarySlug || '',
        createdBy: store.currentAuthUser?.uid || '',
        createdByEmail: (store.currentAuthUser?.email || '').toLowerCase(),
        createdByKey: store.loggedInUserKey
      };
      store.conventions.push(newCon);
      store.activeConventionId = id;
      saveSessionConvention(store.activeConventionId, '');
      targetConId = id;
      createdNewCon = true;
      if (store.db) {
        try { await setDoc(doc(store.db, 'conventions', id), newCon); } catch (err) {
          errBox.textContent = `Could not create convention: ${err?.message || err}`;
          errBox.classList.remove('hidden');
          return;
        }
      }
    } else {
      const con = getActiveConvention();
      const conUpdates = {};
      if (parsed.primarySlug && !con.tteSlug) {
        con.tteSlug = parsed.primarySlug;
        conUpdates.tteSlug = parsed.primarySlug;
      }
      if (document.getElementById('csvExpandBoundsChk')?.checked && !document.getElementById('csvExpandBoundsWrap')?.classList.contains('hidden')) {
        const curDays = (Array.isArray(con.days) && con.days.length) ? [...con.days] : [...store.DAYS];
        const allDaysSet = new Set([...curDays, ...parsed.days]);
        const orderedDays = parsed.days.every(d => allDaysSet.has(d))
          ? [...new Set([...parsed.days, ...curDays])]
          : [...allDaysSet];
        if (orderedDays.length !== curDays.length || !Array.isArray(con.days) || !con.days.length) {
          con.days = orderedDays;
          conUpdates.days = orderedDays;
        }
        const nextStart = Math.min(typeof con.startHour === 'number' ? con.startHour : 9, parsed.detectedStartHour);
        const nextEnd = Math.max(typeof con.endHour === 'number' ? con.endHour : 24, parsed.detectedEndHour);
        if (nextStart !== con.startHour) { con.startHour = nextStart; conUpdates.startHour = nextStart; }
        if (nextEnd !== con.endHour) { con.endHour = nextEnd; conUpdates.endHour = nextEnd; }
      }
      if (store.db && Object.keys(conUpdates).length) {
        try { await setDoc(doc(store.db, 'conventions', targetConId), conUpdates, { merge: true }); } catch (err) { console.warn(err); }
      }
    }

    csvWizard.isImporting = true;
    const confirmBtn = document.getElementById('confirmImportCsvBtn');
    const cancelBtn = document.getElementById('cancelImportCsvBtn');
    const progressWrap = document.getElementById('csvImportProgressWrap');
    const progressLabel = document.getElementById('csvImportProgressLabel');
    const progressPct = document.getElementById('csvImportProgressPct');
    const progressBar = document.getElementById('csvImportProgressBar');
    confirmBtn.disabled = true;
    cancelBtn.disabled = true;
    progressWrap.classList.remove('hidden');
    progressBar.style.width = '5%';
    progressPct.textContent = '0%';

    try {
      const ops = [];
      let added = 0;
      let updated = 0;
      let flaggedCanceled = 0;
      let removedUnlisted = 0;

      const csvAllEventNums = new Set(parsed.rows.map(r => String(r.eventNumber)));
      const importGroups = buildCsvEventGroups(toImport);
      const nextCustomEvents = createdNewCon ? [] : [...store.customEvents];
      const redundantDeleteIds = new Set();

      importGroups.forEach(group => {
        const matchedDocs = createdNewCon ? [] : findExistingDocsForGroup(group, nextCustomEvents);
        const primaryExisting = matchedDocs[0] || null;
        const changed = !matchedDocs.length || isCsvGroupDifferentFromExisting(group, matchedDocs, csvAllEventNums);
        if (!changed) return;

        const docData = buildEventDocFromCsvGroup(group, matchedDocs, csvAllEventNums);
        if (primaryExisting) {
          const idx = nextCustomEvents.findIndex(e => String(e.id) === String(primaryExisting.id));
          if (idx >= 0) nextCustomEvents[idx] = docData;
          else nextCustomEvents.push(docData);
          updated++;
        } else {
          nextCustomEvents.push(docData);
          added++;
        }

        if (store.db) {
          ops.push({
            kind: 'set',
            ref: doc(store.db, 'conventions', targetConId, 'customEvents', docData.id),
            data: docData
          });
        }

        if (matchedDocs.length > 1) {
          matchedDocs.slice(1).forEach(extraDoc => {
            const extraId = String(extraDoc.id);
            if (extraId !== String(docData.id) && !redundantDeleteIds.has(extraId)) {
              redundantDeleteIds.add(extraId);
              if (store.db) {
                ops.push({
                  kind: 'delete',
                  ref: doc(store.db, 'conventions', targetConId, 'customEvents', extraId)
                });
              }
            }
          });
        }
      });

      if (redundantDeleteIds.size) {
        for (let i = nextCustomEvents.length - 1; i >= 0; i--) {
          if (redundantDeleteIds.has(String(nextCustomEvents[i].id))) {
            nextCustomEvents.splice(i, 1);
          }
        }
      }

      if (!createdNewCon) {
        const { protectedList, unratedList } = getUnlistedExistingTteEvents();
        protectedList.forEach(ev => {
          if (!ev.canceledInImport) {
            const idx = nextCustomEvents.findIndex(e => String(e.id) === String(ev.id));
            if (idx >= 0) nextCustomEvents[idx] = { ...nextCustomEvents[idx], canceledInImport: true };
            flaggedCanceled++;
            if (store.db) {
              ops.push({
                kind: 'set',
                ref: doc(store.db, 'conventions', targetConId, 'customEvents', String(ev.id)),
                data: { canceledInImport: true },
                options: { merge: true }
              });
            }
          }
        });

        if (document.getElementById('csvRemoveUnlistedUnratedChk')?.checked && unratedList.length) {
          const removeIds = new Set(unratedList.map(ev => String(ev.id)));
          for (let i = nextCustomEvents.length - 1; i >= 0; i--) {
            if (removeIds.has(String(nextCustomEvents[i].id))) {
              nextCustomEvents.splice(i, 1);
            }
          }
          unratedList.forEach(ev => {
            removedUnlisted++;
            if (store.db) {
              ops.push({
                kind: 'delete',
                ref: doc(store.db, 'conventions', targetConId, 'customEvents', String(ev.id))
              });
            }
          });
        }
      }

      if (store.db && ops.length) {
        progressLabel.textContent = `Saving 0 / ${ops.length} changes to cloud...`;
        await commitFirestoreBatches(ops, (done, total) => {
          const pct = Math.round((done / total) * 100);
          progressLabel.textContent = `Saved ${done} / ${total} changes to cloud...`;
          progressPct.textContent = `${pct}%`;
          progressBar.style.width = `${pct}%`;
        });
      } else {
        progressBar.style.width = '100%';
        progressPct.textContent = '100%';
      }

      store.customEvents = nextCustomEvents;
      csvWizard.isImporting = false;
      cancelBtn.disabled = false;
      document.getElementById('importCsvModal').classList.add('hidden');

      renderConventionSelect();
      if (createdNewCon) {
        subscribeActiveConvention();
      }
      rebuildScheduleData();
      renderDayTabs();
      renderTypeControls();
      updateFocusedOnlyButton();
      renderTimeline();

      const summaryParts = [];
      if (added) summaryParts.push(`${added} added`);
      if (updated) summaryParts.push(`${updated} updated`);
      if (flaggedCanceled) summaryParts.push(`${flaggedCanceled} flagged unlisted`);
      if (removedUnlisted) summaryParts.push(`${removedUnlisted} removed`);
      showToast(summaryParts.length ? `CSV import complete: ${summaryParts.join(', ')}.` : 'Schedule is already up to date.', 'success');
    } catch (err) {
      console.error('CSV import error:', err);
      csvWizard.isImporting = false;
      cancelBtn.disabled = false;
      confirmBtn.disabled = false;
      progressWrap.classList.add('hidden');
      errBox.textContent = `Import failed: ${err?.message || err}`;
      errBox.classList.remove('hidden');
    }
  });
}
