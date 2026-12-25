import { NON_MEMBER_EVENT_FIELDS } from './config.js';
import {
  store,
  escapeHTML,
  parseTimeToMinutes,
  formatTime24To12,
  isAdmin,
  canDeleteEvent,
  getEventDeleteBlocker,
  getMemberKeys,
  getMemberMeta,
  openNativePicker,
  showToast,
  rebuildScheduleData
} from './state.js';
import { doc, setDoc, deleteDoc } from './firebase.js';
import { renderTypeControls, renderTimeline } from './timeline.js';
import { closeEventDrawer } from './drawers.js';

export function addEventSlotRow(day = store.state.day, start = '13:00', end = '15:00', link = '', meta = null) {
  const container = document.getElementById('eventSlotsContainer');
  const row = document.createElement('div');
  row.className = 'slot-row grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-obsidian-950 border border-slate-800 items-center';
  const slotSessionId = meta?.sessionId ? String(meta.sessionId) : '';
  const slotEventNumber = meta?.eventNumber ? String(meta.eventNumber) : '';
  const slotIsManual = meta ? Boolean(meta.isManual || !slotEventNumber) : true;
  row.dataset.slotSessionId = slotSessionId;
  row.dataset.slotEventNumber = slotEventNumber;
  row.dataset.slotIsManual = slotIsManual ? 'true' : 'false';
  const showTag = Boolean(meta?.showSourceTag);
  const sourceBadgeHTML = showTag
    ? (slotEventNumber && !slotIsManual
      ? `<div class="sm:col-span-12 flex items-center gap-1.5 text-[10px] -mb-1"><span class="px-1.5 py-0.2 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 font-mono font-bold">CSV #${escapeHTML(slotEventNumber)}</span><span class="text-slate-500">Synced from Tabletop Events CSV</span></div>`
      : `<div class="sm:col-span-12 flex items-center gap-1.5 text-[10px] -mb-1"><span class="px-1.5 py-0.2 rounded bg-teal-500/20 border border-teal-400/40 text-teal-300 font-bold">Manual Slot</span><span class="text-slate-500">Preserved automatically across CSV re-imports</span></div>`)
    : '';
  const clockSVG = `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
  row.innerHTML = `
    ${sourceBadgeHTML}
    <select class="slot-day sm:col-span-2 px-2 py-1.5 rounded-lg bg-obsidian-900 border border-slate-700 text-slate-100 text-[11px]">
      ${store.DAYS.map(d => `<option value="${escapeHTML(d)}" ${d === day ? 'selected' : ''}>${escapeHTML(d)}</option>`).join('')}
    </select>
    <div class="relative sm:col-span-3">
      <input type="time" class="slot-start w-full pl-2 pr-7 py-1.5 rounded-lg bg-obsidian-900 border border-slate-700 text-slate-100 text-[11px]" value="${escapeHTML(start)}">
      <button type="button" class="open-start-picker absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-300 hover:text-white transition" aria-label="Open start time picker" title="Choose start time">${clockSVG}</button>
    </div>
    <div class="relative sm:col-span-3">
      <input type="time" class="slot-end w-full pl-2 pr-7 py-1.5 rounded-lg bg-obsidian-900 border border-slate-700 text-slate-100 text-[11px]" value="${escapeHTML(end)}">
      <button type="button" class="open-end-picker absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-300 hover:text-white transition" aria-label="Open end time picker" title="Choose end time">${clockSVG}</button>
    </div>
    <input type="url" class="slot-link sm:col-span-3 px-2 py-1.5 rounded-lg bg-obsidian-900 border border-slate-700 text-slate-100 text-[11px]" placeholder="Slot URL (optional)" value="${escapeHTML(link)}">
    <button type="button" class="remove-slot-btn sm:col-span-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-xs font-bold">&times;</button>
  `;
  row.querySelector('.open-start-picker').addEventListener('click', () => openNativePicker(row.querySelector('.slot-start')));
  row.querySelector('.open-end-picker').addEventListener('click', () => openNativePicker(row.querySelector('.slot-end')));
  row.querySelector('.remove-slot-btn').addEventListener('click', () => {
    if (container.children.length > 1) row.remove();
  });
  container.appendChild(row);
}

export function renderEventInterestInputs(eventObj = null) {
  const grid = document.getElementById('newEventInterestsGrid');
  if (!grid) return;
  grid.innerHTML = getMemberKeys().map(k => {
    const meta = getMemberMeta(k);
    const val = eventObj ? (eventObj[k] || '') : '';
    const canSet = isAdmin() || k === store.loggedInUserKey;
    return `
      <div>
        <label class="block text-[11px] font-semibold text-slate-200 mb-1 truncate">${escapeHTML(meta.label)}'s Interest</label>
        <select data-event-interest-key="${escapeHTML(k)}" ${canSet ? '' : 'disabled title="Only admins can set or edit other users\' interest levels"'} class="w-full px-2.5 py-2 rounded-xl bg-obsidian-950 border border-slate-700 text-slate-100 focus:outline-none focus:border-indigo-500 ${canSet ? '' : 'opacity-45 cursor-not-allowed'}">
          <option value="" ${val === '' ? 'selected' : ''}>None</option>
          <option value="Low" ${val === 'Low' ? 'selected' : ''}>Low</option>
          <option value="Medium" ${val === 'Medium' ? 'selected' : ''}>Medium</option>
          <option value="High" ${val === 'High' ? 'selected' : ''}>High</option>
        </select>
      </div>
    `;
  }).join('');
}

export function openEditEventModal(eventId) {
  const event = store.customEvents.find(e => String(e.id) === String(eventId));
  if (!event) return;
  store.editingEventId = event.id;
  document.getElementById('addEventModalTitle').textContent = 'Edit Event';
  document.getElementById('newEventName').value = event.name || '';
  const typeSelect = document.getElementById('newEventType');
  const customTypeInput = document.getElementById('newEventCustomType');
  if ([...typeSelect.options].some(o => o.value === event.type)) {
    typeSelect.value = event.type;
    customTypeInput.classList.add('hidden');
  } else {
    typeSelect.value = '__CUSTOM__';
    customTypeInput.value = event.type || '';
    customTypeInput.classList.remove('hidden');
  }
  document.getElementById('newEventCost').value = event.cost || '$0';
  document.getElementById('newEventSupplies').value = event.supplies || 'NA';
  document.getElementById('newEventLocation').value = event.location || '';
  document.getElementById('newEventTicketStatus').value = event.ticketStatus || 'Not Purchased';
  document.getElementById('newEventNotes').value = event.notes || '';
  document.getElementById('newEventDescription').value = event.description || '';
  document.getElementById('newEventHostNames').value = event.hostNames || '';
  document.getElementById('newEventSystem').value = event.system || '';
  document.getElementById('newEventExperience').value = event.experience || '';
  document.getElementById('newEventAgeRange').value = event.ageRange || '';
  document.getElementById('newEventMoreInfoUrl').value = event.moreInfoUrl || '';
  const hasExtraDetails = Boolean(event.description || event.hostNames || event.system || event.experience || event.ageRange || event.moreInfoUrl);
  const extraDetailsEl = document.getElementById('additionalEventDetails');
  if (extraDetailsEl) extraDetailsEl.open = hasExtraDetails;
  renderEventInterestInputs(event);
  document.getElementById('newEventLink').value = (event.links && event.links[0]) || '';

  const container = document.getElementById('eventSlotsContainer');
  container.innerHTML = '';
  const to24FromMins = (mins) => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  const to24 = (str) => to24FromMins(parseTimeToMinutes(str));
  const dayOrder = (d) => {
    const idx = store.DAYS.indexOf(d);
    return idx >= 0 ? idx : store.DAYS.length;
  };
  const isTteEvent = Boolean((Array.isArray(event.slotDetails) && event.slotDetails.length) || (event.eventNumber !== undefined && event.eventNumber !== null && String(event.eventNumber).trim() !== ''));
  const slotEntries = [];
  if (Array.isArray(event.slotDetails) && event.slotDetails.length) {
    event.slotDetails.forEach((sd, idx) => {
      const parts = String(sd.rangeStr || '').split(' - ');
      const startMin = Number.isFinite(Number(sd.startMin))
        ? Number(sd.startMin)
        : (parts.length === 2 ? parseTimeToMinutes(parts[0]) : 540);
      const endMin = Number.isFinite(Number(sd.endMin))
        ? Number(sd.endMin)
        : (parts.length === 2 ? parseTimeToMinutes(parts[1]) : startMin + 60);
      slotEntries.push({
        day: sd.day || store.DAYS[0],
        startMin,
        start24: to24FromMins(startMin),
        end24: to24FromMins(endMin),
        link: sd.listingUrl || (event.links && event.links[idx]) || '',
        meta: {
          sessionId: sd.sessionId || (sd.eventNumber ? `tte-${sd.eventNumber}__s0` : `${event.id}__s${idx}`),
          eventNumber: sd.eventNumber || '',
          isManual: Boolean(sd.isManual || !sd.eventNumber),
          showSourceTag: isTteEvent
        }
      });
    });
  } else {
    let linkIdx = 0;
    Object.keys(event.slots || {}).forEach(day => {
      (event.slots[day] || []).forEach(rangeStr => {
        const parts = rangeStr.split(' - ');
        if (parts.length === 2) {
          slotEntries.push({
            day,
            startMin: parseTimeToMinutes(parts[0]),
            start24: to24(parts[0]),
            end24: to24(parts[1]),
            link: (event.links && event.links[linkIdx]) || '',
            meta: isTteEvent ? {
              sessionId: `${event.id}__s${linkIdx}`,
              eventNumber: String(event.eventNumber || ''),
              isManual: false,
              showSourceTag: true
            } : null
          });
        }
        linkIdx++;
      });
    });
  }
  slotEntries.sort((a, b) => dayOrder(a.day) - dayOrder(b.day) || a.startMin - b.startMin);
  slotEntries.forEach(entry => addEventSlotRow(entry.day, entry.start24, entry.end24, entry.link, entry.meta));
  if (!container.children.length) addEventSlotRow(store.state.day, '13:00', '15:00', '', isTteEvent ? { isManual: true, showSourceTag: true } : null);
  document.getElementById('addEventError').classList.add('hidden');
  document.getElementById('addEventModal').classList.remove('hidden');
}

export async function confirmDeleteEvent() {
  if (!store.pendingDeleteEventId) return;
  const delId = String(store.pendingDeleteEventId);
  const targetEv = store.EVENTS.find(e => String(e.id) === delId);
  if (targetEv && !canDeleteEvent(targetEv)) {
    const blocker = getEventDeleteBlocker(targetEv);
    store.pendingDeleteEventId = null;
    document.getElementById('deleteEventModal').classList.add('hidden');
    showToast(`Cannot delete: ${blocker.reasons.join(', ')}.`, 'warn');
    return;
  }
  store.customEvents = store.customEvents.filter(e => String(e.id) !== delId);
  if (store.db) {
    try { await deleteDoc(doc(store.db, 'conventions', store.activeConventionId, 'customEvents', delId)); } catch (err) { console.warn(err); }
  }
  store.pendingDeleteEventId = null;
  document.getElementById('deleteEventModal').classList.add('hidden');
  closeEventDrawer();
  rebuildScheduleData();
  renderTypeControls();
  renderTimeline();
}

export function bindEventModalEvents() {
  document.getElementById('openAddEventBtn').addEventListener('click', () => {
    store.editingEventId = null;
    document.getElementById('addEventModalTitle').textContent = 'Add New Event';
    document.getElementById('addEventForm').reset();
    document.getElementById('newEventCustomType').classList.add('hidden');
    const extraDetailsEl = document.getElementById('additionalEventDetails');
    if (extraDetailsEl) extraDetailsEl.open = false;
    renderEventInterestInputs(null);
    document.getElementById('eventSlotsContainer').innerHTML = '';
    addEventSlotRow(store.state.day);
    document.getElementById('addEventError').classList.add('hidden');
    document.getElementById('addEventModal').classList.remove('hidden');
  });
  const closeAddEvent = () => document.getElementById('addEventModal').classList.add('hidden');
  document.getElementById('closeAddEventModalBtn').addEventListener('click', closeAddEvent);
  document.getElementById('cancelAddEventBtn').addEventListener('click', closeAddEvent);
  document.getElementById('addEventSlotRowBtn').addEventListener('click', () => {
    const existing = store.editingEventId ? store.customEvents.find(ev => String(ev.id) === String(store.editingEventId)) : null;
    const isTte = Boolean(existing && ((Array.isArray(existing.slotDetails) && existing.slotDetails.length) || (existing.eventNumber !== undefined && existing.eventNumber !== null && String(existing.eventNumber).trim() !== '')));
    addEventSlotRow(store.state.day, '13:00', '15:00', '', isTte ? { isManual: true, showSourceTag: true } : null);
  });
  document.getElementById('newEventType').addEventListener('change', e => {
    document.getElementById('newEventCustomType').classList.toggle('hidden', e.target.value !== '__CUSTOM__');
  });
  document.getElementById('addEventForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errBox = document.getElementById('addEventError');
    errBox.classList.add('hidden');
    const name = document.getElementById('newEventName').value.trim();
    let type = document.getElementById('newEventType').value;
    if (type === '__CUSTOM__') type = document.getElementById('newEventCustomType').value.trim();
    if (!name || !type) {
      errBox.textContent = 'Please provide both an event name and type.';
      errBox.classList.remove('hidden');
      return;
    }
    const sharedLink = document.getElementById('newEventLink').value.trim();
    const finalSlots = {};
    const linksOrdered = [];
    document.querySelectorAll('#eventSlotsContainer .slot-row').forEach(row => {
      const d = row.querySelector('.slot-day').value;
      const s = row.querySelector('.slot-start').value;
      const en = row.querySelector('.slot-end').value;
      const l = row.querySelector('.slot-link').value.trim() || sharedLink;
      if (!finalSlots[d]) finalSlots[d] = [];
      finalSlots[d].push(`${formatTime24To12(s)} - ${formatTime24To12(en)}`);
      linksOrdered.push(l);
    });
    const existingEvent = store.editingEventId
      ? store.customEvents.find(ev => String(ev.id) === String(store.editingEventId))
      : null;
    const newEvt = {
      id: store.editingEventId ? String(store.editingEventId) : `custom-${Date.now()}`,
      type, name, slots: finalSlots,
      cost: document.getElementById('newEventCost').value.trim() || '$0',
      supplies: document.getElementById('newEventSupplies').value.trim() || 'NA',
      location: document.getElementById('newEventLocation').value.trim(),
      ticketStatus: document.getElementById('newEventTicketStatus').value || 'Not Purchased',
      notes: document.getElementById('newEventNotes').value.trim(),
      description: document.getElementById('newEventDescription').value.trim(),
      hostNames: document.getElementById('newEventHostNames').value.trim(),
      system: document.getElementById('newEventSystem').value.trim(),
      experience: document.getElementById('newEventExperience').value.trim(),
      ageRange: document.getElementById('newEventAgeRange').value.trim(),
      moreInfoUrl: document.getElementById('newEventMoreInfoUrl').value.trim(),
      links: linksOrdered.some(Boolean) ? linksOrdered : [],
      createdBy: existingEvent?.createdBy || (store.currentAuthUser?.uid || ''),
      createdByEmail: existingEvent?.createdByEmail || ((store.currentAuthUser?.email || '').toLowerCase()),
      createdByKey: existingEvent?.createdByKey || store.loggedInUserKey
    };

    // Preserve Tabletop Events sync metadata & manual slots when editing an imported event
    if (existingEvent) {
      ['eventNumber', 'tteSlug', 'tteGroupKey', 'maxTickets', 'soldCount', 'waitCount', 'startsRaw', 'startDateUtc', 'durationMinutes', 'room', 'space', 'dateCreated', 'dateUpdated', 'viewUri', 'canceledInImport', 'importedAt'].forEach(field => {
        if (existingEvent[field] !== undefined) newEvt[field] = existingEvent[field];
      });
      const isTte = Boolean((Array.isArray(existingEvent.slotDetails) && existingEvent.slotDetails.length) || (existingEvent.eventNumber !== undefined && existingEvent.eventNumber !== null && String(existingEvent.eventNumber).trim() !== ''));
      if (isTte) {
        const prevSlots = Array.isArray(existingEvent.slotDetails) && existingEvent.slotDetails.length
          ? existingEvent.slotDetails
          : [{
              sessionId: `${existingEvent.id}__s0`,
              eventNumber: String(existingEvent.eventNumber || ''),
              day: Object.keys(existingEvent.slots || {})[0] || store.DAYS[0],
              rangeStr: (Object.values(existingEvent.slots || {})[0] || [''])[0] || '',
              cost: existingEvent.cost || '$0',
              supplies: existingEvent.supplies || 'NA',
              room: existingEvent.room || '',
              space: existingEvent.space || '',
              location: existingEvent.location || '',
              hostNames: existingEvent.hostNames || '',
              description: existingEvent.description || '',
              ageRange: existingEvent.ageRange || '',
              maxTickets: existingEvent.maxTickets,
              soldCount: existingEvent.soldCount,
              waitCount: existingEvent.waitCount,
              moreInfoUrl: existingEvent.moreInfoUrl || '',
              viewUri: existingEvent.viewUri || '',
              listingUrl: (existingEvent.links && existingEvent.links[0]) || '',
              system: existingEvent.system || '',
              experience: existingEvent.experience || ''
            }];
        const prevBySessionId = new Map(prevSlots.filter(s => s.sessionId).map(s => [String(s.sessionId), s]));
        const prevByNum = new Map(prevSlots.filter(s => s.eventNumber).map(s => [String(s.eventNumber), s]));
        const editedRows = [...document.querySelectorAll('#eventSlotsContainer .slot-row')];
        const nowTs = Date.now();
        newEvt.slotDetails = editedRows.map((rowEl, idx) => {
          const sid = rowEl.dataset.slotSessionId || '';
          const evNum = rowEl.dataset.slotEventNumber || '';
          const isManualRow = rowEl.dataset.slotIsManual === 'true' || !evNum;
          const prev = (sid && prevBySessionId.get(sid)) || (evNum && prevByNum.get(evNum)) || null;
          const d = rowEl.querySelector('.slot-day').value;
          const s = rowEl.querySelector('.slot-start').value;
          const en = rowEl.querySelector('.slot-end').value;
          const l = rowEl.querySelector('.slot-link').value.trim() || sharedLink;
          const rangeStr = `${formatTime24To12(s)} - ${formatTime24To12(en)}`;
          const startMin = parseTimeToMinutes(formatTime24To12(s));
          let endMin = parseTimeToMinutes(formatTime24To12(en));
          if (endMin <= startMin) endMin += 24 * 60;
          if (isManualRow) {
            return {
              ...(prev || {}),
              sessionId: sid || `manual-${nowTs}-${idx}`,
              eventNumber: '',
              isManual: true,
              day: d,
              rangeStr,
              startMin,
              endMin,
              durationMinutes: endMin - startMin,
              cost: newEvt.cost,
              supplies: newEvt.supplies,
              location: newEvt.location,
              hostNames: newEvt.hostNames,
              description: newEvt.description,
              ageRange: newEvt.ageRange,
              system: newEvt.system,
              experience: newEvt.experience,
              listingUrl: l,
              canceledInImport: false
            };
          }
          return {
            ...(prev || {}),
            sessionId: prev?.sessionId || (evNum ? `tte-${evNum}__s0` : `${newEvt.id}__s${idx}`),
            eventNumber: prev?.eventNumber || evNum,
            isManual: false,
            day: d,
            rangeStr,
            startMin,
            endMin,
            durationMinutes: endMin - startMin,
            listingUrl: l
          };
        });
        const dayOrder = (d) => {
          const i = store.DAYS.indexOf(d);
          return i >= 0 ? i : store.DAYS.length;
        };
        newEvt.slotDetails.sort((a, b) => dayOrder(a.day) - dayOrder(b.day) || a.startMin - b.startMin);
        const rebuiltSlots = {};
        const rebuiltLinks = [];
        newEvt.slotDetails.forEach(sd => {
          if (!rebuiltSlots[sd.day]) rebuiltSlots[sd.day] = [];
          rebuiltSlots[sd.day].push(sd.rangeStr);
          rebuiltLinks.push(sd.listingUrl || '');
        });
        newEvt.slots = rebuiltSlots;
        newEvt.links = rebuiltLinks.some(Boolean) ? rebuiltLinks : [];
      }
    }

    // Preserve existing interest fields for all members when editing (so non-admins never overwrite others)
    if (existingEvent) {
      Object.keys(existingEvent).forEach(k => {
        if (!NON_MEMBER_EVENT_FIELDS.has(k)) {
          newEvt[k] = existingEvent[k];
        }
      });
    }
    document.querySelectorAll('#newEventInterestsGrid [data-event-interest-key]').forEach(sel => {
      const memberKey = sel.dataset.eventInterestKey;
      if (isAdmin() || memberKey === store.loggedInUserKey) {
        newEvt[memberKey] = sel.value;
      } else if (!existingEvent) {
        newEvt[memberKey] = '';
      }
    });
    if (store.editingEventId) {
      const idx = store.customEvents.findIndex(ev => String(ev.id) === String(store.editingEventId));
      if (idx >= 0) store.customEvents[idx] = newEvt; else store.customEvents.push(newEvt);
    } else {
      store.customEvents.push(newEvt);
    }
    if (store.db) {
      try { await setDoc(doc(store.db, 'conventions', store.activeConventionId, 'customEvents', newEvt.id), newEvt); } catch (err) { console.warn(err); }
    }
    store.editingEventId = null;
    closeAddEvent();
    rebuildScheduleData();
    renderTypeControls();
    renderTimeline();
  });

  // Delete Event Modal
  document.getElementById('cancelDeleteEventBtn').addEventListener('click', () => {
    store.pendingDeleteEventId = null;
    document.getElementById('deleteEventModal').classList.add('hidden');
  });
  document.getElementById('confirmDeleteEventBtn').addEventListener('click', confirmDeleteEvent);
}
