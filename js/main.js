import {
  store,
  getCurrentTheme,
  updateThemeToggleButtons,
  isCompactViewport,
  updateTimelineHeaderOffset,
  applyHeaderState,
  updateFocusedOnlyButton,
  rebuildScheduleData
} from './state.js';
import { applyTheme, reconnectCloudSync, initFirebase } from './firebase.js';
import {
  updateEditProfileButton,
  populateHourSelects,
  renderConventionSelect,
  renderBadgesLegend,
  bindAdminEvents
} from './admin.js';
import { renderDayTabs, renderTypeControls, renderTimeline, hideTooltip } from './timeline.js';
import { bindDrawerEvents } from './drawers.js';
import { bindEventModalEvents } from './event-modal.js';
import { bindCsvImportEvents } from './csv-import.js';

function bindCoreEvents() {
  const handleThemeToggle = () => {
    const next = getCurrentTheme() === 'light' ? 'dark' : 'light';
    applyTheme(next, { persistLocal: true, saveCloud: true });
  };
  document.getElementById('themeToggleBtn')?.addEventListener('click', handleThemeToggle);
  document.getElementById('themeToggleCompactBtn')?.addEventListener('click', handleThemeToggle);

  document.getElementById('manualRefreshBtn')?.addEventListener('click', () => {
    reconnectCloudSync({ manual: true });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      store.lastHiddenAt = Date.now();
    } else if (document.visibilityState === 'visible') {
      const awayMs = store.lastHiddenAt ? (Date.now() - store.lastHiddenAt) : 0;
      if (awayMs >= 4000) {
        reconnectCloudSync({ manual: false });
      }
    }
  });

  window.addEventListener('pageshow', e => {
    if (e.persisted) reconnectCloudSync({ manual: false });
  });

  window.addEventListener('online', () => {
    if (store.currentAuthUser) reconnectCloudSync({ manual: false });
  });

  document.getElementById('expandHeaderBtn')?.addEventListener('click', () => {
    store.headerExpanded = true;
    applyHeaderState();
  });
  document.getElementById('collapseHeaderBtn')?.addEventListener('click', () => {
    store.headerExpanded = false;
    applyHeaderState();
  });

  window.addEventListener('resize', () => {
    const nowCompact = isCompactViewport();
    if (nowCompact !== store.lastIsCompact) {
      store.lastIsCompact = nowCompact;
      store.headerExpanded = !nowCompact;
      applyHeaderState();
    } else {
      updateTimelineHeaderOffset();
    }
  });

  const appHeaderEl = document.getElementById('appHeader');
  if (appHeaderEl && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => updateTimelineHeaderOffset()).observe(appHeaderEl);
  }

  window.addEventListener('scroll', () => {
    hideTooltip();
    const header = document.getElementById('appHeader');
    if (!header) return;
    const y = Math.max(0, window.scrollY || 0);
    const delta = y - store.lastScrollY;
    if (store.headerExpanded || y <= 24) {
      header.classList.remove('-translate-y-full');
      updateTimelineHeaderOffset();
      store.lastScrollY = y;
      return;
    }
    if (Math.abs(delta) < 10) return;
    if (delta > 0 && y > 48) {
      header.classList.add('-translate-y-full');
    } else if (delta < 0) {
      header.classList.remove('-translate-y-full');
    }
    updateTimelineHeaderOffset();
    store.lastScrollY = y;
  }, { passive: true });

  const headerScrollBox = document.getElementById('timelineHeaderScroll');
  const bodyScrollBox = document.getElementById('timelineScrollBox');
  let syncingScroll = false;
  const syncScroll = (src, dst) => {
    if (!src || !dst || syncingScroll) return;
    syncingScroll = true;
    dst.scrollLeft = src.scrollLeft;
    requestAnimationFrame(() => { syncingScroll = false; });
  };
  bodyScrollBox?.addEventListener('scroll', () => {
    hideTooltip();
    syncScroll(bodyScrollBox, headerScrollBox);
  }, { passive: true });
  headerScrollBox?.addEventListener('scroll', () => {
    hideTooltip();
    syncScroll(headerScrollBox, bodyScrollBox);
  }, { passive: true });

  document.getElementById('searchInput').addEventListener('input', e => {
    store.state.search = e.target.value.trim();
    renderTimeline();
  });
  document.getElementById('focusedOnlyToggleBtn')?.addEventListener('click', () => {
    store.state.focusedOnly = !store.state.focusedOnly;
    updateFocusedOnlyButton();
    renderTimeline();
  });
  document.getElementById('groupInterestFilter').addEventListener('change', e => {
    store.state.groupInterest = e.target.value;
    renderTimeline();
  });
}

// Boot
store.lastIsCompact = isCompactViewport();
store.headerExpanded = !store.lastIsCompact;
updateThemeToggleButtons();
updateEditProfileButton();
applyHeaderState();
populateHourSelects();
renderConventionSelect();
rebuildScheduleData();
renderBadgesLegend();
renderDayTabs();
renderTypeControls();
renderTimeline();
bindCoreEvents();
bindAdminEvents();
bindDrawerEvents();
bindEventModalEvents();
bindCsvImportEvents();
initFirebase();
