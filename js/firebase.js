import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  enableNetwork, disableNetwork,
  doc, setDoc, deleteDoc, collection, onSnapshot, getDocs, getDoc, writeBatch
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

import { firebaseConfig, DEFAULT_CAPTAINCON, USERS, RAW_EVENTS } from './config.js';
import {
  store,
  isAdmin,
  showToast,
  updateThemeToggleButtons,
  readLocalDefaultCon,
  writeLocalDefaultCon,
  saveSessionConvention,
  readSessionConvention,
  rebuildScheduleData
} from './state.js';
import {
  renderConventionSelect,
  renderActiveUserSelect,
  renderConAttendeesList,
  renderInvitedUsersList,
  updateAttendConButton,
  updateAdminUI
} from './admin.js';
import {
  renderDayTabs,
  renderTypeControls,
  renderTimeline,
  updatePinnedCounters,
  updateInterestCounters
} from './timeline.js';
import {
  openEventDrawer,
  closeEventDrawer,
  closeInterestsDrawer,
  isInterestsDrawerOpen,
  renderInterests,
  closeHelpDrawer,
  isHelpDrawerOpen,
  renderHelpContent
} from './drawers.js';

export {
  doc,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  getDoc,
  GoogleAuthProvider,
  signInWithPopup,
  signOut
};

export function applyTheme(mode, { persistLocal = true, saveCloud = false } = {}) {
  const theme = mode === 'light' ? 'light' : 'dark';
  document.documentElement.classList.toggle('light', theme === 'light');
  document.documentElement.classList.toggle('dark', theme !== 'light');
  const themeMeta = document.getElementById('themeColorMeta');
  if (themeMeta) themeMeta.setAttribute('content', theme === 'light' ? '#f8fafc' : '#090b10');
  if (persistLocal) {
    try { localStorage.setItem('convPlanner_theme', theme); } catch (e) {}
  }
  updateThemeToggleButtons();
  if (saveCloud && store.db && store.currentAuthUser) {
    setDoc(doc(store.db, 'userPreferences', store.currentAuthUser.uid), {
      theme,
      memberKey: store.loggedInUserKey,
      email: (store.currentAuthUser.email || '').toLowerCase(),
      themeUpdatedAt: new Date().toISOString()
    }, { merge: true }).catch(err => console.warn('Could not save theme preference:', err));
  }
}

export async function commitFirestoreBatches(ops, onProgress = null) {
  if (!store.db || !ops.length) return;
  const CHUNK = 400;
  const total = ops.length;
  let done = 0;
  for (let i = 0; i < total; i += CHUNK) {
    const slice = ops.slice(i, i + CHUNK);
    const batch = writeBatch(store.db);
    slice.forEach(op => {
      if (op.kind === 'delete') {
        batch.delete(op.ref);
      } else {
        batch.set(op.ref, op.data, op.options || {});
      }
    });
    await batch.commit();
    done += slice.length;
    if (typeof onProgress === 'function') onProgress(done, total);
  }
}

export async function loadUserDefaultConvention() {
  if (!store.currentAuthUser) {
    store.userDefaultConventionId = null;
    store.userDefaultPrefLoaded = true;
    return null;
  }
  let prefDoc = null;
  let allowDoc = null;
  if (store.db) {
    const emailLower = (store.currentAuthUser.email || '').toLowerCase();
    await Promise.all([
      getDoc(doc(store.db, 'userPreferences', store.currentAuthUser.uid))
        .then(snap => { if (snap.exists()) prefDoc = snap.data() || null; })
        .catch(err => console.warn('Could not read userPreferences (using local fallback):', err)),
      emailLower
        ? getDoc(doc(store.db, 'allowedUsers', emailLower))
            .then(snap => { if (snap.exists()) allowDoc = snap.data() || null; })
            .catch(err => console.warn('Could not read allowedUsers default:', err))
        : Promise.resolve()
    ]);
  }
  if (prefDoc && (prefDoc.theme === 'light' || prefDoc.theme === 'dark')) {
    applyTheme(prefDoc.theme, { persistLocal: true, saveCloud: false });
  }
  const hasPrefKey = Boolean(prefDoc && Object.prototype.hasOwnProperty.call(prefDoc, 'defaultConventionId'));
  const hasAllowKey = Boolean(allowDoc && Object.prototype.hasOwnProperty.call(allowDoc, 'defaultConventionId'));
  let found = null;
  let resolvedFromCloud = false;
  if (hasPrefKey && hasAllowKey) {
    const prefTs = prefDoc.updatedAt || '';
    const allowTs = allowDoc.defaultUpdatedAt || '';
    found = prefTs >= allowTs ? prefDoc.defaultConventionId : allowDoc.defaultConventionId;
    resolvedFromCloud = true;
  } else if (hasPrefKey) {
    found = prefDoc.defaultConventionId;
    resolvedFromCloud = true;
  } else if (hasAllowKey) {
    found = allowDoc.defaultConventionId;
    resolvedFromCloud = true;
  }
  if (resolvedFromCloud) {
    found = found ? String(found) : null;
    writeLocalDefaultCon(found);
  } else {
    found = readLocalDefaultCon();
  }
  store.userDefaultConventionId = found;
  store.userDefaultPrefLoaded = true;
  return found;
}

export async function saveUserDefaultConvention(conId, { silent = false } = {}) {
  if (!store.currentAuthUser || !conId) return;
  store.userDefaultConventionId = conId;
  writeLocalDefaultCon(conId);
  renderConventionSelect();
  const conName = store.conventions.find(c => c.id === conId)?.name || 'Convention';
  if (!store.db) {
    if (!silent) showToast(`"${conName}" set as your default login convention.`, 'success');
    return;
  }
  try {
    await setDoc(doc(store.db, 'userPreferences', store.currentAuthUser.uid), {
      defaultConventionId: conId,
      memberKey: store.loggedInUserKey,
      email: (store.currentAuthUser.email || '').toLowerCase(),
      updatedAt: new Date().toISOString()
    }, { merge: true });
    if (!silent) showToast(`"${conName}" set as your default login convention.`, 'success');
  } catch (err) {
    console.warn('Could not save userPreferences to Firestore (saved locally):', err);
    if (!silent) showToast(`"${conName}" saved on this device. Add Firestore rule for userPreferences to sync across devices.`, 'warn');
  }
}

export async function clearUserDefaultConvention() {
  store.userDefaultConventionId = null;
  writeLocalDefaultCon(null);
  if (store.db && store.currentAuthUser) {
    try {
      await setDoc(doc(store.db, 'userPreferences', store.currentAuthUser.uid), {
        defaultConventionId: null,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    } catch (err) {
      console.warn('Could not clear userPreferences in Firestore:', err);
    }
  }
  renderConventionSelect();
}

export async function getUserAttendingConventionIds() {
  if (!store.db || !store.loggedInUserKey || !store.conventions.length) return [];
  const checks = await Promise.all(
    store.conventions.map(async c => {
      try {
        const snap = await getDoc(doc(store.db, 'conventions', c.id, 'members', store.loggedInUserKey));
        return snap.exists() ? c.id : null;
      } catch (err) {
        return null;
      }
    })
  );
  return checks.filter(Boolean);
}

export async function resolveInitialConventionAfterLogin() {
  if (!store.currentAuthUser || store.hasResolvedInitialCon || store.resolvingInitialCon || !store.conventions.length) return;
  store.resolvingInitialCon = true;
  const resolvingForUid = store.currentAuthUser.uid;
  let restoredSessionDay = null;
  try {
    if (!store.userDefaultPrefLoaded) {
      await loadUserDefaultConvention();
    }
    const attendingIds = await getUserAttendingConventionIds();
    if (!store.currentAuthUser || store.currentAuthUser.uid !== resolvingForUid) return;

    const sessionSaved = readSessionConvention();
    let targetId = null;
    if (sessionSaved.conId && store.conventions.some(c => c.id === sessionSaved.conId)) {
      targetId = sessionSaved.conId;
      restoredSessionDay = sessionSaved.day;
    } else if (store.userDefaultConventionId && store.conventions.some(c => c.id === store.userDefaultConventionId)) {
      targetId = store.userDefaultConventionId;
    } else if (attendingIds.length === 1) {
      targetId = attendingIds[0];
      await saveUserDefaultConvention(targetId, { silent: true });
    } else if (attendingIds.length > 1) {
      targetId = attendingIds[0];
    } else {
      targetId = store.conventions.some(c => c.id === store.activeConventionId)
        ? store.activeConventionId
        : store.conventions[0].id;
    }

    store.activeConventionId = targetId;
    saveSessionConvention(store.activeConventionId);
    store.hasResolvedInitialCon = true;
  } catch (err) {
    console.warn('Initial convention resolution error:', err);
    store.hasResolvedInitialCon = true;
    if (!store.conventions.some(c => c.id === store.activeConventionId)) {
      store.activeConventionId = store.conventions[0].id;
    }
  } finally {
    store.resolvingInitialCon = false;
  }

  if (!store.currentAuthUser || store.currentAuthUser.uid !== resolvingForUid) return;
  renderConventionSelect();
  subscribeActiveConvention();
  rebuildScheduleData();
  if (restoredSessionDay && store.DAYS.includes(restoredSessionDay)) {
    store.state.day = restoredSessionDay;
  }
  renderDayTabs();
  renderTypeControls();
  renderTimeline();
  document.getElementById('syncDot').className = 'w-1.5 h-1.5 rounded-full bg-emerald-400';
  document.getElementById('syncLabel').textContent = 'Live Cloud Sync';
}

export function subscribeAllowedUsers() {
  if (!store.db || !isAdmin()) return;
  if (store.unsubAllowedUsers) store.unsubAllowedUsers();
  if (store.unsubUserPrefs) store.unsubUserPrefs();
  store.unsubAllowedUsers = onSnapshot(
    collection(store.db, 'allowedUsers'),
    snap => {
      const list = [];
      const docs = {};
      snap.forEach(d => {
        list.push(d.id);
        docs[d.id] = d.data() || {};
      });
      store.allowedUsers = list.sort();
      store.allowedUserDocs = docs;
      renderInvitedUsersList();
      renderActiveUserSelect();
    },
    err => console.warn('allowedUsers sync error:', err)
  );
  store.unsubUserPrefs = onSnapshot(
    collection(store.db, 'userPreferences'),
    snap => {
      const next = {};
      snap.forEach(d => {
        const data = d.data() || {};
        const emailLower = String(data.email || '').toLowerCase();
        if (!emailLower) return;
        const existing = next[emailLower];
        if (!existing || String(data.updatedAt || '') >= String(existing.updatedAt || '')) {
          next[emailLower] = { uid: d.id, ...data };
        }
      });
      store.allUserPrefsByEmail = next;
      renderInvitedUsersList();
    },
    err => console.warn('userPreferences list sync error:', err)
  );
}

export function subscribeActiveConvention() {
  if (!store.db || !store.activeConventionId) return;
  if (store.unsubCustomEvents) store.unsubCustomEvents();
  if (store.unsubPins) store.unsubPins();
  if (store.unsubMembers) store.unsubMembers();
  store.isLoadingEvents = true;

  store.unsubCustomEvents = onSnapshot(
    collection(store.db, 'conventions', store.activeConventionId, 'customEvents'),
    async snap => {
      if (snap.empty && !snap.metadata.fromCache && store.activeConventionId === 'captaincon-2027') {
        for (const ev of RAW_EVENTS) {
          try { await setDoc(doc(store.db, 'conventions', 'captaincon-2027', 'customEvents', ev.id), ev); } catch (e) {}
        }
        return;
      }
      if (!snap.empty || !snap.metadata.fromCache) {
        store.isLoadingEvents = false;
      }
      const list = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      store.customEvents = list;
      rebuildScheduleData();
      updateInterestCounters();
      renderTypeControls();
      renderTimeline();
      if (isInterestsDrawerOpen()) renderInterests();
    },
    err => {
      console.warn('Events sync error:', err);
      store.isLoadingEvents = false;
      renderTimeline();
    }
  );

  store.unsubPins = onSnapshot(
    collection(store.db, 'conventions', store.activeConventionId, 'pins'),
    snap => {
      const next = { scott: [], sean: [], laura: [], dave: [] };
      snap.forEach(d => {
        const data = d.data();
        next[d.id] = Array.isArray(data?.sessions) ? data.sessions : [];
      });
      store.groupPins = next;
      updatePinnedCounters();
      renderTimeline();
    }
  );

  store.unsubMembers = onSnapshot(
    collection(store.db, 'conventions', store.activeConventionId, 'members'),
    snap => {
      const next = {};
      snap.forEach(d => { next[d.id] = d.data(); });
      store.dynamicMembers = next;
      updateAttendConButton();
      renderConAttendeesList();
      renderActiveUserSelect();
      renderTimeline();
      if (store.state.activeEventId) {
        openEventDrawer(store.state.activeEventId, store.state.activeConflictSessionId);
      }
    }
  );
}

export function unsubscribeAll() {
  if (store.unsubConventions) { store.unsubConventions(); store.unsubConventions = null; }
  if (store.unsubCustomEvents) { store.unsubCustomEvents(); store.unsubCustomEvents = null; }
  if (store.unsubPins) { store.unsubPins(); store.unsubPins = null; }
  if (store.unsubMembers) { store.unsubMembers(); store.unsubMembers = null; }
  if (store.unsubAllowedUsers) { store.unsubAllowedUsers(); store.unsubAllowedUsers = null; }
  if (store.unsubMyAllowedUser) { store.unsubMyAllowedUser(); store.unsubMyAllowedUser = null; }
  if (store.unsubUserPrefs) { store.unsubUserPrefs(); store.unsubUserPrefs = null; }
}

export function setSyncStatus(mode, label) {
  const dot = document.getElementById('syncDot');
  const text = document.getElementById('syncLabel');
  if (dot) {
    const colors = {
      live: 'bg-emerald-400',
      cached: 'bg-amber-400',
      reconnecting: 'bg-amber-400 animate-pulse',
      offline: 'bg-rose-400',
      signedOut: 'bg-slate-500'
    };
    dot.className = `w-1.5 h-1.5 rounded-full ${colors[mode] || colors.cached}`;
  }
  if (text) text.textContent = label;
}

export async function reconnectCloudSync({ manual = false } = {}) {
  if (!store.db || !store.currentAuthUser || store.isReconnecting) {
    if (manual && !store.currentAuthUser) showToast('Sign in to sync with cloud.', 'info');
    return;
  }
  store.isReconnecting = true;
  const btn = document.getElementById('manualRefreshBtn');
  if (btn) btn.classList.add('animate-spin');
  setSyncStatus('reconnecting', 'Refreshing...');
  try {
    await disableNetwork(store.db);
    await enableNetwork(store.db);
    subscribeConventions();
    subscribeActiveConvention();
    if (isAdmin()) subscribeAllowedUsers();
    if (manual) showToast('Refreshed cloud sync.', 'success');
  } catch (err) {
    console.warn('Reconnect sync error:', err);
    setSyncStatus('offline', 'Offline');
    if (manual) showToast('Could not reconnect right now.', 'warn');
  } finally {
    store.isReconnecting = false;
    if (btn) btn.classList.remove('animate-spin');
  }
}

export function subscribeConventions() {
  if (!store.db) return;
  if (store.unsubConventions) store.unsubConventions();
  store.unsubConventions = onSnapshot(
    collection(store.db, 'conventions'),
    { includeMetadataChanges: true },
    async snap => {
      if (snap.empty && !snap.metadata.fromCache) {
        try { await setDoc(doc(store.db, 'conventions', DEFAULT_CAPTAINCON.id), DEFAULT_CAPTAINCON); } catch (e) {}
        store.conventions = [DEFAULT_CAPTAINCON];
      } else if (!snap.empty) {
        const list = [];
        snap.forEach(d => list.push({ id: d.id, ...d.data() }));
        store.conventions = list;
      } else {
        return;
      }
      if (store.currentAuthUser && !store.hasResolvedInitialCon) {
        if (!store.resolvingInitialCon) {
          await resolveInitialConventionAfterLogin();
        }
        return;
      }
      if (snap.docChanges().length > 0 || !store.conventions.some(c => c.id === store.activeConventionId)) {
        if (!store.conventions.some(c => c.id === store.activeConventionId)) {
          store.activeConventionId = (store.userDefaultConventionId && store.conventions.some(c => c.id === store.userDefaultConventionId))
            ? store.userDefaultConventionId
            : store.conventions[0].id;
          subscribeActiveConvention();
        }
        renderConventionSelect();
        renderInvitedUsersList();
        rebuildScheduleData();
        renderDayTabs();
        renderTypeControls();
        renderTimeline();
      }
      if (snap.metadata.fromCache) {
        setSyncStatus('cached', 'Cached (Syncing...)');
      } else {
        setSyncStatus('live', 'Live Cloud Sync');
      }
    },
    err => {
      console.warn('Conventions sync error:', err);
      setSyncStatus('offline', 'Offline');
    }
  );
}

export function clearAllData() {
  store.allowedUsers = [];
  store.allowedUserDocs = {};
  store.allUserPrefsByEmail = {};
  store.conventions = [];
  store.activeConventionId = '';
  store.lastBuiltConventionId = null;
  store.userDefaultConventionId = null;
  store.userDefaultPrefLoaded = false;
  store.hasResolvedInitialCon = false;
  store.resolvingInitialCon = false;
  store.customEvents = [];
  store.isLoadingEvents = false;
  store.groupPins = { scott: [], sean: [], laura: [], dave: [] };
  store.dynamicMembers = {};
  closeEventDrawer();
  closeInterestsDrawer();
  closeHelpDrawer();
  renderConventionSelect();
  rebuildScheduleData();
  renderDayTabs();
  renderTypeControls();
  updatePinnedCounters();
  renderTimeline();
  document.getElementById('syncDot').className = 'w-1.5 h-1.5 rounded-full bg-slate-500';
  document.getElementById('syncLabel').textContent = 'Signed out';
}

export function initFirebase() {
  try {
    store.app = initializeApp(firebaseConfig);
    try {
      store.db = initializeFirestore(store.app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        experimentalAutoDetectLongPolling: true
      });
    } catch (cacheErr) {
      console.warn('Persistent cache unavailable, using memory cache:', cacheErr);
      store.db = initializeFirestore(store.app, { experimentalAutoDetectLongPolling: true });
    }
    store.auth = getAuth(store.app);

    onAuthStateChanged(store.auth, async user => {
      store.authStateResolved = true;
      store.currentAuthUser = user;
      const btn = document.getElementById('authActionBtn');
      if (user) {
        btn.textContent = 'Sign out';
        let matchedKey = null;
        let matchedName = null;
        let matchedRole = '';
        const emailLower = (user.email || '').toLowerCase();
        if (store.db && emailLower) {
          try {
            const allowSnap = await getDoc(doc(store.db, 'allowedUsers', emailLower));
            if (allowSnap.exists()) {
              const data = allowSnap.data() || {};
              if (data.memberKey) matchedKey = data.memberKey;
              if (data.displayName) matchedName = data.displayName;
              if (data.role) matchedRole = data.role;
            }
          } catch (e) {}
        }
        const first = (user.displayName || 'Guest').split(' ')[0].toLowerCase();
        if (matchedKey) store.loggedInUserKey = matchedKey;
        else if (USERS.includes(first)) store.loggedInUserKey = first;
        else store.loggedInUserKey = user.uid;
        store.currentUserRole = matchedRole || (store.loggedInUserKey === 'scott' ? 'admin' : 'member');
        store.currentAuthDisplayName = matchedName || (user.displayName || 'Guest').split(' ')[0];
        store.activeUser = store.loggedInUserKey;
        store.userDefaultConventionId = null;
        store.userDefaultPrefLoaded = false;
        store.hasResolvedInitialCon = false;
        store.resolvingInitialCon = false;
        renderActiveUserSelect();
        subscribeConventions();
        subscribeAllowedUsers();
        if (store.db && emailLower) {
          if (store.unsubMyAllowedUser) store.unsubMyAllowedUser();
          store.unsubMyAllowedUser = onSnapshot(
            doc(store.db, 'allowedUsers', emailLower),
            snap => {
              const data = snap.exists() ? (snap.data() || {}) : {};
              const nextRole = data.role || (store.loggedInUserKey === 'scott' ? 'admin' : 'member');
              if (nextRole !== store.currentUserRole) {
                const prevAdmin = isAdmin();
                store.currentUserRole = nextRole;
                const nowAdmin = isAdmin();
                updateAdminUI();
                if (nowAdmin && !prevAdmin) {
                  subscribeAllowedUsers();
                } else if (!nowAdmin && prevAdmin) {
                  if (store.unsubAllowedUsers) { store.unsubAllowedUsers(); store.unsubAllowedUsers = null; }
                  if (store.unsubUserPrefs) { store.unsubUserPrefs(); store.unsubUserPrefs = null; }
                  store.allowedUsers = [];
                  store.allowedUserDocs = {};
                  store.allUserPrefsByEmail = {};
                  document.getElementById('inviteUsersModal')?.classList.add('hidden');
                }
                renderActiveUserSelect();
                if (isInterestsDrawerOpen()) renderInterests();
                if (isHelpDrawerOpen()) renderHelpContent();
                if (store.state.activeEventId) openEventDrawer(store.state.activeEventId, store.state.activeConflictSessionId);
                renderTimeline();
              }
            },
            err => console.warn('My role sync error:', err)
          );
        }
      } else {
        btn.textContent = 'Sign in';
        store.allowedUsers = [];
        store.currentUserRole = '';
        store.currentAuthDisplayName = '';
        unsubscribeAll();
        clearAllData();
      }
      updateAdminUI();
      updatePinnedCounters();
      renderTimeline();
    });
  } catch (err) {
    console.warn('Firebase init error:', err);
  }
}
