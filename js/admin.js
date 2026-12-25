import { DEFAULT_CAPTAINCON, USER_META, BADGE_COLOR_OPTIONS } from './config.js';
import {
  store,
  escapeHTML,
  formatHourLabel,
  getDaysFromDates,
  getBadgeColorLabel,
  pickUnusedMemberPill,
  getEffectiveMemberPill,
  getActiveConvention,
  isAdmin,
  isUserAdminDoc,
  isMemberAdmin,
  isAttendingConvention,
  canEditProfile,
  canDeleteConvention,
  getActiveConImpactCounts,
  getMemberConImpactCounts,
  getMemberKeys,
  getMemberMeta,
  showToast,
  writeLocalDefaultCon,
  saveSessionConvention,
  openNativePicker,
  rebuildScheduleData
} from './state.js';
import {
  doc,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  getDoc,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  commitFirestoreBatches,
  saveUserDefaultConvention,
  clearUserDefaultConvention,
  getUserAttendingConventionIds,
  subscribeActiveConvention
} from './firebase.js';
import {
  renderDayTabs,
  renderTypeControls,
  renderTimeline,
  updatePinnedCounters,
  updateInterestCounters
} from './timeline.js';
import {
  openEventDrawer,
  isInterestsDrawerOpen,
  renderInterests
} from './drawers.js';

export async function setMemberBadgeColor(memberKey, pill, { email = null, label = '', silent = false } = {}) {
  if (!pill) return;
  const colorName = getBadgeColorLabel(pill);
  const displayName = label || (memberKey ? getMemberMeta(memberKey).label : email) || 'User';
  if (memberKey && store.dynamicMembers?.[memberKey]) {
    store.dynamicMembers[memberKey] = { ...store.dynamicMembers[memberKey], pill };
  }
  const emailLower = email ? String(email).toLowerCase() : null;
  if (emailLower && store.allowedUserDocs?.[emailLower]) {
    store.allowedUserDocs[emailLower].badgePill = pill;
  }
  renderActiveUserSelect();
  renderBadgesLegend();
  renderConAttendeesList();
  renderInvitedUsersList();
  renderTimeline();
  if (!store.db) return;
  try {
    if (memberKey) {
      await Promise.all(
        store.conventions.map(async c => {
          const ref = doc(store.db, 'conventions', c.id, 'members', memberKey);
          const snap = await getDoc(ref);
          if (snap.exists()) {
            await setDoc(ref, { pill }, { merge: true });
          }
        })
      );
    }
    if (emailLower) {
      try {
        await setDoc(doc(store.db, 'allowedUsers', emailLower), { badgePill: pill }, { merge: true });
      } catch (e) {
        console.warn('Could not mirror badgePill to allowedUsers:', e);
      }
    }
    if (!silent) showToast(`${displayName}'s badge color set to ${colorName}.`, 'success');
  } catch (err) {
    console.warn('Could not save badge color:', err);
    if (!silent) showToast('Could not save badge color. Check Firestore rules.', 'warn');
  }
}

export function updateProfileBadgePreview() {
  const preview = document.getElementById('profileBadgePreview');
  if (!preview) return;
  const name = document.getElementById('profileDisplayName')?.value.trim() || getMemberMeta(store.activeUser).label;
  const short = document.getElementById('profileShortCode')?.value.trim() || getMemberMeta(store.activeUser).short;
  preview.className = `px-1.5 py-0.5 rounded border font-bold text-[10px] ${store.selectedProfilePill}`;
  preview.textContent = `${short} = ${name}`;
}

export function renderProfileColorSwatches() {
  const container = document.getElementById('profileColorSwatches');
  if (!container) return;
  container.innerHTML = BADGE_COLOR_OPTIONS.map(c => {
    const selected = c.pill === store.selectedProfilePill;
    return `<button type="button" data-profile-color-pill="${escapeHTML(c.pill)}" title="${escapeHTML(c.label)}" aria-label="${escapeHTML(c.label)}" aria-pressed="${selected}" class="w-7 h-7 rounded-full border transition hover:scale-110 ${selected ? 'ring-2 ring-white ring-offset-2 ring-offset-obsidian-950 border-white' : 'border-white/20 opacity-85 hover:opacity-100'}" style="background-color:${c.hex};"></button>`;
  }).join('');
  container.querySelectorAll('[data-profile-color-pill]').forEach(btn => {
    btn.addEventListener('click', () => {
      store.selectedProfilePill = btn.dataset.profileColorPill;
      renderProfileColorSwatches();
      updateProfileBadgePreview();
    });
  });
}

export function updateDefaultConButton() {
  const btn = document.getElementById('setDefaultConBtn');
  if (!btn) return;
  if (!store.currentAuthUser) {
    btn.classList.add('hidden');
    return;
  }
  btn.classList.remove('hidden');
  const isDefault = Boolean(store.userDefaultConventionId && store.userDefaultConventionId === store.activeConventionId);
  if (isDefault) {
    btn.textContent = '★ Default';
    btn.title = 'This convention opens automatically when you sign in';
    btn.className = 'px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold transition whitespace-nowrap cursor-default';
  } else {
    btn.textContent = '☆ Set Default';
    btn.title = 'Make this convention open automatically when you sign in';
    btn.className = 'px-2.5 py-1.5 rounded-xl bg-obsidian-900 hover:bg-slate-800 border border-slate-700 hover:border-amber-500/40 text-slate-300 hover:text-amber-300 text-xs font-bold transition whitespace-nowrap';
  }
}

export function getEffectiveDefaultForUser(email, memberKey = '') {
  const emailLower = String(email || '').toLowerCase();
  const allowDoc = store.allowedUserDocs[emailLower] || {};
  let prefDoc = store.allUserPrefsByEmail[emailLower] || null;
  if (!prefDoc && memberKey) {
    const matches = Object.values(store.allUserPrefsByEmail).filter(p => p && p.memberKey === memberKey);
    if (matches.length) {
      matches.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      prefDoc = matches[0];
    }
  }
  const prefTs = prefDoc?.updatedAt || '';
  const allowTs = allowDoc?.defaultUpdatedAt || '';
  let chosen = null;
  if (prefDoc && allowTs) {
    chosen = prefTs >= allowTs ? prefDoc.defaultConventionId : allowDoc.defaultConventionId;
  } else if (prefDoc && Object.prototype.hasOwnProperty.call(prefDoc, 'defaultConventionId')) {
    chosen = prefDoc.defaultConventionId;
  } else if (Object.prototype.hasOwnProperty.call(allowDoc, 'defaultConventionId')) {
    chosen = allowDoc.defaultConventionId;
  }
  if (!chosen || !store.conventions.some(c => c.id === chosen)) return '';
  return chosen;
}

export async function adminSetUserDefaultConvention(email, memberKey, label, conId) {
  if (!store.db || !email) return;
  const emailLower = email.toLowerCase();
  const normalizedId = conId || null;
  const now = new Date().toISOString();
  const errBox = document.getElementById('inviteUsersError');
  if (errBox) errBox.classList.add('hidden');
  try {
    await setDoc(doc(store.db, 'allowedUsers', emailLower), {
      defaultConventionId: normalizedId,
      defaultUpdatedAt: now
    }, { merge: true });
    if (store.allowedUserDocs[emailLower]) {
      store.allowedUserDocs[emailLower].defaultConventionId = normalizedId;
      store.allowedUserDocs[emailLower].defaultUpdatedAt = now;
    }
    const prefEntry = store.allUserPrefsByEmail[emailLower];
    if (prefEntry?.uid) {
      await setDoc(doc(store.db, 'userPreferences', prefEntry.uid), {
        defaultConventionId: normalizedId,
        memberKey: memberKey || prefEntry.memberKey || '',
        email: emailLower,
        updatedAt: now
      }, { merge: true });
      prefEntry.defaultConventionId = normalizedId;
      prefEntry.updatedAt = now;
    }
    if (store.currentAuthUser && emailLower === (store.currentAuthUser.email || '').toLowerCase()) {
      store.userDefaultConventionId = normalizedId;
      writeLocalDefaultCon(normalizedId);
      renderConventionSelect();
    }
    const displayName = label || emailLower;
    if (normalizedId) {
      const conName = store.conventions.find(c => c.id === normalizedId)?.name || 'Convention';
      showToast(`${displayName}'s default login convention set to "${conName}".`, 'success');
    } else {
      showToast(`Cleared default login convention for ${displayName} (auto).`, 'info');
    }
  } catch (err) {
    console.warn('Could not set user default convention:', err);
    if (errBox) {
      errBox.textContent = 'Could not update default convention. Check Firestore rules.';
      errBox.classList.remove('hidden');
    }
  }
}

export function updateEditProfileButton() {
  const btn = document.getElementById('editProfileBtn');
  if (!btn) return;
  const allowed = canEditProfile(store.activeUser);
  btn.disabled = !allowed;
  btn.title = allowed
    ? 'Edit display name, short badge, and color'
    : store.currentAuthUser
      ? 'You can only edit your own profile'
      : 'Sign in to edit your profile';
  btn.classList.toggle('opacity-40', !allowed);
  btn.classList.toggle('cursor-not-allowed', !allowed);
}

export function updateDeleteConButton() {
  const btn = document.getElementById('openDeleteConBtn');
  if (!btn) return;
  if (store.conventions.length <= 1) {
    btn.disabled = true;
    btn.title = 'Cannot delete the only convention';
    return;
  }
  const allowed = canDeleteConvention(getActiveConvention());
  btn.disabled = !allowed;
  btn.title = allowed
    ? 'Delete this convention'
    : store.currentAuthUser
      ? 'Only the creator or an admin can delete this convention'
      : 'Sign in to delete a convention';
}

export async function removeMemberFromActiveConvention(memberKey) {
  if (!memberKey) return;
  const ops = [];
  if (store.db) {
    ops.push({ kind: 'delete', ref: doc(store.db, 'conventions', store.activeConventionId, 'members', memberKey) });
    ops.push({ kind: 'delete', ref: doc(store.db, 'conventions', store.activeConventionId, 'pins', memberKey) });
  }
  store.customEvents.forEach(ev => {
    if (ev && ev[memberKey]) {
      ev[memberKey] = '';
      if (store.db) {
        ops.push({
          kind: 'set',
          ref: doc(store.db, 'conventions', store.activeConventionId, 'customEvents', String(ev.id)),
          data: { [memberKey]: '' },
          options: { merge: true }
        });
      }
    }
  });
  if (store.groupPins && store.groupPins[memberKey]) {
    store.groupPins[memberKey] = [];
  }
  if (store.db && ops.length) {
    await commitFirestoreBatches(ops);
  }
  rebuildScheduleData();
  updateInterestCounters();
  updatePinnedCounters();
  renderTimeline();
  if (isInterestsDrawerOpen()) renderInterests();
  if (store.state.activeEventId) openEventDrawer(store.state.activeEventId, store.state.activeConflictSessionId);
}

export function updateAdminUI() {
  const inviteBtn = document.getElementById('openInviteUsersBtn');
  if (inviteBtn) inviteBtn.classList.toggle('hidden', !store.currentAuthUser || !isAdmin());
  const importBtn = document.getElementById('openImportCsvBtn');
  if (importBtn) importBtn.classList.toggle('hidden', !store.currentAuthUser || !isAdmin());
  updateAttendConButton();
  updateDefaultConButton();
  updateEditProfileButton();
  updateDeleteConButton();
}

export function updateAttendConButton() {
  const btn = document.getElementById('toggleAttendConBtn');
  if (!btn) return;
  if (!store.currentAuthUser) {
    btn.classList.add('hidden');
    return;
  }
  btn.classList.remove('hidden');
  const attending = isAttendingConvention(store.loggedInUserKey);
  if (attending) {
    btn.textContent = 'Leave Con';
    btn.title = 'Remove yourself from this convention';
    btn.className = 'px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold transition whitespace-nowrap';
  } else {
    btn.textContent = '+ Join Con';
    btn.title = 'Add yourself as attending this convention';
    btn.className = 'px-2.5 py-1.5 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition whitespace-nowrap';
  }
}

export function renderConAttendeesList() {
  const container = document.getElementById('conAttendeesList');
  if (!container) return;
  const keys = Object.keys(store.dynamicMembers || {});
  if (!keys.length) {
    container.innerHTML = `<div class="p-2.5 rounded-xl bg-obsidian-950 border border-slate-800 text-slate-400 text-[11px]">No one has joined this convention yet.</div>`;
    return;
  }
  container.innerHTML = keys.sort().map(k => {
    const meta = getMemberMeta(k);
    return `
      <div class="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-obsidian-950 border border-slate-800">
        <div class="flex items-center gap-2 min-w-0">
          <span class="px-1.5 py-0.5 rounded border text-[10px] font-bold ${meta.pill}">${escapeHTML(meta.short)}</span>
          <span class="truncate text-slate-200 font-medium">${escapeHTML(meta.label)}</span>
        </div>
        <button type="button" data-remove-attendee="${escapeHTML(k)}" class="text-rose-400 hover:text-rose-300 text-xs font-bold px-1.5 py-0.5 rounded hover:bg-rose-500/15 transition">Remove</button>
      </div>
    `;
  }).join('');
  container.querySelectorAll('[data-remove-attendee]').forEach(btn => {
    btn.addEventListener('click', () => {
      const memberKey = btn.dataset.removeAttendee;
      if (!store.db || !memberKey) return;
      const label = getMemberMeta(memberKey).label;
      const conName = getActiveConvention().name;
      const { interestedEvents, pinnedSessions } = getMemberConImpactCounts(memberKey);
      const impactParts = [];
      if (pinnedSessions > 0) impactParts.push(`${pinnedSessions} pinned session${pinnedSessions === 1 ? '' : 's'}`);
      if (interestedEvents > 0) impactParts.push(`${interestedEvents} event${interestedEvents === 1 ? '' : 's'} marked as interested`);
      const impactNote = impactParts.length
        ? ` Warning: ${label} currently has ${impactParts.join(' and ')} in "${conName}".`
        : '';
      openAdminConfirm(
        `Remove ${label} from ${conName}?`,
        `This will remove ${label} from "${conName}" and permanently clear their pinned itinerary and event interests for this convention only.${impactNote} Their global invite and attendance at other conventions will remain intact.`,
        'Remove from Con',
        async () => {
          try {
            await removeMemberFromActiveConvention(memberKey);
          } catch (err) {
            const errBox = document.getElementById('inviteUsersError');
            errBox.textContent = 'Could not remove attendee. Check Firestore rules.';
            errBox.classList.remove('hidden');
          }
        }
      );
    });
  });
}

export function openAdminConfirm(title, message, confirmLabel, onConfirm) {
  store.pendingAdminAction = onConfirm;
  document.getElementById('adminConfirmTitle').textContent = title;
  document.getElementById('adminConfirmMessage').textContent = message;
  document.getElementById('acceptAdminConfirmBtn').textContent = confirmLabel || 'Confirm';
  document.getElementById('adminConfirmModal').classList.remove('hidden');
}

export function closeAdminConfirm() {
  store.pendingAdminAction = null;
  document.getElementById('adminConfirmModal').classList.add('hidden');
}

export function renderInvitedUsersList() {
  const container = document.getElementById('invitedUsersList');
  if (!container) return;
  if (!store.allowedUsers.length) {
    container.innerHTML = `<div class="p-3 rounded-xl bg-obsidian-950 border border-slate-800 text-slate-400 text-[11px]">No emails invited yet. Add your email first before enabling strict Firestore rules.</div>`;
    return;
  }
  const conName = getActiveConvention().name;
  container.innerHTML = store.allowedUsers.map(email => {
    const info = store.allowedUserDocs[email] || {};
    const memberKey = info.memberKey || '';
    const linkedLabel = info.displayName || (memberKey ? getMemberMeta(memberKey).label : 'Auto');
    const isAttending = memberKey ? isAttendingConvention(memberKey) : false;
    const userIsAdmin = isUserAdminDoc(email, memberKey);
    const isSelfEmail = Boolean(store.currentAuthUser && email.toLowerCase() === (store.currentAuthUser.email || '').toLowerCase());
    const isOwnerAccount = memberKey === 'scott';
    const lockAdminToggle = isSelfEmail || isOwnerAccount;
    const adminLockTitle = isOwnerAccount
      ? 'Primary owner always has Admin privileges'
      : isSelfEmail
        ? 'You cannot remove your own Admin privileges'
        : 'Grant or revoke Admin privileges';
    const effectiveDefault = getEffectiveDefaultForUser(email, memberKey);
    const effectivePill = getEffectiveMemberPill(email, memberKey);
    const colorSwatchesHTML = BADGE_COLOR_OPTIONS.map(c => {
      const active = c.pill === effectivePill;
      return `<button type="button" data-user-color-email="${escapeHTML(email)}" data-user-color-key="${escapeHTML(memberKey)}" data-user-color-name="${escapeHTML(linkedLabel)}" data-user-color-pill="${escapeHTML(c.pill)}" title="${escapeHTML(c.label)}" aria-label="${escapeHTML(linkedLabel)}: ${escapeHTML(c.label)}" class="w-4 h-4 rounded-full transition hover:scale-110 ${active ? 'ring-2 ring-white ring-offset-1 ring-offset-obsidian-950' : 'opacity-75 hover:opacity-100'}" style="background-color:${c.hex};"></button>`;
    }).join('');
    return `
    <div class="flex flex-col gap-1.5 px-3 py-2 rounded-xl bg-obsidian-950 border border-slate-800">
      <div class="min-w-0 flex items-center justify-between gap-2">
        <div class="min-w-0 flex-1">
          <div class="truncate text-slate-200 font-medium">${escapeHTML(email)}</div>
          <div class="flex items-center gap-1.5 mt-0.5">
            <span class="px-1.5 py-0.2 rounded border text-[9px] font-bold ${effectivePill}">${escapeHTML(memberKey ? getMemberMeta(memberKey).short : linkedLabel.slice(0, 2))}</span>
            <span class="text-[10px] text-purple-300 font-semibold truncate">Linked to: ${escapeHTML(linkedLabel)}</span>
            ${userIsAdmin ? `<span class="px-1.5 py-0.2 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 text-[9px] font-bold">Admin</span>` : ''}
          </div>
        </div>
        <div class="shrink-0 flex flex-col items-end gap-1">
          ${memberKey ? `
            <label class="flex items-center gap-1.5 cursor-pointer select-none px-2 py-0.5 rounded-lg border text-[10px] font-bold transition ${isAttending ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'}">
              <input type="checkbox" class="accent-emerald-500 w-3.5 h-3.5 cursor-pointer" data-toggle-con-key="${escapeHTML(memberKey)}" data-toggle-con-name="${escapeHTML(linkedLabel)}" data-toggle-con-email="${escapeHTML(email)}" ${isAttending ? 'checked' : ''}>
              <span>Attending</span>
            </label>
          ` : ''}
          <label title="${escapeHTML(adminLockTitle)}" class="flex items-center gap-1.5 select-none px-2 py-0.5 rounded-lg border text-[10px] font-bold transition ${userIsAdmin ? 'bg-purple-500/15 border-purple-500/40 text-purple-300' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'} ${lockAdminToggle ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}">
            <input type="checkbox" class="accent-purple-500 w-3.5 h-3.5 ${lockAdminToggle ? 'cursor-not-allowed' : 'cursor-pointer'}" data-toggle-admin-email="${escapeHTML(email)}" data-toggle-admin-name="${escapeHTML(linkedLabel)}" ${userIsAdmin ? 'checked' : ''} ${lockAdminToggle ? 'disabled' : ''}>
            <span>Admin</span>
          </label>
        </div>
      </div>
      <div class="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
        <span class="text-[10px] font-semibold text-slate-400 whitespace-nowrap">Default Con:</span>
        <select data-default-con-email="${escapeHTML(email)}" data-default-con-key="${escapeHTML(memberKey)}" data-default-con-name="${escapeHTML(linkedLabel)}" class="min-w-0 flex-1 max-w-[195px] px-2 py-1 rounded-lg bg-obsidian-900 border border-slate-700 text-slate-100 text-[10px] font-semibold focus:outline-none focus:border-purple-500">
          <option value="">Auto (single con)</option>
          ${store.conventions.map(c => `<option value="${escapeHTML(c.id)}" ${c.id === effectiveDefault ? 'selected' : ''}>${escapeHTML(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
        <span class="text-[10px] font-semibold text-slate-400 whitespace-nowrap">Color:</span>
        <div class="flex flex-wrap items-center justify-end gap-1.5">${colorSwatchesHTML}</div>
      </div>
      <div class="flex items-center justify-end gap-2 pt-1 border-t border-slate-800/70">
        <button type="button" data-remove-email="${escapeHTML(email)}" class="text-amber-300 hover:text-amber-200 text-[10px] font-bold px-1.5 py-0.5 rounded hover:bg-amber-500/15 transition">Remove Invite</button>
        <button type="button" data-delete-user-email="${escapeHTML(email)}" data-delete-user-key="${escapeHTML(memberKey)}" data-delete-user-name="${escapeHTML(linkedLabel)}" class="text-rose-400 hover:text-rose-300 text-[10px] font-bold px-1.5 py-0.5 rounded hover:bg-rose-500/15 transition">Remove from App</button>
      </div>
    </div>`;
  }).join('');

  container.querySelectorAll('[data-toggle-admin-email]').forEach(chk => {
    chk.addEventListener('change', async () => {
      const email = chk.dataset.toggleAdminEmail;
      const displayName = chk.dataset.toggleAdminName || email;
      if (!store.db || !email) return;
      const emailLower = email.toLowerCase();
      const errBox = document.getElementById('inviteUsersError');
      if (errBox) errBox.classList.add('hidden');
      if (chk.checked) {
        try {
          await setDoc(doc(store.db, 'allowedUsers', emailLower), { role: 'admin' }, { merge: true });
          if (store.allowedUserDocs[emailLower]) store.allowedUserDocs[emailLower].role = 'admin';
          renderActiveUserSelect();
          showToast(`${displayName} has been granted Admin privileges.`, 'success');
        } catch (err) {
          chk.checked = false;
          if (errBox) {
            errBox.textContent = 'Could not update role. Check Firestore rules.';
            errBox.classList.remove('hidden');
          }
        }
      } else {
        chk.checked = true;
        openAdminConfirm(
          `Revoke Admin from ${displayName}?`,
          `${displayName} (${email}) will return to a standard member role and will no longer be able to manage users or edit/delete others' items.`,
          'Revoke Admin',
          async () => {
            try {
              await setDoc(doc(store.db, 'allowedUsers', emailLower), { role: 'member' }, { merge: true });
              if (store.allowedUserDocs[emailLower]) store.allowedUserDocs[emailLower].role = 'member';
              renderActiveUserSelect();
              showToast(`Revoked Admin privileges from ${displayName}.`, 'info');
            } catch (err) {
              if (errBox) {
                errBox.textContent = 'Could not update role. Check Firestore rules.';
                errBox.classList.remove('hidden');
              }
            }
          }
        );
      }
    });
  });

  container.querySelectorAll('[data-user-color-pill]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await setMemberBadgeColor(
        btn.dataset.userColorKey,
        btn.dataset.userColorPill,
        { email: btn.dataset.userColorEmail, label: btn.dataset.userColorName }
      );
    });
  });

  container.querySelectorAll('[data-default-con-email]').forEach(sel => {
    sel.addEventListener('change', async () => {
      await adminSetUserDefaultConvention(
        sel.dataset.defaultConEmail,
        sel.dataset.defaultConKey,
        sel.dataset.defaultConName,
        sel.value
      );
    });
  });

  container.querySelectorAll('[data-toggle-con-key]').forEach(chk => {
    chk.addEventListener('change', async () => {
      const memberKey = chk.dataset.toggleConKey;
      const displayName = chk.dataset.toggleConName || memberKey;
      if (!store.db || !memberKey) return;
      if (chk.checked) {
        try {
          const savedPill = store.allowedUserDocs[chk.dataset.toggleConEmail]?.badgePill;
          const payload = {
            displayName,
            shortCode: USER_META[memberKey]?.short || displayName.slice(0, 2)
          };
          if (savedPill) {
            payload.pill = savedPill;
          } else if (!USER_META[memberKey]) {
            payload.pill = pickUnusedMemberPill(memberKey);
          }
          await setDoc(doc(store.db, 'conventions', store.activeConventionId, 'members', memberKey), payload, { merge: true });
        } catch (err) {
          chk.checked = false;
          const errBox = document.getElementById('inviteUsersError');
          errBox.textContent = 'Could not add user to this convention. Check Firestore rules.';
          errBox.classList.remove('hidden');
        }
      } else {
        chk.checked = true;
        const { interestedEvents, pinnedSessions } = getMemberConImpactCounts(memberKey);
        const impactParts = [];
        if (pinnedSessions > 0) impactParts.push(`${pinnedSessions} pinned session${pinnedSessions === 1 ? '' : 's'}`);
        if (interestedEvents > 0) impactParts.push(`${interestedEvents} event${interestedEvents === 1 ? '' : 's'} marked as interested`);
        const impactNote = impactParts.length
          ? ` Warning: ${displayName} currently has ${impactParts.join(' and ')} in "${conName}".`
          : '';
        openAdminConfirm(
          `Remove ${displayName} from ${conName}?`,
          `This will remove ${displayName} from "${conName}" and permanently clear their pinned itinerary and event interests for this convention only.${impactNote} Their global invite and attendance at other conventions will remain intact.`,
          'Remove from Con',
          async () => {
            try {
              await removeMemberFromActiveConvention(memberKey);
            } catch (err) {
              const errBox = document.getElementById('inviteUsersError');
              errBox.textContent = 'Could not remove attendee. Check Firestore rules.';
              errBox.classList.remove('hidden');
            }
          }
        );
      }
    });
  });

  container.querySelectorAll('[data-remove-email]').forEach(btn => {
    btn.addEventListener('click', () => {
      const email = btn.dataset.removeEmail;
      if (!store.db || !email) return;
      openAdminConfirm(
        'Remove Invite?',
        `This will remove the invite for "${email}". They will no longer be able to sign in and access the app, but their existing attendance and pinned itineraries in conventions will be kept.`,
        'Remove Invite',
        async () => {
          try {
            await deleteDoc(doc(store.db, 'allowedUsers', email));
          } catch (err) {
            const errBox = document.getElementById('inviteUsersError');
            errBox.textContent = 'Could not remove email. Check Firestore rules.';
            errBox.classList.remove('hidden');
          }
        }
      );
    });
  });

  container.querySelectorAll('[data-delete-user-email]').forEach(btn => {
    btn.addEventListener('click', () => {
      const email = btn.dataset.deleteUserEmail;
      const memberKey = btn.dataset.deleteUserKey;
      const label = btn.dataset.deleteUserName || email;
      if (!store.db || !email) return;
      openAdminConfirm(
        `Completely Remove ${label}?`,
        `This will revoke the invite for "${email}" AND remove ${label} (including their pinned itineraries) from EVERY convention in the app. This cannot be undone.`,
        'Remove Completely',
        async () => {
          try {
            await deleteDoc(doc(store.db, 'allowedUsers', email));
            if (memberKey) {
              for (const con of store.conventions) {
                try {
                  await deleteDoc(doc(store.db, 'conventions', con.id, 'members', memberKey));
                  await deleteDoc(doc(store.db, 'conventions', con.id, 'pins', memberKey));
                } catch (e) {}
              }
            }
          } catch (err) {
            const errBox = document.getElementById('inviteUsersError');
            errBox.textContent = 'Could not completely remove user. Check Firestore rules.';
            errBox.classList.remove('hidden');
          }
        }
      );
    });
  });
}

export function renderActiveUserSelect() {
  const sel = document.getElementById('activeUserSelect');
  if (!sel) return;
  const keys = getMemberKeys();
  sel.innerHTML = keys.map(k => {
    const meta = getMemberMeta(k);
    const suffix = isMemberAdmin(k) ? ' (Admin)' : '';
    return `<option value="${escapeHTML(k)}" class="bg-obsidian-900 text-slate-100" ${k === store.activeUser ? 'selected' : ''}>${escapeHTML(meta.label)}${suffix}</option>`;
  }).join('');
  if ([...sel.options].some(o => o.value === store.activeUser)) sel.value = store.activeUser;
  renderBadgesLegend();
}

export function renderBadgesLegend() {
  const container = document.getElementById('badgesLegendContainer');
  if (!container) return;
  const keys = getMemberKeys();
  container.innerHTML = `<span class="font-semibold text-slate-300">Badges:</span>` + keys.map(k => {
    const meta = getMemberMeta(k);
    return `<span class="px-2 py-0.5 rounded-full border font-bold ${meta.pill}">${escapeHTML(meta.short)} = ${escapeHTML(meta.label)}</span>`;
  }).join('');
}

export function renderConventionSelect() {
  const sel = document.getElementById('conventionSelect');
  if (!store.conventions.length) {
    const placeholder = store.authStateResolved && !store.currentAuthUser
      ? 'Sign in to view cons'
      : 'Loading conventions...';
    sel.innerHTML = `<option value="" selected disabled>${escapeHTML(placeholder)}</option>`;
    sel.disabled = true;
  } else {
    sel.disabled = false;
    sel.innerHTML = store.conventions.map(c => {
      const isDefault = Boolean(store.currentAuthUser && store.userDefaultConventionId && c.id === store.userDefaultConventionId);
      const label = isDefault ? `${c.name} ★` : c.name;
      return `<option value="${escapeHTML(c.id)}" ${c.id === store.activeConventionId ? 'selected' : ''}>${escapeHTML(label)}</option>`;
    }).join('');
  }
  document.getElementById('openDeleteConBtn').disabled = store.conventions.length <= 1;
  updateDeleteConButton();
  updateDefaultConButton();
}

export function populateHourSelects() {
  const startSel = document.getElementById('newConStartHour');
  const endSel = document.getElementById('newConEndHour');
  const opts = Array.from({ length: 25 }, (_, h) => `<option value="${h}">${formatHourLabel(h)}</option>`).join('');
  startSel.innerHTML = opts;
  endSel.innerHTML = opts;
  startSel.value = '9';
  endSel.value = '24';
}

export function bindAdminEvents() {
  document.getElementById('conventionSelect').addEventListener('change', e => {
    store.activeConventionId = e.target.value;
    saveSessionConvention(store.activeConventionId, '');
    updateDefaultConButton();
    subscribeActiveConvention();
    rebuildScheduleData();
    renderDayTabs();
    renderTypeControls();
    renderTimeline();
  });

  document.getElementById('setDefaultConBtn').addEventListener('click', async () => {
    if (!store.currentAuthUser || !store.activeConventionId) return;
    const conName = getActiveConvention().name;
    if (store.userDefaultConventionId === store.activeConventionId) {
      showToast(`"${conName}" is already your default login convention.`, 'info');
      return;
    }
    await saveUserDefaultConvention(store.activeConventionId);
  });

  document.getElementById('toggleAttendConBtn').addEventListener('click', async () => {
    if (!store.currentAuthUser || !store.db) return;
    const attending = isAttendingConvention(store.loggedInUserKey);
    try {
      if (attending) {
        const conName = getActiveConvention().name;
        const { interestedEvents, pinnedSessions } = getMemberConImpactCounts(store.loggedInUserKey);
        const doLeave = async () => {
          try {
            await removeMemberFromActiveConvention(store.loggedInUserKey);
            showToast(`Left "${conName}".`, 'info');
          } catch (err) {
            console.warn('Leave convention error:', err);
            showToast('Could not leave convention. Check Firestore rules.', 'warn');
          }
        };
        if (interestedEvents > 0 || pinnedSessions > 0) {
          const parts = [];
          if (pinnedSessions > 0) parts.push(`${pinnedSessions} pinned session${pinnedSessions === 1 ? '' : 's'}`);
          if (interestedEvents > 0) parts.push(`${interestedEvents} event${interestedEvents === 1 ? '' : 's'} marked as interested`);
          openAdminConfirm(
            `Leave ${conName}?`,
            `Warning: You currently have ${parts.join(' and ')} in "${conName}". Leaving this convention will permanently clear your pinned itinerary and all of your event interests for this convention.`,
            'Leave Convention',
            doLeave
          );
        } else {
          await doLeave();
        }
      } else {
        const finalName = store.currentAuthDisplayName || (USER_META[store.loggedInUserKey]?.label) || (store.currentAuthUser.displayName || 'Guest').split(' ')[0];
        let savedPill = null;
        const emailLower = (store.currentAuthUser.email || '').toLowerCase();
        if (emailLower) {
          try {
            const allowSnap = await getDoc(doc(store.db, 'allowedUsers', emailLower));
            if (allowSnap.exists()) savedPill = allowSnap.data()?.badgePill || null;
          } catch (e) {}
        }
        const payload = {
          displayName: finalName,
          shortCode: USER_META[store.loggedInUserKey]?.short || finalName.slice(0, 2),
          uid: store.currentAuthUser.uid
        };
        if (savedPill) {
          payload.pill = savedPill;
        } else if (!USER_META[store.loggedInUserKey]) {
          payload.pill = pickUnusedMemberPill(store.loggedInUserKey);
        }
        await setDoc(doc(store.db, 'conventions', store.activeConventionId, 'members', store.loggedInUserKey), payload, { merge: true });
        const hasValidDefault = Boolean(store.userDefaultConventionId && store.conventions.some(c => c.id === store.userDefaultConventionId));
        if (!hasValidDefault) {
          const attendingIds = await getUserAttendingConventionIds();
          if (attendingIds.length === 1 && attendingIds[0] === store.activeConventionId) {
            await saveUserDefaultConvention(store.activeConventionId, { silent: true });
          }
        }
      }
    } catch (err) {
      console.warn('Toggle attend error:', err);
    }
  });

  document.getElementById('activeUserSelect').addEventListener('change', e => {
    store.activeUser = e.target.value;
    updateEditProfileButton();
    updatePinnedCounters();
    renderTimeline();
  });

  document.getElementById('authActionBtn').addEventListener('click', async () => {
    if (!store.auth) return;
    if (store.currentAuthUser) {
      saveSessionConvention(null, '');
      await signOut(store.auth);
    } else {
      try { await signInWithPopup(store.auth, new GoogleAuthProvider()); } catch (err) { console.warn('Sign in error:', err); }
    }
  });

  document.getElementById('editProfileBtn').addEventListener('click', () => {
    if (!canEditProfile(store.activeUser)) return;
    const meta = getMemberMeta(store.activeUser);
    document.getElementById('profileDisplayName').value = meta.label;
    document.getElementById('profileShortCode').value = meta.short;
    store.selectedProfilePill = meta.pill || BADGE_COLOR_OPTIONS[0].pill;
    renderProfileColorSwatches();
    updateProfileBadgePreview();
    document.getElementById('profileModal').classList.remove('hidden');
  });
  document.getElementById('profileDisplayName').addEventListener('input', updateProfileBadgePreview);
  document.getElementById('profileShortCode').addEventListener('input', updateProfileBadgePreview);
  const closeProfile = () => document.getElementById('profileModal').classList.add('hidden');
  document.getElementById('closeProfileModalBtn').addEventListener('click', closeProfile);
  document.getElementById('cancelProfileBtn').addEventListener('click', closeProfile);
  document.getElementById('profileForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (!canEditProfile(store.activeUser)) return;
    const displayName = document.getElementById('profileDisplayName').value.trim();
    const shortCode = document.getElementById('profileShortCode').value.trim();
    if (!displayName) return;
    const pill = store.selectedProfilePill;
    if (store.dynamicMembers[store.activeUser]) {
      store.dynamicMembers[store.activeUser] = { ...store.dynamicMembers[store.activeUser], displayName, shortCode, pill };
    }
    if (store.db) {
      try {
        await setDoc(doc(store.db, 'conventions', store.activeConventionId, 'members', store.activeUser), { displayName, shortCode, pill }, { merge: true });
        const matchedEmail = (store.activeUser === store.loggedInUserKey && store.currentAuthUser?.email)
          ? store.currentAuthUser.email.toLowerCase()
          : (Object.keys(store.allowedUserDocs || {}).find(em => store.allowedUserDocs[em]?.memberKey === store.activeUser) || null);
        await setMemberBadgeColor(store.activeUser, pill, { email: matchedEmail, label: displayName, silent: true });
        showToast(`Saved profile for ${displayName}.`, 'success');
      } catch (err) {
        console.warn(err);
        showToast('Could not save profile. Check Firestore rules.', 'warn');
      }
    }
    closeProfile();
  });

  // Admin Action Confirmation Modal
  document.getElementById('cancelAdminConfirmBtn').addEventListener('click', closeAdminConfirm);
  document.getElementById('acceptAdminConfirmBtn').addEventListener('click', async () => {
    const fn = store.pendingAdminAction;
    closeAdminConfirm();
    if (typeof fn === 'function') await fn();
  });

  // Add Convention Modal
  document.querySelectorAll('[data-open-picker]').forEach(btn => {
    btn.addEventListener('click', () => openNativePicker(document.getElementById(btn.dataset.openPicker)));
  });
  document.getElementById('openAddConBtn').addEventListener('click', () => {
    document.getElementById('addConForm').reset();
    document.getElementById('newConStartHour').value = '9';
    document.getElementById('newConEndHour').value = '24';
    document.getElementById('addConError').classList.add('hidden');
    document.getElementById('addConModal').classList.remove('hidden');
  });
  const closeAddCon = () => document.getElementById('addConModal').classList.add('hidden');
  document.getElementById('closeAddConModalBtn').addEventListener('click', closeAddCon);
  document.getElementById('cancelAddConBtn').addEventListener('click', closeAddCon);
  document.getElementById('addConForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errBox = document.getElementById('addConError');
    errBox.classList.add('hidden');
    const name = document.getElementById('newConName').value.trim();
    const startDate = document.getElementById('newConStartDate').value;
    const endDate = document.getElementById('newConEndDate').value;
    const startHour = parseInt(document.getElementById('newConStartHour').value, 10);
    const endHour = parseInt(document.getElementById('newConEndHour').value, 10);
    if (endHour <= startHour) {
      errBox.textContent = 'End hour must be after start hour.';
      errBox.classList.remove('hidden');
      return;
    }
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString().slice(-4);
    const con = {
      id, name, startDate, endDate,
      days: getDaysFromDates(startDate, endDate),
      startHour, endHour,
      createdBy: store.currentAuthUser?.uid || '',
      createdByEmail: (store.currentAuthUser?.email || '').toLowerCase(),
      createdByKey: store.loggedInUserKey
    };
    store.conventions.push(con);
    store.activeConventionId = id;
    saveSessionConvention(store.activeConventionId, '');
    if (store.db) {
      try { await setDoc(doc(store.db, 'conventions', id), con); } catch (err) { console.warn(err); }
    }
    closeAddCon();
    renderConventionSelect();
    subscribeActiveConvention();
    rebuildScheduleData();
    renderDayTabs();
    renderTypeControls();
    renderTimeline();
  });

  // Delete Convention Modal
  document.getElementById('openDeleteConBtn').addEventListener('click', () => {
    if (store.conventions.length <= 1) return;
    const con = getActiveConvention();
    if (!canDeleteConvention(con)) {
      showToast('Only the creator or an admin can delete this convention.', 'warn');
      return;
    }
    const { interestedEvents, pinnedSessions } = getActiveConImpactCounts();
    document.getElementById('deleteConMessage').textContent = `This will permanently delete "${con.name}", all its events, and all pinned itineraries.`;
    const warnBox = document.getElementById('deleteConWarningBox');
    const warnText = document.getElementById('deleteConWarningText');
    const ackChk = document.getElementById('deleteConAckChk');
    const confirmBtn = document.getElementById('confirmDeleteConBtn');
    if (interestedEvents > 0 || pinnedSessions > 0) {
      const parts = [];
      if (interestedEvents > 0) parts.push(`${interestedEvents} event${interestedEvents === 1 ? '' : 's'} with marked user interest`);
      if (pinnedSessions > 0) parts.push(`${pinnedSessions} pinned session${pinnedSessions === 1 ? '' : 's'}`);
      warnText.textContent = `Warning: This convention currently has ${parts.join(' and ')}.`;
      warnBox.classList.remove('hidden');
      ackChk.checked = false;
      confirmBtn.disabled = true;
      confirmBtn.classList.add('opacity-40', 'cursor-not-allowed');
    } else {
      warnBox.classList.add('hidden');
      ackChk.checked = true;
      confirmBtn.disabled = false;
      confirmBtn.classList.remove('opacity-40', 'cursor-not-allowed');
    }
    document.getElementById('deleteConModal').classList.remove('hidden');
  });
  document.getElementById('deleteConAckChk')?.addEventListener('change', e => {
    const confirmBtn = document.getElementById('confirmDeleteConBtn');
    const ok = Boolean(e.target.checked);
    confirmBtn.disabled = !ok;
    confirmBtn.classList.toggle('opacity-40', !ok);
    confirmBtn.classList.toggle('cursor-not-allowed', !ok);
  });
  document.getElementById('cancelDeleteConBtn').addEventListener('click', () => document.getElementById('deleteConModal').classList.add('hidden'));
  document.getElementById('confirmDeleteConBtn').addEventListener('click', async () => {
    const con = getActiveConvention();
    if (!canDeleteConvention(con)) {
      document.getElementById('deleteConModal').classList.add('hidden');
      showToast('Only the creator or an admin can delete this convention.', 'warn');
      return;
    }
    const delId = store.activeConventionId;
    if (store.db) {
      try {
        const ops = [];
        const evSnap = await getDocs(collection(store.db, 'conventions', delId, 'customEvents'));
        evSnap.docs.forEach(d => ops.push({ kind: 'delete', ref: d.ref }));
        const pinSnap = await getDocs(collection(store.db, 'conventions', delId, 'pins'));
        pinSnap.docs.forEach(d => ops.push({ kind: 'delete', ref: d.ref }));
        const memSnap = await getDocs(collection(store.db, 'conventions', delId, 'members'));
        memSnap.docs.forEach(d => ops.push({ kind: 'delete', ref: d.ref }));
        ops.push({ kind: 'delete', ref: doc(store.db, 'conventions', delId) });
        await commitFirestoreBatches(ops);
      } catch (err) { console.warn(err); }
    }
    store.conventions = store.conventions.filter(c => c.id !== delId);
    if (store.userDefaultConventionId === delId) {
      await clearUserDefaultConvention();
      const attendingIds = await getUserAttendingConventionIds();
      if (attendingIds.length === 1) {
        await saveUserDefaultConvention(attendingIds[0], { silent: true });
      }
    }
    store.activeConventionId = (store.userDefaultConventionId && store.conventions.some(c => c.id === store.userDefaultConventionId))
      ? store.userDefaultConventionId
      : (store.conventions[0]?.id || DEFAULT_CAPTAINCON.id);
    saveSessionConvention(store.activeConventionId, '');
    document.getElementById('deleteConModal').classList.add('hidden');
    renderConventionSelect();
    subscribeActiveConvention();
    rebuildScheduleData();
    renderDayTabs();
    renderTypeControls();
    renderTimeline();
  });

  // Invite Users Modal (Admin Only)
  const closeInviteModal = () => document.getElementById('inviteUsersModal').classList.add('hidden');
  document.getElementById('inviteMemberKeySelect')?.addEventListener('change', e => {
    document.getElementById('inviteCustomNameInput')?.classList.toggle('hidden', e.target.value !== '__NEW__');
  });
  document.getElementById('openInviteUsersBtn')?.addEventListener('click', () => {
    document.getElementById('inviteUsersError').classList.add('hidden');
    renderConAttendeesList();
    renderInvitedUsersList();
    document.getElementById('inviteUsersModal').classList.remove('hidden');
  });
  document.getElementById('closeInviteUsersModalBtn')?.addEventListener('click', closeInviteModal);
  document.getElementById('doneInviteUsersBtn')?.addEventListener('click', closeInviteModal);
  document.getElementById('inviteUserForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const errBox = document.getElementById('inviteUsersError');
    errBox.classList.add('hidden');
    const email = document.getElementById('inviteEmailInput').value.trim().toLowerCase();
    const keySel = document.getElementById('inviteMemberKeySelect').value;
    const customName = document.getElementById('inviteCustomNameInput').value.trim();
    if (!email || !store.db) return;
    let memberKey = keySel;
    let displayName = getMemberMeta(keySel).label;
    if (keySel === '__NEW__') {
      if (!customName) {
        errBox.textContent = 'Please enter a display name for the new member.';
        errBox.classList.remove('hidden');
        return;
      }
      memberKey = customName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `member-${Date.now()}`;
      displayName = customName;
    }
    try {
      await setDoc(doc(store.db, 'allowedUsers', email), {
        email,
        memberKey,
        displayName,
        role: memberKey === 'scott' ? 'admin' : 'member',
        addedBy: store.currentAuthUser?.email || 'admin',
        addedAt: new Date().toISOString()
      });
      if (keySel === '__NEW__') {
        await setDoc(doc(store.db, 'conventions', store.activeConventionId, 'members', memberKey), {
          displayName,
          shortCode: displayName.slice(0, 2),
          pill: pickUnusedMemberPill(memberKey)
        }, { merge: true });
      }
      document.getElementById('inviteEmailInput').value = '';
      document.getElementById('inviteCustomNameInput').value = '';
      document.getElementById('inviteCustomNameInput').classList.add('hidden');
      document.getElementById('inviteMemberKeySelect').value = 'sean';
    } catch (err) {
      errBox.textContent = 'Could not add invite. Check Firestore rules.';
      errBox.classList.remove('hidden');
    }
  });
}
