import { CORE_EVENT_TYPES } from './config.js';
import {
  store,
  escapeHTML,
  parseCostNumber,
  formatHourLabel,
  formatDuration,
  getOverlapMinutes,
  isFlexibleDemoOverlap,
  canUseMouseHover,
  showHeaderBar,
  updateActiveFilterBadge,
  saveSessionConvention,
  getMemberKeys,
  getMemberMeta,
  getTypeStyle,
  getInterestBadgeHTML,
  getPinnedUsersForSession,
  eventHasAnyInterestOrPin,
  getUserInterestedEvents
} from './state.js';
import { openEventDrawer } from './drawers.js';

export function renderDayTabs() {
  const renderButtons = (containerId, compact = false) => {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = store.DAYS.map(d => {
      const active = d === store.state.day;
      const label = compact ? d.slice(0, 3) : d;
      const sizeCls = compact ? 'px-2 py-1 rounded-lg text-[11px] shrink-0' : 'px-3 py-1.5 rounded-xl text-xs';
      return `<button type="button" data-day="${escapeHTML(d)}" title="${escapeHTML(d)}" class="${sizeCls} font-bold border transition whitespace-nowrap ${active ? 'bg-indigo-600 border-indigo-400 text-white shadow' : 'bg-obsidian-900 border-slate-700 text-slate-300 hover:text-white'}">${escapeHTML(label)}</button>`;
    }).join('');
    container.querySelectorAll('[data-day]').forEach(btn => {
      btn.addEventListener('click', () => {
        store.state.day = btn.dataset.day;
        saveSessionConvention(store.activeConventionId, store.state.day);
        hideTooltip();
        if (store.state.activeConflictSessionId) {
          const s = store.ALL_SESSIONS.find(item => item.id === store.state.activeConflictSessionId);
          if (!s || s.day !== store.state.day) store.state.activeConflictSessionId = null;
        }
        showHeaderBar();
        renderDayTabs();
        renderTimeline();
      });
    });
  };
  renderButtons('dayTabsContainer', false);
  renderButtons('compactDayTabsContainer', true);
}

export function renderTypeControls() {
  const allTypes = [...CORE_EVENT_TYPES];
  const usedSet = new Set();
  store.EVENTS.forEach(e => {
    if (e.type) {
      usedSet.add(e.type);
      if (!allTypes.includes(e.type)) allTypes.push(e.type);
    }
  });
  const usedTypes = allTypes.filter(t => usedSet.has(t));
  if (store.state.typeFilter !== 'ALL' && !usedTypes.includes(store.state.typeFilter)) {
    store.state.typeFilter = 'ALL';
  }

  const filterContainer = document.getElementById('typeFilterContainer');
  filterContainer.innerHTML = ['ALL', ...usedTypes].map(t => {
    const active = store.state.typeFilter === t;
    if (t === 'ALL') {
      return `<button type="button" data-type-filter="ALL" class="px-2 py-1 rounded-lg text-[10px] font-bold border transition ${active ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-obsidian-900 border-slate-700 text-slate-300 hover:text-white'}">All Types</button>`;
    }
    const style = getTypeStyle(t);
    return `<button type="button" data-type-filter="${escapeHTML(t)}" class="px-2 py-1 rounded-lg text-[10px] font-bold border transition ${active ? `${style.bar} text-white ring-2 ring-white/70` : `${style.badge} hover:brightness-125`}">${escapeHTML(t)}</button>`;
  }).join('');
  filterContainer.querySelectorAll('[data-type-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      store.state.typeFilter = btn.dataset.typeFilter;
      renderTypeControls();
      renderTimeline();
    });
  });

  const typeSelect = document.getElementById('newEventType');
  const prevVal = typeSelect.value;
  typeSelect.innerHTML = allTypes.map(t => `<option value="${escapeHTML(t)}">${escapeHTML(t)}</option>`).join('') + `<option value="__CUSTOM__">+ Custom Type...</option>`;
  if ([...typeSelect.options].some(o => o.value === prevVal)) typeSelect.value = prevVal;
}

export function matchesFilters(event) {
  if (store.state.typeFilter !== 'ALL' && event.type !== store.state.typeFilter) return false;
  if (store.state.focusedOnly && !eventHasAnyInterestOrPin(event)) return false;
  if (store.state.search) {
    const q = store.state.search.toLowerCase();
    const slotHay = Array.isArray(event.slotDetails)
      ? event.slotDetails.map(sd => `${sd.eventNumber ? '#' + sd.eventNumber + ' ' + sd.eventNumber : ''} ${sd.location || ''} ${sd.hostNames || ''} ${sd.description || ''} ${sd.system || ''}`).join(' ')
      : '';
    const hay = `${event.name} ${event.type} ${event.location || ''} ${event.room || ''} ${event.space || ''} ${event.notes || ''} ${event.description || ''} ${event.hostNames || ''} ${event.system || ''} ${event.experience || ''} ${event.ageRange || ''} ${event.eventNumber ? '#' + event.eventNumber + ' ' + event.eventNumber : ''} ${slotHay}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (store.state.groupInterest === 'sean' && !event.sean) return false;
  if (store.state.groupInterest === 'laura' && !event.laura) return false;
  if (store.state.groupInterest === 'dave' && !event.dave) return false;
  if (store.state.groupInterest === 'scott' && !event.scott) return false;
  if (store.state.groupInterest === 'all4' && !(event.sean && event.laura && event.dave && event.scott)) return false;
  return true;
}

export function renderTimeline() {
  const totalHours = Math.max(1, store.END_HOUR - store.START_HOUR);
  const startMinBound = store.START_HOUR * 60;
  const totalMins = totalHours * 60;

  const header = document.getElementById('timelineHeader');
  header.innerHTML = `
    <div class="w-36 sm:w-56 shrink-0 sticky left-0 z-20 bg-obsidian-950 px-2.5 sm:px-3 py-2 text-[11px] font-bold text-slate-400 border-r border-slate-800 truncate">Event (${escapeHTML(store.state.day)})</div>
    <div class="flex-1 grid" style="grid-template-columns: repeat(${totalHours}, minmax(0, 1fr));">
      ${Array.from({ length: totalHours }, (_, i) => `<div class="px-1 py-2 text-[10px] font-bold text-slate-400 border-r border-slate-800/50 text-center">${formatHourLabel(store.START_HOUR + i)}</div>`).join('')}
    </div>
  `;

  const filtered = store.EVENTS.filter(matchesFilters).filter(ev => ev.sessions.some(s => s.day === store.state.day));
  filtered.sort((a, b) => {
    const aStart = Math.min(...a.sessions.filter(s => s.day === store.state.day).map(s => s.startMin));
    const bStart = Math.min(...b.sessions.filter(s => s.day === store.state.day).map(s => s.startMin));
    return aStart - bStart || a.name.localeCompare(b.name);
  });
  document.getElementById('summaryStats').textContent = `Showing ${filtered.length} event${filtered.length === 1 ? '' : 's'} on ${store.state.day}`;
  updateActiveFilterBadge();

  const body = document.getElementById('timelineBody');
  if (!filtered.length) {
    let emptyMsg = `No events match your filters on ${escapeHTML(store.state.day)}.`;
    if (!store.currentAuthUser && !store.customEvents.length) {
      emptyMsg = 'Sign in with your invited Google account to load your schedule.';
    } else if (store.isLoadingEvents && store.currentAuthUser && !store.customEvents.length) {
      emptyMsg = 'Loading schedule...';
    }
    body.innerHTML = `<div class="p-8 text-center text-xs text-slate-400">${emptyMsg}</div>`;
    return;
  }

  body.innerHTML = filtered.map(event => {
    const style = getTypeStyle(event.type);
    const daySessions = event.sessions.filter(s => s.day === store.state.day);
    const badges = getMemberKeys().map(k => {
      const meta = getMemberMeta(k);
      return getInterestBadgeHTML(meta.short, event[k], meta.pill);
    }).filter(Boolean).join(' ');

    // Assign vertical sub-lanes when simultaneous same-time tables exist for the same grouped event
    const sortedDaySessions = [...daySessions].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    const laneEnds = [];
    const sessionLanes = sortedDaySessions.map(sess => {
      let laneIdx = laneEnds.findIndex(endMin => endMin <= sess.startMin);
      if (laneIdx === -1) {
        laneIdx = laneEnds.length;
        laneEnds.push(sess.endMin);
      } else {
        laneEnds[laneIdx] = sess.endMin;
      }
      return { sess, laneIdx };
    });
    const laneCount = Math.max(1, laneEnds.length);
    const rowMinHeightStyle = laneCount > 1 ? `style="min-height:${laneCount * 42 + 10}px;"` : '';

    const barsHTML = sessionLanes.map(({ sess, laneIdx }) => {
      const endMinBound = store.END_HOUR * 60;
      const startsBeforeGrid = sess.startMin < startMinBound;
      const extendsPastGrid = sess.endMin > endMinBound;
      const leftPct = Math.max(0, Math.min(98, ((sess.startMin - startMinBound) / totalMins) * 100));
      const rightPct = Math.max(leftPct + 2, Math.min(100, ((sess.endMin - startMinBound) / totalMins) * 100));
      const widthPct = Math.max(2, rightPct - leftPct);
      const insetLeftPx = leftPct <= 0.01 ? 3 : 0;
      const insetRightPx = rightPct >= 99.99 ? 3 : 0;
      const leftCss = insetLeftPx ? `calc(${leftPct}% + ${insetLeftPx}px)` : `${leftPct}%`;
      const widthCss = (insetLeftPx + insetRightPx)
        ? `calc(${widthPct}% - ${insetLeftPx + insetRightPx}px)`
        : `${widthPct}%`;
      const pinnedUsers = getPinnedUsersForSession(sess.id);
      const isPinnedByMe = pinnedUsers.includes(store.activeUser);
      const overflowTag = extendsPastGrid ? (sess.endMin > 24 * 60 ? ' +1d' : ' →') : '';
      const verticalCls = laneCount > 1 ? '' : 'top-1.5 bottom-1.5';
      const verticalStyle = laneCount > 1 ? `top:${laneIdx * 42 + 6}px; height:36px;` : '';
      const barCanceled = Boolean(sess.canceledInImport || event.canceledInImport);

      return `
        <button type="button" data-session-id="${escapeHTML(sess.id)}" data-event-id="${escapeHTML(event.id)}" data-pinned-me="${isPinnedByMe ? 'true' : 'false'}"
          class="absolute ${verticalCls} rounded-lg border text-left px-2 flex items-center justify-between gap-1 overflow-hidden shadow transition z-0 ${style.bar} ${isPinnedByMe ? 'ring-2 ring-white/80' : ''} ${barCanceled ? 'opacity-65 line-through' : ''}"
          style="left:${leftCss}; width:${widthCss}; ${verticalStyle}">
          <span class="text-[11px] font-bold text-white truncate">${startsBeforeGrid ? '← ' : ''}${escapeHTML(event.name)}</span>
          <span class="text-[10px] font-semibold text-white/85 shrink-0">${formatDuration(sess.duration)}${overflowTag}</span>
        </button>
      `;
    }).join('');

    return `
      <div class="group flex min-h-[52px] hover:bg-obsidian-850/60 transition" ${rowMinHeightStyle}>
        <div class="w-36 sm:w-56 shrink-0 sticky left-0 z-20 bg-obsidian-900 group-hover:bg-obsidian-850 px-2.5 sm:px-3 py-2 border-r border-slate-800 flex flex-col justify-center gap-1 cursor-pointer transition" data-open-event="${escapeHTML(event.id)}">
          <div class="text-xs font-bold text-slate-100 truncate ${event.canceledInImport ? 'line-through text-slate-400' : ''}" title="${escapeHTML(event.name)}">${escapeHTML(event.name)}</div>
          <div class="flex flex-wrap items-center gap-1">
            <span class="px-1.5 py-0.2 rounded text-[9px] font-extrabold uppercase tracking-wide ${style.tag}">${escapeHTML(event.type)}</span>
            ${event.totalSlots > 1 ? `<span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-800 text-slate-300 border border-slate-700" title="Runs ${event.totalSlots} times during this convention">${event.totalSlots} slots</span>` : ''}
            ${event.canceledInImport ? `<span class="px-1 py-0.2 rounded text-[9px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">Unlisted</span>` : ''}
            ${badges ? `<span class="w-px h-3 bg-slate-700 mx-0.5" aria-hidden="true"></span>${badges}` : ''}
          </div>
        </div>
        <div class="flex-1 relative">
          <div class="absolute inset-0 grid pointer-events-none" style="grid-template-columns: repeat(${totalHours}, minmax(0, 1fr));">
            ${Array.from({ length: totalHours }, () => `<div class="border-r border-slate-800/40"></div>`).join('')}
          </div>
          ${barsHTML}
        </div>
      </div>
    `;
  }).join('');

  body.querySelectorAll('[data-open-event]').forEach(el => {
    el.addEventListener('click', () => openEventDrawer(el.dataset.openEvent));
  });
  body.querySelectorAll('[data-session-id]').forEach(el => {
    el.addEventListener('click', () => openEventDrawer(el.dataset.eventId, el.dataset.sessionId));
    el.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'mouse' || !canUseMouseHover()) return;
      if (!store.state.activeConflictSessionId) {
        highlightConflicts(el.dataset.sessionId);
      }
      showTooltip(e, el.dataset.sessionId);
    });
    el.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || !canUseMouseHover()) return;
      moveTooltip(e);
    });
    el.addEventListener('pointerleave', e => {
      if (e.pointerType !== 'mouse') return;
      hideTooltip();
      if (store.state.activeConflictSessionId) {
        clearConflictHighlights();
        highlightConflicts(store.state.activeConflictSessionId);
      } else {
        clearConflictHighlights();
      }
    });
  });

  const headerScrollEl = document.getElementById('timelineHeaderScroll');
  const bodyScrollEl = document.getElementById('timelineScrollBox');
  if (headerScrollEl && bodyScrollEl) {
    headerScrollEl.scrollLeft = bodyScrollEl.scrollLeft;
  }

  if (store.state.activeConflictSessionId) {
    clearConflictHighlights();
    highlightConflicts(store.state.activeConflictSessionId);
  }
}

export function highlightConflicts(sessionId) {
  const hovered = store.SESSION_BY_ID.get(sessionId);
  if (!hovered) return;
  document.querySelectorAll('#timelineBody [data-session-id]').forEach(el => {
    const otherId = el.dataset.sessionId;
    if (otherId === sessionId) {
      el.classList.remove('ring-white/80');
      el.classList.add('ring-2', 'ring-white', 'z-[15]');
      return;
    }
    const other = store.SESSION_BY_ID.get(otherId);
    if (!other || other.day !== hovered.day) return;
    const overlap = getOverlapMinutes(hovered, other);
    if (overlap > 0) {
      el.classList.remove('ring-white/80');
      if (isFlexibleDemoOverlap(hovered, other)) {
        el.classList.add('ring-2', 'ring-teal-300', 'ring-dashed', 'z-10');
      } else {
        el.classList.add('ring-2', 'ring-amber-400', 'z-10');
      }
    } else {
      el.classList.add('opacity-35');
    }
  });
}

export function clearConflictHighlights() {
  document.querySelectorAll('#timelineBody [data-session-id]').forEach(el => {
    el.classList.remove('ring-2', 'ring-white', 'ring-white/80', 'ring-amber-400', 'ring-teal-300', 'ring-dashed', 'z-10', 'z-[15]', 'opacity-35');
    if (el.dataset.pinnedMe === 'true') {
      el.classList.add('ring-2', 'ring-white/80');
    }
  });
}

export function showTooltip(e, sessionId) {
  if (!canUseMouseHover()) return;
  const hovered = store.SESSION_BY_ID.get(sessionId);
  if (!hovered) return;
  const isFree = parseCostNumber(hovered.cost) === 0;
  const pinned = getPinnedUsersForSession(sessionId);
  const hasTickets = Number.isFinite(Number(hovered.maxTickets)) && Number(hovered.maxTickets) > 0;
  const soldCount = Number(hovered.soldCount || 0);
  const maxTickets = Number(hovered.maxTickets || 0);
  const waitCount = Number(hovered.waitCount || 0);
  const isSoldOut = hasTickets && soldCount >= maxTickets;
  const tip = document.getElementById('slotTooltip');
  tip.innerHTML = `
    <div class="font-extrabold text-white text-xs leading-snug">${hovered.eventNumber ? `<span class="text-slate-400 font-mono mr-1">#${escapeHTML(hovered.eventNumber)}</span>` : ''}${escapeHTML(hovered.eventName)}</div>
    <div class="text-[11px] text-indigo-300 font-semibold">${escapeHTML(hovered.day)} • ${escapeHTML(hovered.rangeStr)} (${formatDuration(hovered.duration)})</div>
    <div class="grid grid-cols-2 gap-1.5 py-2 border-y border-slate-800 text-[11px]">
      <div><span class="text-slate-400">Cost:</span> <strong class="${isFree ? 'text-emerald-400' : 'text-amber-300'}">${escapeHTML(isFree ? '$0 (Free)' : hovered.cost)}</strong></div>
      <div class="truncate"><span class="text-slate-400">Supplies:</span> <strong class="text-slate-200">${escapeHTML(hovered.supplies)}</strong></div>
      ${hovered.location ? `<div class="col-span-2 truncate"><span class="text-slate-400">Location:</span> <strong class="text-slate-200">${escapeHTML(hovered.location)}</strong></div>` : ''}
      ${hovered.system ? `<div class="col-span-2 truncate"><span class="text-slate-400">System:</span> <strong class="text-slate-200">${escapeHTML(hovered.system)}</strong></div>` : ''}
      ${hovered.hostNames ? `<div class="col-span-2 truncate"><span class="text-slate-400">Host:</span> <strong class="text-slate-200">${escapeHTML(hovered.hostNames)}</strong></div>` : ''}
      ${hasTickets ? `<div class="col-span-2"><span class="text-slate-400">Tickets:</span> <strong class="${isSoldOut ? 'text-rose-300' : 'text-emerald-400'}">${soldCount}/${maxTickets} sold${waitCount > 0 ? ` • ${waitCount} wait` : ''}</strong></div>` : ''}
      ${hovered.ticketStatus ? `<div class="col-span-2"><span class="text-slate-400">Ticket:</span> <strong class="${hovered.ticketStatus === 'Registered' ? 'text-emerald-400' : hovered.ticketStatus === 'Waitlisted' ? 'text-amber-300' : 'text-slate-300'}">${escapeHTML(hovered.ticketStatus)}</strong></div>` : ''}
    </div>
    ${hovered.notes ? `<div class="py-1 border-b border-slate-800 text-[10px] text-slate-300 italic">${escapeHTML(hovered.notes)}</div>` : ''}
    <div class="flex flex-wrap items-center gap-1 pt-1">
      ${pinned.length ? `<span class="text-[10px] text-slate-400">Pinned:</span>` + pinned.map(u => `<span class="px-1.5 py-0.5 rounded border text-[9px] font-bold ${getMemberMeta(u).pill}">${escapeHTML(getMemberMeta(u).label)}</span>`).join('') : `<span class="text-[10px] text-slate-500">Click for details & pinning</span>`}
    </div>
  `;
  tip.classList.remove('hidden');
  moveTooltip(e);
}

export function moveTooltip(e) {
  const tip = document.getElementById('slotTooltip');
  const pad = 14;
  let x = e.clientX + pad;
  let y = e.clientY + pad;
  if (x + 290 > window.innerWidth) x = e.clientX - 295;
  if (y + 200 > window.innerHeight) y = e.clientY - 210;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

export function hideTooltip() {
  document.getElementById('slotTooltip').classList.add('hidden');
}

export function updatePinnedCounters() {
  const count = String((store.groupPins[store.activeUser] || []).length);
  document.getElementById('pinnedCountBadge').textContent = count;
  const compactBadge = document.getElementById('pinnedCountBadgeCompact');
  if (compactBadge) compactBadge.textContent = count;
  updateInterestCounters();
}

export function updateInterestCounters() {
  const count = String(getUserInterestedEvents(store.activeUser).length);
  const badge = document.getElementById('interestCountBadge');
  if (badge) badge.textContent = count;
  const compactBadge = document.getElementById('interestCountBadgeCompact');
  if (compactBadge) compactBadge.textContent = count;
}
