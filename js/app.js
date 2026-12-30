import {
  FONT_PAIRINGS,
  applyTheme,
  getContrastText,
  resolveActiveTheme,
  slugifyThemeId,
  validateThemeObject
} from './themes.js';
import {
  BountyStore,
  getLocalStateStorageKey,
  isGoogleAuthConfigured,
  isLiveConfigured
} from './store.js';
import { diffStateChanges } from './live-diff.js';

const DESKTOP_NOTIFY_KEY = 'bounty_board_desktop_notify_v1';
const DEFAULT_POLL_INTERVAL_MS = 12000;
let lastDataVersion = null;
let pollTimer = null;
let isSyncing = false;
let checkVersionUnsupported = false;
let pendingRemoteUpdate = false;
let versionInfo = {
  tag: 'v0.1.0',
  sha: 'local',
  fullSha: '',
  branch: 'main',
  builtAt: ''
};

const store = new BountyStore();

const NAV_ITEMS = [
  { id: 'open', label: 'Open Bounties', icon: '◎' },
  { id: 'mine', label: 'My Tasks', icon: '☑' },
  { id: 'all', label: 'All Tasks', icon: '▦' },
  { id: 'ledger', label: 'Payout Ledger', icon: '◈' },
  { id: 'themes', label: 'Theme Studio', icon: '✦' }
];

const PAYMENT_METHODS = ['Venmo', 'Zelle', 'Cash App', 'PayPal', 'Cash', 'Other'];

const state = {
  tab: 'open',
  authenticated: false,
  currentUser: null,
  users: [],
  tasks: [],
  themes: [],
  payoutLogs: [],
  siteSettings: {
    appTitle: window.APP_CONFIG?.APP_NAME || 'Bounty Board',
    themeMode: 'per_user',
    defaultThemeId: window.APP_CONFIG?.DEFAULT_THEME_ID || 'minimal-slate',
    currencySymbol: window.APP_CONFIG?.CURRENCY_SYMBOL || '$'
  },
  filters: {
    search: '',
    category: 'all',
    status: 'all',
    sort: 'deadline'
  },
  previewTheme: null
};

const els = {
  authScreen: document.getElementById('authScreen'),
  authTitle: document.getElementById('authTitle'),
  authMessage: document.getElementById('authMessage'),
  authError: document.getElementById('authError'),
  authFooterNote: document.getElementById('authFooterNote'),
  googleSignInWrap: document.getElementById('googleSignInWrap'),
  googleSignInBtn: document.getElementById('googleSignInBtn'),
  demoFallbackWrap: document.getElementById('demoFallbackWrap'),
  enterDemoBtn: document.getElementById('enterDemoBtn'),
  appShell: document.getElementById('appShell'),
  brandTitle: document.getElementById('brandTitle'),
  modeDot: document.getElementById('modeDot'),
  modeLabel: document.getElementById('modeLabel'),
  navList: document.getElementById('navList'),
  sidebarSummary: document.getElementById('sidebarSummary'),
  pageTitle: document.getElementById('pageTitle'),
  quickThemeSelect: document.getElementById('quickThemeSelect'),
  demoRoleSelect: document.getElementById('demoRoleSelect'),
  liveUserPill: document.getElementById('liveUserPill'),
  liveUserName: document.getElementById('liveUserName'),
  liveUserRole: document.getElementById('liveUserRole'),
  notifyToggleBtn: document.getElementById('notifyToggleBtn'),
  refreshBtn: document.getElementById('refreshBtn'),
  versionBtn: document.getElementById('versionBtn'),
  newTaskBtn: document.getElementById('newTaskBtn'),
  signOutBtn: document.getElementById('signOutBtn'),
  mainContent: document.getElementById('mainContent'),
  modalRoot: document.getElementById('modalRoot'),
  toastRoot: document.getElementById('toastRoot')
};

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatMoney(amount) {
  const sym = state.siteSettings?.currencySymbol || '$';
  const num = Number(amount) || 0;
  return `${sym}${num.toFixed(num % 1 === 0 ? 0 : 2)}`;
}

function isAdmin() {
  return String(state.currentUser?.role || '').toLowerCase() === 'admin';
}

function getUserName(userId) {
  if (!userId) return 'Unassigned';
  const found = state.users.find((u) => u.id === userId);
  return found ? found.displayName : userId;
}

function getDeadlineBadge(deadline, status) {
  if (!deadline || status === 'paid') return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${deadline}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const diffDays = Math.round((target - today) / 86400000);
  if (diffDays < 0) {
    return { label: `Overdue (${Math.abs(diffDays)}d)`, cls: 'chip-overdue' };
  }
  if (diffDays === 0) {
    return { label: 'Due Today', cls: 'chip-soon' };
  }
  if (diffDays <= 2) {
    return { label: `Due in ${diffDays}d`, cls: 'chip-soon' };
  }
  return { label: `Due ${deadline}`, cls: '' };
}

function statusLabel(status) {
  const map = {
    open: 'Open',
    claimed: 'Claimed',
    assigned: 'Assigned',
    pending_payout: 'Pending Payout',
    paid: 'Paid'
  };
  return map[status] || status;
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  els.toastRoot.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3400);
}

function syncTheme() {
  const theme = state.previewTheme || resolveActiveTheme(state.themes, state.currentUser, state.siteSettings);
  applyTheme(theme);
  return theme;
}

function closeModal() {
  els.modalRoot.classList.add('hidden');
  els.modalRoot.innerHTML = '';
  if (state.previewTheme) {
    state.previewTheme = null;
    syncTheme();
  }
  if (pendingRemoteUpdate) {
    pendingRemoteUpdate = false;
    renderApp();
  }
}

function openModal(html, { wide = false } = {}) {
  els.modalRoot.innerHTML = `<div class="modal-card ${wide ? 'wide' : ''}">${html}</div>`;
  els.modalRoot.classList.remove('hidden');
}

function setAuthError(msg) {
  if (!msg) {
    els.authError.classList.add('hidden');
    els.authError.textContent = '';
    return;
  }
  els.authError.textContent = msg;
  els.authError.classList.remove('hidden');
}

function renderAuthScreen(statusMessage = '') {
  els.appShell.classList.add('hidden');
  els.authScreen.classList.remove('hidden');
  els.authTitle.textContent = state.siteSettings?.appTitle || window.APP_CONFIG?.APP_NAME || 'Bounty Board';

  if (statusMessage) {
    els.authMessage.textContent = statusMessage;
    els.authMessage.classList.remove('hidden');
  } else {
    els.authMessage.classList.add('hidden');
  }

  const liveReady = isLiveConfigured();
  const googleReady = isGoogleAuthConfigured();
  const allowDemo = window.APP_CONFIG?.ALLOW_DEMO_FALLBACK !== false;

  els.googleSignInWrap.classList.toggle('hidden', !(liveReady && googleReady));
  els.demoFallbackWrap.classList.toggle('hidden', !allowDemo);

  if (liveReady && googleReady) {
    els.authFooterNote.textContent = 'Sign in with a Google account listed in your Google Sheet Users tab.';
    initGoogleButton();
  } else {
    els.authFooterNote.textContent =
      'Google Sheets API URL or Client ID is not configured yet in config.js. Use Local Demo Mode to preview everything now.';
  }
}

function initGoogleButton() {
  const clientId = (window.APP_CONFIG?.GOOGLE_CLIENT_ID || '').trim();
  if (!clientId) return;
  const mount = () => {
    if (!window.google?.accounts?.id) {
      setTimeout(mount, 250);
      return;
    }
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: async (response) => {
        try {
          setAuthError('');
          await store.signInWithGoogle(response.credential);
          await loadState();
          showToast('Signed in with Google.', 'success');
        } catch (err) {
          setAuthError(err.message || 'Google sign-in failed.');
        }
      }
    });
    els.googleSignInBtn.innerHTML = '';
    window.google.accounts.id.renderButton(els.googleSignInBtn, {
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      width: 300
    });
  };
  mount();
}

function isDesktopNotifyEnabled() {
  return (
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted' &&
    localStorage.getItem(DESKTOP_NOTIFY_KEY) === 'true'
  );
}

function updateNotifyButton() {
  if (!els.notifyToggleBtn) return;
  if (typeof Notification === 'undefined') {
    els.notifyToggleBtn.classList.add('hidden');
    return;
  }
  const on = isDesktopNotifyEnabled();
  els.notifyToggleBtn.textContent = on ? '🔔' : '🔕';
  els.notifyToggleBtn.classList.toggle('active', on);
  els.notifyToggleBtn.title = on
    ? 'Desktop notifications enabled (click to mute)'
    : 'Enable desktop notifications for live updates';
}

function dispatchNotices(notices) {
  notices.forEach((n) => {
    showToast(`${n.title}: ${n.body}`, n.type || 'info');
    if (isDesktopNotifyEnabled()) {
      try {
        new Notification(n.title, { body: n.body, tag: `${n.title}-${n.body}` });
      } catch {
        // Ignore notification errors in restricted contexts
      }
    }
  });
}

function pulseSyncDot() {
  if (!els.modeDot) return;
  els.modeDot.classList.remove('syncing');
  void els.modeDot.offsetWidth;
  els.modeDot.classList.add('syncing');
}

function stopLiveSync() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function getPollIntervalMs() {
  return Math.max(3000, Number(window.APP_CONFIG?.POLL_INTERVAL_MS) || DEFAULT_POLL_INTERVAL_MS);
}

function getPollIntervalSeconds() {
  return Math.round(getPollIntervalMs() / 1000);
}

function startLiveSync() {
  stopLiveSync();
  if (!state.authenticated || store.mode !== 'live') return;
  const intervalMs = getPollIntervalMs();
  pollTimer = setInterval(() => {
    checkForRemoteUpdates();
  }, intervalMs);
}

async function checkForRemoteUpdates() {
  if (!state.authenticated || store.mode !== 'live' || document.hidden || isSyncing) return;
  isSyncing = true;
  try {
    if (checkVersionUnsupported) {
      await loadState({ silent: true, fromRemoteSync: true });
      return;
    }
    const remoteVersion = await store.checkVersion();
    if (remoteVersion && lastDataVersion && remoteVersion !== lastDataVersion) {
      await loadState({ silent: true, fromRemoteSync: true });
    } else if (remoteVersion && !lastDataVersion) {
      lastDataVersion = remoteVersion;
    }
  } catch (err) {
    if (err.code === 'UNAUTHORIZED') {
      stopLiveSync();
      store.clearSession();
      state.authenticated = false;
      renderAuthScreen('Your session expired. Please sign in again.');
    } else if (/Unknown action:\s*app\.checkVersion/i.test(err.message || '')) {
      checkVersionUnsupported = true;
      console.warn(
        'Apps Script deployment does not support app.checkVersion yet; falling back to full sync every ' +
          `${getPollIntervalSeconds()}s. Redeploy google-sheets/Code.gs as a new Web App version to enable lightweight polling.`
      );
      await loadState({ silent: true, fromRemoteSync: true });
    }
  } finally {
    isSyncing = false;
  }
}

async function loadState({ silent = false, fromRemoteSync = false } = {}) {
  try {
    const prevSnapshot = fromRemoteSync && state.authenticated
      ? {
          tasks: state.tasks,
          themes: state.themes,
          siteSettings: state.siteSettings
        }
      : null;

    const data = await store.bootstrap();
    if (!data.authenticated) {
      stopLiveSync();
      state.authenticated = false;
      syncTheme();
      renderAuthScreen();
      return;
    }
    state.authenticated = true;
    state.currentUser = data.currentUser;
    state.users = Array.isArray(data.users) ? data.users : [];
    state.tasks = Array.isArray(data.tasks) ? data.tasks : [];
    state.themes = Array.isArray(data.themes) && data.themes.length ? data.themes : state.themes;
    state.payoutLogs = Array.isArray(data.payoutLogs) ? data.payoutLogs : [];
    state.siteSettings = data.siteSettings || state.siteSettings;
    if (data.version !== undefined && data.version !== null) {
      lastDataVersion = String(data.version);
    }

    if (prevSnapshot) {
      const notices = diffStateChanges(prevSnapshot, state, {
        currentUserId: state.currentUser?.id,
        isAdmin: isAdmin(),
        currencySymbol: state.siteSettings?.currencySymbol || '$',
        getUserName
      });
      if (notices.length) {
        dispatchNotices(notices);
      }
      pulseSyncDot();
    }

    const modalOpen = !els.modalRoot.classList.contains('hidden');
    if (fromRemoteSync && modalOpen) {
      pendingRemoteUpdate = true;
      return;
    }

    renderApp();
    startLiveSync();
  } catch (err) {
    console.error(err);
    if (err.code === 'UNAUTHORIZED') {
      stopLiveSync();
      store.clearSession();
      renderAuthScreen('Your session expired. Please sign in again.');
      return;
    }
    if (!silent) showToast(err.message || 'Could not load data.', 'error');
    if (store.mode === 'live' && !state.authenticated) {
      renderAuthScreen();
      setAuthError(err.message || 'Failed to connect to Google Sheets API.');
    }
  }
}

function getTabCounts() {
  const uid = state.currentUser?.id;
  return {
    open: state.tasks.filter((t) => t.status === 'open').length,
    mine: state.tasks.filter(
      (t) => t.assignedTo === uid && (t.status === 'claimed' || t.status === 'assigned' || t.status === 'pending_payout')
    ).length,
    all: state.tasks.length,
    ledger: state.tasks.filter((t) => t.status === 'pending_payout').length,
    themes: state.themes.length
  };
}

function computeUserBalances() {
  const balances = new Map();
  state.users.forEach((u) => {
    balances.set(u.id, { user: u, pending: 0, active: 0, paid: 0, completedCount: 0 });
  });
  state.tasks.forEach((t) => {
    if (!t.assignedTo) return;
    if (!balances.has(t.assignedTo)) {
      balances.set(t.assignedTo, {
        user: { id: t.assignedTo, displayName: t.assignedTo, email: '', role: 'member' },
        pending: 0,
        active: 0,
        paid: 0,
        completedCount: 0
      });
    }
    const row = balances.get(t.assignedTo);
    const amt = Number(t.bounty) || 0;
    if (t.status === 'pending_payout') {
      row.pending += amt;
      row.completedCount += 1;
    } else if (t.status === 'paid') {
      row.paid += amt;
      row.completedCount += 1;
    } else if (t.status === 'claimed' || t.status === 'assigned') {
      row.active += amt;
    }
  });
  return Array.from(balances.values());
}

function renderChrome() {
  const activeTheme = syncTheme();
  const title = state.siteSettings?.appTitle || window.APP_CONFIG?.APP_NAME || 'Bounty Board';
  document.title = `${title} — Task & Payout Tracker`;
  els.brandTitle.textContent = title;

  const isDemo = store.mode === 'demo';
  els.modeDot.classList.toggle('demo', isDemo);
  els.modeDot.classList.toggle('paused', !isDemo && document.hidden);
  els.modeLabel.textContent = isDemo
    ? 'Local Demo (Cross-Tab Live)'
    : document.hidden
    ? 'Sync Paused'
    : `Live · Syncing ${getPollIntervalSeconds()}s`;
  updateNotifyButton();

  // Nav
  const counts = getTabCounts();
  els.navList.innerHTML = NAV_ITEMS.map((item) => {
    const active = state.tab === item.id ? 'active' : '';
    const count = counts[item.id] ?? 0;
    return `
      <button class="nav-item ${active}" data-tab="${item.id}">
        <span class="nav-item-label">
          <span>${item.icon}</span>
          <span>${escapeHtml(item.label)}</span>
        </span>
        ${count > 0 ? `<span class="nav-badge">${count}</span>` : ''}
      </button>
    `;
  }).join('');

  els.navList.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = btn.dataset.tab;
      renderApp();
    });
  });

  // Header title
  const currentNav = NAV_ITEMS.find((n) => n.id === state.tab);
  els.pageTitle.textContent = currentNav ? currentNav.label : title;

  // Quick theme selector
  const siteWideLocked = state.siteSettings.themeMode === 'site_wide' && !isAdmin();
  els.quickThemeSelect.innerHTML = state.themes
    .map(
      (t) =>
        `<option value="${escapeHtml(t.id)}" ${t.id === activeTheme.id ? 'selected' : ''}>${escapeHtml(
          t.name
        )}</option>`
    )
    .join('');
  els.quickThemeSelect.disabled = siteWideLocked;
  els.quickThemeSelect.title = siteWideLocked
    ? 'Theme is locked site-wide by Admin'
    : state.siteSettings.themeMode === 'site_wide'
    ? 'Admin: changes site-wide default theme'
    : 'Choose your personal theme';

  // Demo role switcher vs live user pill
  els.demoRoleSelect.classList.toggle('hidden', !isDemo);
  els.liveUserPill.classList.toggle('hidden', isDemo);
  els.signOutBtn.classList.toggle('hidden', isDemo);
  els.newTaskBtn.classList.toggle('hidden', !isAdmin());

  if (isDemo) {
    els.demoRoleSelect.innerHTML = state.users
      .map(
        (u) =>
          `<option value="${escapeHtml(u.id)}" ${u.id === state.currentUser?.id ? 'selected' : ''}>${escapeHtml(
            u.displayName
          )} (${escapeHtml(u.role)})</option>`
      )
      .join('');
  } else {
    els.liveUserName.textContent = state.currentUser?.displayName || state.currentUser?.email || 'User';
    els.liveUserRole.textContent = state.currentUser?.role || 'member';
  }

  // Sidebar live balance summary
  const balances = computeUserBalances();
  const mine = balances.find((b) => b.user.id === state.currentUser?.id);
  const totalPendingAll = balances.reduce((sum, b) => sum + b.pending, 0);
  const totalPaidAll = balances.reduce((sum, b) => sum + b.paid, 0);

  if (isAdmin()) {
    els.sidebarSummary.innerHTML = `
      <div class="sidebar-summary-title">Team Payout Summary</div>
      <div class="sidebar-balance"><span>Pending Payout</span><strong>${formatMoney(totalPendingAll)}</strong></div>
      <div class="sidebar-balance"><span>Total Settled</span><strong>${formatMoney(totalPaidAll)}</strong></div>
      ${
        isDemo
          ? `<button class="btn btn-sm" id="resetDemoBtn" style="margin-top:6px;width:100%;">Reset Demo Data</button>`
          : ''
      }
    `;
  } else {
    els.sidebarSummary.innerHTML = `
      <div class="sidebar-summary-title">Your Earnings</div>
      <div class="sidebar-balance"><span>Active Bounties</span><strong>${formatMoney(mine?.active || 0)}</strong></div>
      <div class="sidebar-balance"><span>Pending Payout</span><strong>${formatMoney(mine?.pending || 0)}</strong></div>
      <div class="sidebar-balance"><span>Total Paid</span><strong>${formatMoney(mine?.paid || 0)}</strong></div>
    `;
  }

  const resetDemoBtn = document.getElementById('resetDemoBtn');
  if (resetDemoBtn) {
    resetDemoBtn.addEventListener('click', async () => {
      if (!confirm('Reset demo tasks, payouts, and custom themes back to default?')) return;
      await store.resetDemoData();
      await loadState();
      showToast('Demo data reset.', 'success');
    });
  }
}

function getFilteredTasks(sourceTasks, { showStatusFilter = false } = {}) {
  const query = state.filters.search.trim().toLowerCase();
  const cat = state.filters.category;
  const st = showStatusFilter ? state.filters.status : 'all';

  const list = sourceTasks.filter((t) => {
    if (cat !== 'all' && t.category !== cat) return false;
    if (st !== 'all' && t.status !== st) return false;
    if (query) {
      const hay = `${t.title} ${t.description} ${t.category} ${getUserName(t.assignedTo)}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const sortBy = state.filters.sort;
  list.sort((a, b) => {
    if (sortBy === 'bounty_desc') return (Number(b.bounty) || 0) - (Number(a.bounty) || 0);
    if (sortBy === 'bounty_asc') return (Number(a.bounty) || 0) - (Number(b.bounty) || 0);
    if (sortBy === 'newest') return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    // Default: soonest deadline first (blank deadlines last)
    const da = a.deadline || '9999-12-31';
    const db = b.deadline || '9999-12-31';
    return da.localeCompare(db);
  });

  return list;
}

function renderTaskToolbar(tasksForCategories, { showStatusFilter = false } = {}) {
  const categories = Array.from(new Set(tasksForCategories.map((t) => t.category || 'General'))).sort();
  return `
    <div class="toolbar">
      <input
        id="taskSearchInput"
        class="input search-input"
        type="search"
        placeholder="Search tasks, notes, or people…"
        value="${escapeHtml(state.filters.search)}"
      />
      <select id="taskCategorySelect" class="select">
        <option value="all" ${state.filters.category === 'all' ? 'selected' : ''}>All Categories</option>
        ${categories
          .map(
            (c) =>
              `<option value="${escapeHtml(c)}" ${state.filters.category === c ? 'selected' : ''}>${escapeHtml(
                c
              )}</option>`
          )
          .join('')}
      </select>
      ${
        showStatusFilter
          ? `
        <select id="taskStatusSelect" class="select">
          <option value="all" ${state.filters.status === 'all' ? 'selected' : ''}>All Statuses</option>
          <option value="open" ${state.filters.status === 'open' ? 'selected' : ''}>Open</option>
          <option value="claimed" ${state.filters.status === 'claimed' ? 'selected' : ''}>Claimed</option>
          <option value="assigned" ${state.filters.status === 'assigned' ? 'selected' : ''}>Assigned</option>
          <option value="pending_payout" ${state.filters.status === 'pending_payout' ? 'selected' : ''}>Pending Payout</option>
          <option value="paid" ${state.filters.status === 'paid' ? 'selected' : ''}>Paid</option>
        </select>`
          : ''
      }
      <select id="taskSortSelect" class="select">
        <option value="deadline" ${state.filters.sort === 'deadline' ? 'selected' : ''}>Sort: Soonest Deadline</option>
        <option value="bounty_desc" ${state.filters.sort === 'bounty_desc' ? 'selected' : ''}>Sort: Highest Bounty</option>
        <option value="bounty_asc" ${state.filters.sort === 'bounty_asc' ? 'selected' : ''}>Sort: Lowest Bounty</option>
        <option value="newest" ${state.filters.sort === 'newest' ? 'selected' : ''}>Sort: Newest</option>
      </select>
    </div>
  `;
}

function bindToolbarEvents() {
  const search = document.getElementById('taskSearchInput');
  const cat = document.getElementById('taskCategorySelect');
  const st = document.getElementById('taskStatusSelect');
  const sort = document.getElementById('taskSortSelect');

  if (search) {
    search.addEventListener('input', (e) => {
      state.filters.search = e.target.value;
      const cursor = e.target.selectionStart;
      renderMainContent();
      const refreshed = document.getElementById('taskSearchInput');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(cursor, cursor);
      }
    });
  }
  if (cat) cat.addEventListener('change', (e) => { state.filters.category = e.target.value; renderMainContent(); });
  if (st) st.addEventListener('change', (e) => { state.filters.status = e.target.value; renderMainContent(); });
  if (sort) sort.addEventListener('change', (e) => { state.filters.sort = e.target.value; renderMainContent(); });
}

function renderTaskCard(task) {
  const deadline = getDeadlineBadge(task.deadline, task.status);
  const mine = task.assignedTo === state.currentUser?.id;
  const admin = isAdmin();
  const actions = [];

  if (task.status === 'open') {
    actions.push(`<button class="btn btn-primary btn-sm" data-action="claim" data-id="${escapeHtml(task.id)}">Claim Bounty</button>`);
  }
  if ((task.status === 'claimed' || task.status === 'assigned') && (mine || admin)) {
    actions.push(`<button class="btn btn-success btn-sm" data-action="complete" data-id="${escapeHtml(task.id)}">Mark Done</button>`);
    actions.push(`<button class="btn btn-sm" data-action="unclaim" data-id="${escapeHtml(task.id)}">Release</button>`);
  }
  if (task.status === 'pending_payout' && admin) {
    actions.push(`<button class="btn btn-primary btn-sm" data-action="pay" data-id="${escapeHtml(task.id)}">Mark Paid</button>`);
  }
  if (admin) {
    actions.push(`<button class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(task.id)}">Edit</button>`);
  }

  return `
    <article class="task-card">
      <div class="task-card-top">
        <h3 class="task-title">${escapeHtml(task.title)}</h3>
        <div class="task-bounty">${formatMoney(task.bounty)}</div>
      </div>

      <p class="task-desc">${escapeHtml(task.description || 'No extra details provided.')}</p>

      <div class="task-meta">
        <span class="chip chip-status-${escapeHtml(task.status)}">${escapeHtml(statusLabel(task.status))}</span>
        <span class="chip">${escapeHtml(task.category || 'General')}</span>
        ${deadline ? `<span class="chip ${deadline.cls}">${escapeHtml(deadline.label)}</span>` : ''}
      </div>

      <div class="task-footer">
        <span class="task-assignee">
          ${task.assignedTo ? `Assigned: <strong>${escapeHtml(getUserName(task.assignedTo))}</strong>` : 'Available to claim'}
        </span>
        <div class="task-actions">${actions.join('')}</div>
      </div>
    </article>
  `;
}

function bindTaskActions() {
  els.mainContent.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return;

      try {
        if (action === 'claim') {
          await store.claimTask(id);
          await loadState();
          showToast(`Claimed "${task.title}"!`, 'success');
        } else if (action === 'unclaim') {
          if (!confirm(`Release "${task.title}" back to Open Bounties?`)) return;
          await store.unclaimTask(id);
          await loadState();
          showToast(`Released "${task.title}".`);
        } else if (action === 'complete') {
          await store.completeTask(id);
          await loadState();
          showToast(`"${task.title}" moved to Pending Payout.`, 'success');
        } else if (action === 'pay') {
          openPayoutModal(task);
        } else if (action === 'edit') {
          openTaskModal(task);
        }
      } catch (err) {
        showToast(err.message || 'Action failed.', 'error');
      }
    });
  });
}

function renderDemoBanner() {
  if (store.mode !== 'demo') return '';
  return `
    <div class="demo-banner">
      <span><strong>Local Demo Mode:</strong> Changes save in this browser. Connect your Google Sheet in <code>config.js</code> when ready to go live on Netlify.</span>
      <button class="btn btn-sm" id="bannerThemeBtn">Customize Theme</button>
    </div>
  `;
}

function renderStatsRow() {
  const openTasks = state.tasks.filter((t) => t.status === 'open');
  const openValue = openTasks.reduce((s, t) => s + (Number(t.bounty) || 0), 0);
  const pendingValue = state.tasks
    .filter((t) => t.status === 'pending_payout')
    .reduce((s, t) => s + (Number(t.bounty) || 0), 0);
  const paidValue = state.tasks
    .filter((t) => t.status === 'paid')
    .reduce((s, t) => s + (Number(t.bounty) || 0), 0);

  return `
    <section class="stats-grid">
      <div class="stat-card">
        <span class="stat-label">Open Bounties</span>
        <span class="stat-value primary">${openTasks.length}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Available Pool</span>
        <span class="stat-value">${formatMoney(openValue)}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Pending Payout</span>
        <span class="stat-value warning">${formatMoney(pendingValue)}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Total Settled</span>
        <span class="stat-value success">${formatMoney(paidValue)}</span>
      </div>
    </section>
  `;
}

function renderOpenView() {
  const openPool = state.tasks.filter((t) => t.status === 'open');
  const filtered = getFilteredTasks(openPool);
  return `
    ${renderDemoBanner()}
    <div class="banner-strip">
      <div>
        <h2>Open Bounties</h2>
        <p>Pick up an available task below to claim its bounty. Complete it, then get paid off-app.</p>
      </div>
      ${isAdmin() ? `<button class="btn btn-primary" id="inlineNewTaskBtn">+ Post Bounty</button>` : ''}
    </div>
    ${renderStatsRow()}
    ${renderTaskToolbar(state.tasks)}
    ${
      filtered.length
        ? `<div class="task-grid">${filtered.map(renderTaskCard).join('')}</div>`
        : `<div class="panel empty-state"><strong>No open bounties match right now.</strong><span>Check back soon or adjust your filters.</span></div>`
    }
  `;
}

function renderMineView() {
  const uid = state.currentUser?.id;
  const mine = state.tasks.filter(
    (t) => t.assignedTo === uid && (t.status === 'claimed' || t.status === 'assigned' || t.status === 'pending_payout' || t.status === 'paid')
  );
  const filtered = getFilteredTasks(mine, { showStatusFilter: true });
  return `
    ${renderDemoBanner()}
    <div class="banner-strip">
      <div>
        <h2>My Tasks</h2>
        <p>Tasks assigned to you or claimed by you, sorted by deadline.</p>
      </div>
    </div>
    ${renderTaskToolbar(mine, { showStatusFilter: true })}
    ${
      filtered.length
        ? `<div class="task-grid">${filtered.map(renderTaskCard).join('')}</div>`
        : `<div class="panel empty-state"><strong>You don't have any tasks here yet.</strong><span>Claim an open bounty from the Open Bounties tab.</span></div>`
    }
  `;
}

function renderAllView() {
  const filtered = getFilteredTasks(state.tasks, { showStatusFilter: true });
  return `
    ${renderDemoBanner()}
    <div class="banner-strip">
      <div>
        <h2>All Tasks</h2>
        <p>Full visibility across open, claimed, assigned, pending payout, and paid bounties.</p>
      </div>
      ${isAdmin() ? `<button class="btn btn-primary" id="inlineNewTaskBtn">+ New Task</button>` : ''}
    </div>
    ${renderTaskToolbar(state.tasks, { showStatusFilter: true })}
    ${
      filtered.length
        ? `<div class="task-grid">${filtered.map(renderTaskCard).join('')}</div>`
        : `<div class="panel empty-state"><strong>No tasks match your filters.</strong></div>`
    }
  `;
}

function renderLedgerView() {
  const balances = computeUserBalances();
  const pendingTasks = state.tasks.filter((t) => t.status === 'pending_payout');

  return `
    ${renderDemoBanner()}
    <div class="banner-strip">
      <div>
        <h2>Payout Ledger</h2>
        <p>Track bounty totals per person and log off-app payments (Venmo, Zelle, Cash App, PayPal).</p>
      </div>
      <button class="btn btn-sm" id="exportCsvBtn">Export CSV</button>
    </div>

    ${renderStatsRow()}

    <section class="panel">
      <div class="panel-header">
        <h3>Pending Payout Queue (${pendingTasks.length})</h3>
        <span class="muted text-sm">${isAdmin() ? 'Send payment externally, then click Mark Paid.' : 'Waiting for Admin verification & payout.'}</span>
      </div>
      ${
        pendingTasks.length
          ? `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Payee</th>
                <th>Deadline</th>
                <th>Amount</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${pendingTasks
                .map(
                  (t) => `
                <tr>
                  <td><strong>${escapeHtml(t.title)}</strong></td>
                  <td>${escapeHtml(getUserName(t.assignedTo))}</td>
                  <td>${escapeHtml(t.deadline || '—')}</td>
                  <td class="amount-cell">${formatMoney(t.bounty)}</td>
                  <td>
                    ${
                      isAdmin()
                        ? `<button class="btn btn-primary btn-sm" data-action="pay" data-id="${escapeHtml(t.id)}">Mark Paid</button>`
                        : `<span class="chip chip-status-pending_payout">Pending</span>`
                    }
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`
          : `<p class="muted text-sm">No tasks are waiting for payout right now.</p>`
      }
    </section>

    <section class="panel">
      <div class="panel-header">
        <h3>Member Balances</h3>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Member</th>
              <th>In Progress</th>
              <th>Pending Payout</th>
              <th>Total Paid</th>
              <th>Completed</th>
            </tr>
          </thead>
          <tbody>
            ${balances
              .map(
                (b) => `
              <tr>
                <td><strong>${escapeHtml(b.user.displayName)}</strong></td>
                <td>${formatMoney(b.active)}</td>
                <td style="color: var(--warning); font-weight: 600;">${formatMoney(b.pending)}</td>
                <td class="amount-cell" style="color: var(--success);">${formatMoney(b.paid)}</td>
                <td>${b.completedCount}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h3>Payment History (${state.payoutLogs.length})</h3>
      </div>
      ${
        state.payoutLogs.length
          ? `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Task</th>
                <th>Paid To</th>
                <th>Method</th>
                <th>Note</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              ${state.payoutLogs
                .map((log) => {
                  const task = state.tasks.find((t) => t.id === log.taskId);
                  return `
                  <tr>
                    <td>${escapeHtml(log.paidAt || '')}</td>
                    <td>${escapeHtml(task ? task.title : log.taskId)}</td>
                    <td>${escapeHtml(getUserName(log.userId))}</td>
                    <td><span class="chip">${escapeHtml(log.method || 'Other')}</span></td>
                    <td class="muted">${escapeHtml(log.note || '—')}</td>
                    <td class="amount-cell" style="color: var(--success);">${formatMoney(log.amount)}</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`
          : `<p class="muted text-sm">No completed payouts logged yet.</p>`
      }
    </section>
  `;
}

function renderThemesView() {
  const activeTheme = resolveActiveTheme(state.themes, state.currentUser, state.siteSettings);
  const mode = state.siteSettings.themeMode === 'site_wide' ? 'site_wide' : 'per_user';
  const admin = isAdmin();
  const lockedForUser = mode === 'site_wide' && !admin;

  return `
    <div class="banner-strip">
      <div>
        <h2>Theme Studio</h2>
        <p>Switch between Minimal Slate, Dark Gothic, Girly Barbie, Cyberpunk Drone, or build and import custom themes.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-sm" id="importThemeBtn">Import JSON</button>
        <button class="btn btn-primary btn-sm" id="newThemeBtn">+ Create Theme</button>
      </div>
    </div>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h3>Theme Mode</h3>
          <p class="muted text-sm">
            ${
              mode === 'site_wide'
                ? 'Site-Wide Lock is active: every user sees the Admin-selected default theme.'
                : 'Per-User Mode is active: each team member can choose their own personal theme.'
            }
          </p>
        </div>
        ${
          admin
            ? `
          <div class="segmented" role="group" aria-label="Theme mode">
            <button data-theme-mode="per_user" class="${mode === 'per_user' ? 'active' : ''}">Per-User Choice</button>
            <button data-theme-mode="site_wide" class="${mode === 'site_wide' ? 'active' : ''}">Site-Wide Lock</button>
          </div>`
            : `<span class="chip">${mode === 'site_wide' ? 'Locked by Admin' : 'Personal Choice Enabled'}</span>`
        }
      </div>
    </section>

    <section class="theme-grid">
      ${state.themes
        .map((theme) => {
          const isCurrent = theme.id === activeTheme.id;
          const tk = theme.tokens;
          return `
          <article class="theme-card ${isCurrent ? 'active' : ''}" data-apply-theme="${escapeHtml(theme.id)}">
            <div class="theme-preview" style="background: ${escapeHtml(tk.bannerGradient || tk.bg)};">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-family:${escapeHtml(tk.fontHeading)};color:${escapeHtml(tk.primary)};font-weight:700;font-size:13px;">
                  ${escapeHtml(theme.name)}
                </span>
                ${isCurrent ? `<span class="chip" style="background:${escapeHtml(tk.primary)};color:${escapeHtml(tk.primaryText)};border:none;">Active</span>` : ''}
              </div>
              <div class="theme-preview-bars">
                <span class="theme-swatch-dot" style="background:${escapeHtml(tk.bg)}" title="Background"></span>
                <span class="theme-swatch-dot" style="background:${escapeHtml(tk.surface)}" title="Surface"></span>
                <span class="theme-swatch-dot" style="background:${escapeHtml(tk.primary)}" title="Primary"></span>
                <span class="theme-swatch-dot" style="background:${escapeHtml(tk.accent)}" title="Accent"></span>
              </div>
            </div>
            <div class="theme-card-body">
              <div class="theme-card-title">
                <strong>${escapeHtml(theme.name)}</strong>
                <span class="chip">${theme.isBuiltIn ? 'Built-in' : 'Custom'}</span>
              </div>
              <p class="theme-card-desc">${escapeHtml(theme.description || '')}</p>
              <div class="theme-card-actions">
                <button class="btn btn-primary btn-sm" data-apply-btn="${escapeHtml(theme.id)}" ${lockedForUser ? 'disabled' : ''}>
                  ${isCurrent ? 'Applied' : mode === 'site_wide' && admin ? 'Set Site-Wide' : 'Apply'}
                </button>
                <button class="btn btn-sm" data-dup-theme="${escapeHtml(theme.id)}">Duplicate</button>
                <button class="btn btn-sm" data-export-theme="${escapeHtml(theme.id)}">Export</button>
                ${
                  !theme.isBuiltIn
                    ? `
                  <button class="btn btn-sm" data-edit-theme="${escapeHtml(theme.id)}">Edit</button>
                  <button class="btn btn-danger btn-sm" data-del-theme="${escapeHtml(theme.id)}">Delete</button>`
                    : ''
                }
              </div>
            </div>
          </article>`;
        })
        .join('')}
    </section>
  `;
}

function bindThemesEvents() {
  const newBtn = document.getElementById('newThemeBtn');
  const importBtn = document.getElementById('importThemeBtn');
  if (newBtn) newBtn.addEventListener('click', () => openThemeEditorModal(null));
  if (importBtn) importBtn.addEventListener('click', () => openImportThemeModal());

  els.mainContent.querySelectorAll('[data-theme-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextMode = btn.dataset.themeMode;
      const activeTheme = resolveActiveTheme(state.themes, state.currentUser, state.siteSettings);
      try {
        await store.updateSiteSettings({
          themeMode: nextMode,
          defaultThemeId: nextMode === 'site_wide' ? activeTheme.id : state.siteSettings.defaultThemeId
        });
        await loadState();
        showToast(nextMode === 'site_wide' ? 'Theme locked site-wide.' : 'Per-user themes enabled.', 'success');
      } catch (err) {
        showToast(err.message || 'Could not update theme mode.', 'error');
      }
    });
  });

  els.mainContent.querySelectorAll('[data-apply-btn]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectTheme(btn.dataset.applyBtn);
    });
  });

  els.mainContent.querySelectorAll('[data-apply-theme]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      if (state.siteSettings.themeMode === 'site_wide' && !isAdmin()) return;
      selectTheme(card.dataset.applyTheme);
    });
  });

  els.mainContent.querySelectorAll('[data-dup-theme]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const base = state.themes.find((t) => t.id === btn.dataset.dupTheme);
      if (!base) return;
      openThemeEditorModal({
        id: '',
        name: `${base.name} Copy`,
        description: base.description,
        isBuiltIn: false,
        tokens: { ...base.tokens }
      });
    });
  });

  els.mainContent.querySelectorAll('[data-edit-theme]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = state.themes.find((t) => t.id === btn.dataset.editTheme);
      if (target) openThemeEditorModal(target, true);
    });
  });

  els.mainContent.querySelectorAll('[data-del-theme]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const target = state.themes.find((t) => t.id === btn.dataset.delTheme);
      if (!target || !confirm(`Delete custom theme "${target.name}"?`)) return;
      try {
        await store.deleteTheme(target.id);
        await loadState();
        showToast(`Deleted "${target.name}".`, 'success');
      } catch (err) {
        showToast(err.message || 'Could not delete theme.', 'error');
      }
    });
  });

  els.mainContent.querySelectorAll('[data-export-theme]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = state.themes.find((t) => t.id === btn.dataset.exportTheme);
      if (!target) return;
      const json = JSON.stringify(target, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${target.id}.theme.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${target.name} JSON.`);
    });
  });
}

async function selectTheme(themeId) {
  try {
    if (state.siteSettings.themeMode === 'site_wide' && isAdmin()) {
      await store.updateSiteSettings({ defaultThemeId: themeId });
    } else {
      await store.setUserTheme(themeId);
    }
    await loadState();
    const chosen = state.themes.find((t) => t.id === themeId);
    showToast(`Theme applied: ${chosen?.name || themeId}`, 'success');
  } catch (err) {
    showToast(err.message || 'Could not apply theme.', 'error');
  }
}

function renderMainContent() {
  if (state.tab === 'open') els.mainContent.innerHTML = renderOpenView();
  else if (state.tab === 'mine') els.mainContent.innerHTML = renderMineView();
  else if (state.tab === 'all') els.mainContent.innerHTML = renderAllView();
  else if (state.tab === 'ledger') els.mainContent.innerHTML = renderLedgerView();
  else if (state.tab === 'themes') els.mainContent.innerHTML = renderThemesView();

  bindToolbarEvents();
  bindTaskActions();

  const inlineNew = document.getElementById('inlineNewTaskBtn');
  if (inlineNew) inlineNew.addEventListener('click', () => openTaskModal(null));

  const bannerThemeBtn = document.getElementById('bannerThemeBtn');
  if (bannerThemeBtn) {
    bannerThemeBtn.addEventListener('click', () => {
      state.tab = 'themes';
      renderApp();
    });
  }

  const exportCsvBtn = document.getElementById('exportCsvBtn');
  if (exportCsvBtn) exportCsvBtn.addEventListener('click', exportLedgerCsv);

  if (state.tab === 'themes') bindThemesEvents();
}

function renderApp() {
  els.authScreen.classList.add('hidden');
  els.appShell.classList.remove('hidden');
  renderChrome();
  renderMainContent();
}

function exportLedgerCsv() {
  const header = ['Task ID', 'Title', 'Status', 'Bounty', 'Assignee', 'Deadline', 'Category'];
  const rows = state.tasks.map((t) => [
    t.id,
    t.title,
    statusLabel(t.status),
    Number(t.bounty) || 0,
    getUserName(t.assignedTo),
    t.deadline || '',
    t.category || 'General'
  ]);
  const csv = [header, ...rows]
    .map((cols) => cols.map((c) => `"${String(c ?? '').replaceAll('"', '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bounty-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported CSV ledger.', 'success');
}

/* ---------- Modals ---------- */
function openTaskModal(task = null) {
  const editing = Boolean(task);
  const memberOptions = state.users
    .map(
      (u) =>
        `<option value="${escapeHtml(u.id)}" ${task?.assignedTo === u.id ? 'selected' : ''}>${escapeHtml(
          u.displayName
        )}</option>`
    )
    .join('');

  openModal(`
    <div class="modal-header">
      <h3>${editing ? 'Edit Task' : 'Create New Task / Bounty'}</h3>
      <button class="btn btn-ghost btn-sm" id="modalCloseBtn">✕</button>
    </div>
    <form id="taskForm" style="display:flex;flex-direction:column;gap:12px;">
      <div class="field">
        <label for="tfTitle">Task Title</label>
        <input id="tfTitle" class="input" required maxlength="100" value="${escapeHtml(task?.title || '')}" placeholder="e.g., Organize storage closet" />
      </div>
      <div class="field">
        <label for="tfDesc">Description</label>
        <textarea id="tfDesc" class="textarea" placeholder="Clear instructions or definition of done…">${escapeHtml(task?.description || '')}</textarea>
      </div>
      <div class="form-grid-3">
        <div class="field">
          <label for="tfBounty">Bounty (${escapeHtml(state.siteSettings.currencySymbol || '$')})</label>
          <input id="tfBounty" class="input" type="number" min="0" step="0.5" required value="${escapeHtml(task?.bounty ?? 20)}" />
        </div>
        <div class="field">
          <label for="tfDeadline">Deadline</label>
          <input id="tfDeadline" class="input" type="date" value="${escapeHtml(task?.deadline || '')}" />
        </div>
        <div class="field">
          <label for="tfCategory">Category</label>
          <input id="tfCategory" class="input" value="${escapeHtml(task?.category || 'General')}" placeholder="Logistics, Creative…" />
        </div>
      </div>
      <div class="form-grid-2">
        <div class="field">
          <label for="tfAssign">Assign To (leave blank for Open Bounty)</label>
          <select id="tfAssign" class="select">
            <option value="">Open Bounty (anyone can claim)</option>
            ${memberOptions}
          </select>
        </div>
        ${
          editing
            ? `
          <div class="field">
            <label for="tfStatus">Status</label>
            <select id="tfStatus" class="select">
              <option value="open" ${task.status === 'open' ? 'selected' : ''}>Open</option>
              <option value="claimed" ${task.status === 'claimed' ? 'selected' : ''}>Claimed</option>
              <option value="assigned" ${task.status === 'assigned' ? 'selected' : ''}>Assigned</option>
              <option value="pending_payout" ${task.status === 'pending_payout' ? 'selected' : ''}>Pending Payout</option>
              <option value="paid" ${task.status === 'paid' ? 'selected' : ''}>Paid</option>
            </select>
          </div>`
            : ''
        }
      </div>
      <div class="modal-footer" style="justify-content: ${editing ? 'space-between' : 'flex-end'};">
        ${editing ? `<button type="button" class="btn btn-danger" id="deleteTaskBtn">Delete Task</button>` : ''}
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">${editing ? 'Save Changes' : 'Create Task'}</button>
        </div>
      </div>
    </form>
  `);

  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  document.getElementById('modalCancelBtn').addEventListener('click', closeModal);

  const deleteBtn = document.getElementById('deleteTaskBtn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      if (!confirm(`Delete "${task.title}" permanently?`)) return;
      try {
        await store.deleteTask(task.id);
        closeModal();
        await loadState();
        showToast('Task deleted.');
      } catch (err) {
        showToast(err.message || 'Could not delete task.', 'error');
      }
    });
  }

  document.getElementById('taskForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      title: document.getElementById('tfTitle').value.trim(),
      description: document.getElementById('tfDesc').value.trim(),
      bounty: Number(document.getElementById('tfBounty').value) || 0,
      deadline: document.getElementById('tfDeadline').value,
      category: document.getElementById('tfCategory').value.trim() || 'General',
      assignedTo: document.getElementById('tfAssign').value
    };
    if (editing) {
      payload.status = document.getElementById('tfStatus').value;
    }

    try {
      if (editing) {
        await store.updateTask(task.id, payload);
        showToast('Task updated.', 'success');
      } else {
        await store.createTask(payload);
        showToast(payload.assignedTo ? 'Task assigned!' : 'Open bounty posted!', 'success');
      }
      closeModal();
      await loadState();
    } catch (err) {
      showToast(err.message || 'Could not save task.', 'error');
    }
  });
}

function openPayoutModal(task) {
  openModal(`
    <div class="modal-header">
      <h3>Record Off-App Payout</h3>
      <button class="btn btn-ghost btn-sm" id="modalCloseBtn">✕</button>
    </div>
    <p class="muted text-sm">
      Send <strong>${formatMoney(task.bounty)}</strong> to <strong>${escapeHtml(
        getUserName(task.assignedTo)
      )}</strong> externally, then log it here to mark <strong>${escapeHtml(task.title)}</strong> as Paid.
    </p>
    <form id="payoutForm" style="display:flex;flex-direction:column;gap:12px;">
      <div class="field">
        <label for="pfMethod">Payment Method</label>
        <select id="pfMethod" class="select">
          ${PAYMENT_METHODS.map((m) => `<option value="${m}">${m}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="pfNote">Optional Note / Reference</label>
        <input id="pfNote" class="input" placeholder="e.g., Sent via Venmo @handle" />
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" id="modalCancelBtn">Cancel</button>
        <button type="submit" class="btn btn-success">Confirm &amp; Mark Paid</button>
      </div>
    </form>
  `);

  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  document.getElementById('modalCancelBtn').addEventListener('click', closeModal);
  document.getElementById('payoutForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const method = document.getElementById('pfMethod').value;
      const note = document.getElementById('pfNote').value.trim();
      await store.markPaid(task.id, method, note);
      closeModal();
      await loadState();
      showToast(`Marked paid (${method}).`, 'success');
    } catch (err) {
      showToast(err.message || 'Could not record payout.', 'error');
    }
  });
}

function openThemeEditorModal(existing = null, isEdit = false) {
  const base = existing || {
    id: '',
    name: 'My Custom Theme',
    description: 'Custom style created in Theme Studio.',
    isBuiltIn: false,
    tokens: { ...resolveActiveTheme(state.themes, state.currentUser, state.siteSettings).tokens }
  };

  const currentPairing =
    FONT_PAIRINGS.find((p) => p.heading === base.tokens.fontHeading)?.id || FONT_PAIRINGS[0].id;

  openModal(
    `
    <div class="modal-header">
      <h3>${isEdit ? 'Edit Custom Theme' : 'Create Custom Theme'}</h3>
      <button class="btn btn-ghost btn-sm" id="modalCloseBtn">✕</button>
    </div>
    <p class="muted text-sm">Changes preview live on the app behind this modal. Click Save Theme to keep them.</p>
    <form id="themeEditorForm" style="display:flex;flex-direction:column;gap:12px;">
      <div class="form-grid-2">
        <div class="field">
          <label for="teName">Theme Name</label>
          <input id="teName" class="input" required maxlength="40" value="${escapeHtml(base.name)}" />
        </div>
        <div class="field">
          <label for="teFont">Font Vibe</label>
          <select id="teFont" class="select">
            ${FONT_PAIRINGS.map(
              (p) => `<option value="${p.id}" ${p.id === currentPairing ? 'selected' : ''}>${escapeHtml(p.label)}</option>`
            ).join('')}
          </select>
        </div>
      </div>

      <div class="field">
        <label for="teDesc">Description</label>
        <input id="teDesc" class="input" maxlength="120" value="${escapeHtml(base.description || '')}" />
      </div>

      <div class="form-grid-3">
        ${colorField('teBg', 'Background', base.tokens.bg)}
        ${colorField('teSurface', 'Card Surface', base.tokens.surface)}
        ${colorField('teSurfaceEl', 'Elevated', base.tokens.surfaceElevated || base.tokens.surface)}
        ${colorField('teText', 'Text', base.tokens.text)}
        ${colorField('tePrimary', 'Primary', base.tokens.primary)}
        ${colorField('teAccent', 'Accent', base.tokens.accent)}
        ${colorField('teBorder', 'Border', base.tokens.border)}
        ${colorField('teMuted', 'Muted Text', base.tokens.textMuted)}
      </div>

      <div class="form-grid-3">
        <div class="field">
          <label for="tePattern">Background Pattern</label>
          <select id="tePattern" class="select">
            <option value="none" ${base.tokens.bgPattern === 'none' ? 'selected' : ''}>Clean (None)</option>
            <option value="velvet" ${base.tokens.bgPattern === 'velvet' ? 'selected' : ''}>Gothic Velvet</option>
            <option value="sparkle" ${base.tokens.bgPattern === 'sparkle' ? 'selected' : ''}>Barbie Sparkle</option>
            <option value="grid" ${base.tokens.bgPattern === 'grid' ? 'selected' : ''}>Cyber Drone Grid</option>
          </select>
        </div>
        <div class="field">
          <label for="teCard">Card Style</label>
          <select id="teCard" class="select">
            <option value="clean" ${base.tokens.cardStyle === 'clean' ? 'selected' : ''}>Clean Modern</option>
            <option value="sharp-gold" ${base.tokens.cardStyle === 'sharp-gold' ? 'selected' : ''}>Sharp Gothic Trim</option>
            <option value="glossy" ${base.tokens.cardStyle === 'glossy' ? 'selected' : ''}>Glossy Rounded</option>
            <option value="hud" ${base.tokens.cardStyle === 'hud' ? 'selected' : ''}>Tactical HUD Brackets</option>
          </select>
        </div>
        <div class="field">
          <label for="teRadius">Corner Radius (<span id="teRadiusVal">${Number(base.tokens.radius ?? 12)}</span>px)</label>
          <input id="teRadius" type="range" min="0" max="26" value="${Number(base.tokens.radius ?? 12)}" />
        </div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn" id="modalCancelBtn">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Theme' : 'Save & Apply Theme'}</button>
      </div>
    </form>
  `,
    { wide: true }
  );

  const collectDraft = () => {
    const name = document.getElementById('teName').value.trim() || 'Custom Theme';
    const fontId = document.getElementById('teFont').value;
    const pairing = FONT_PAIRINGS.find((p) => p.id === fontId) || FONT_PAIRINGS[0];
    const primary = document.getElementById('tePrimary').value;
    const surfaceEl = document.getElementById('teSurfaceEl').value;
    const bg = document.getElementById('teBg').value;
    const radius = Number(document.getElementById('teRadius').value);
    return validateThemeObject({
      id: isEdit ? base.id : slugifyThemeId(name),
      name,
      description: document.getElementById('teDesc').value.trim(),
      tokens: {
        bg,
        bgPattern: document.getElementById('tePattern').value,
        surface: document.getElementById('teSurface').value,
        surfaceElevated: surfaceEl,
        text: document.getElementById('teText').value,
        textMuted: document.getElementById('teMuted').value,
        primary,
        primaryText: getContrastText(primary),
        accent: document.getElementById('teAccent').value,
        border: document.getElementById('teBorder').value,
        fontHeading: pairing.heading,
        fontBody: pairing.body,
        radius,
        cardStyle: document.getElementById('teCard').value,
        bannerGradient: `linear-gradient(135deg, ${surfaceEl} 0%, ${bg} 100%)`
      }
    });
  };

  const form = document.getElementById('themeEditorForm');
  form.querySelectorAll('input, select').forEach((input) => {
    input.addEventListener('input', () => {
      if (input.type === 'color') {
        const span = input.nextElementSibling;
        if (span) span.textContent = input.value;
      }
      if (input.id === 'teRadius') {
        document.getElementById('teRadiusVal').textContent = input.value;
      }
      state.previewTheme = collectDraft();
      syncTheme();
    });
  });

  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  document.getElementById('modalCancelBtn').addEventListener('click', closeModal);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const draft = collectDraft();
      await store.saveTheme(draft);
      state.previewTheme = null;
      if (!isEdit) {
        if (state.siteSettings.themeMode === 'site_wide' && isAdmin()) {
          await store.updateSiteSettings({ defaultThemeId: draft.id });
        } else {
          await store.setUserTheme(draft.id);
        }
      }
      closeModal();
      await loadState();
      showToast(`Saved theme "${draft.name}".`, 'success');
    } catch (err) {
      showToast(err.message || 'Could not save theme.', 'error');
    }
  });
}

function colorField(id, label, value) {
  const safe = /^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? value : '#0f172a';
  return `
    <div class="field">
      <label for="${id}">${label}</label>
      <div class="color-input-wrap">
        <input id="${id}" type="color" value="${escapeHtml(safe)}" />
        <span>${escapeHtml(safe)}</span>
      </div>
    </div>
  `;
}

function openImportThemeModal() {
  openModal(`
    <div class="modal-header">
      <h3>Import Theme JSON</h3>
      <button class="btn btn-ghost btn-sm" id="modalCloseBtn">✕</button>
    </div>
    <p class="muted text-sm">Paste a theme JSON exported from this app (or written manually matching the token format).</p>
    <form id="importThemeForm" style="display:flex;flex-direction:column;gap:12px;">
      <textarea id="importJsonText" class="textarea" style="min-height:180px;font-family:ui-monospace,monospace;" placeholder='{ "name": "Neon Synth", "tokens": { "bg": "#0a041a", "primary": "#ff00c8" } }'></textarea>
      <div class="modal-footer">
        <button type="button" class="btn" id="modalCancelBtn">Cancel</button>
        <button type="submit" class="btn btn-primary">Import &amp; Apply</button>
      </div>
    </form>
  `);

  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  document.getElementById('modalCancelBtn').addEventListener('click', closeModal);
  document.getElementById('importThemeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(document.getElementById('importJsonText').value);
      const valid = validateThemeObject(parsed);
      await store.saveTheme(valid);
      if (state.siteSettings.themeMode === 'site_wide' && isAdmin()) {
        await store.updateSiteSettings({ defaultThemeId: valid.id });
      } else {
        await store.setUserTheme(valid.id);
      }
      closeModal();
      await loadState();
      showToast(`Imported "${valid.name}".`, 'success');
    } catch (err) {
      showToast(err.message || 'Invalid JSON theme.', 'error');
    }
  });
}

/* ---------- Global Event Listeners ---------- */
els.enterDemoBtn.addEventListener('click', async () => {
  store.setMode('demo');
  await loadState();
  showToast('Demo mode active — changes save locally.');
});

els.quickThemeSelect.addEventListener('change', (e) => {
  selectTheme(e.target.value);
});

els.demoRoleSelect.addEventListener('change', async (e) => {
  store.setDemoUserId(e.target.value);
  await loadState();
  showToast(`Switched to ${state.currentUser?.displayName || 'user'}.`);
});

els.notifyToggleBtn.addEventListener('click', async () => {
  if (typeof Notification === 'undefined') {
    showToast('Desktop notifications are not supported in this browser.', 'error');
    return;
  }
  if (isDesktopNotifyEnabled()) {
    localStorage.setItem(DESKTOP_NOTIFY_KEY, 'false');
    updateNotifyButton();
    showToast('Desktop notifications muted.');
    return;
  }
  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission === 'granted') {
    localStorage.setItem(DESKTOP_NOTIFY_KEY, 'true');
    updateNotifyButton();
    showToast('Desktop notifications enabled!', 'success');
    try {
      new Notification('Bounty Board', { body: 'You will be alerted when tasks or bounties change.' });
    } catch {
      // Ignore preview notification error
    }
  } else {
    showToast('Notifications blocked in browser settings.', 'error');
  }
});

function openVersionModal() {
  const builtLabel = versionInfo.builtAt
    ? new Date(versionInfo.builtAt).toLocaleString()
    : 'Local / Unbuilt';
  const modeText = store.mode === 'live'
    ? `Google Sheets Live · ${getPollIntervalSeconds()}s poll`
    : 'Local Demo Mode (Cross-Tab Live)';

  openModal(`
    <div class="modal-header">
      <h3>About &amp; Build Info</h3>
      <button class="btn btn-ghost btn-sm" id="modalCloseBtn">✕</button>
    </div>
    <div class="version-meta-grid">
      <div class="version-meta-label">Release / Tag</div>
      <div><strong>${escapeHtml(versionInfo.tag || 'v0.1.0')}</strong></div>

      <div class="version-meta-label">Commit SHA</div>
      <div class="version-sha-row">
        <code class="version-code">${escapeHtml(versionInfo.sha || 'local')}</code>
        ${
          versionInfo.fullSha
            ? `<button type="button" class="btn btn-sm" id="copyShaBtn">Copy full SHA</button>`
            : ''
        }
      </div>

      <div class="version-meta-label">Branch</div>
      <div><code class="version-code">${escapeHtml(versionInfo.branch || 'main')}</code></div>

      <div class="version-meta-label">Built At</div>
      <div class="muted">${escapeHtml(builtLabel)}</div>

      <div class="version-meta-label">Sync Mode</div>
      <div>${escapeHtml(modeText)}</div>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-primary" id="modalCancelBtn">Close</button>
    </div>
  `);

  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  document.getElementById('modalCancelBtn').addEventListener('click', closeModal);
  const copyBtn = document.getElementById('copyShaBtn');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(versionInfo.fullSha);
        showToast('Copied full commit SHA.', 'success');
      } catch {
        showToast(versionInfo.fullSha);
      }
    });
  }
}

async function loadVersionInfo() {
  try {
    const res = await fetch('version.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data && typeof data === 'object') {
      versionInfo = { ...versionInfo, ...data };
      if (els.versionBtn) {
        els.versionBtn.title = `${versionInfo.tag} · ${versionInfo.sha}`;
      }
    }
  } catch {
    // Keep default fallback when opened without version.json
  }
}

els.refreshBtn.addEventListener('click', async () => {
  await loadState();
  pulseSyncDot();
  showToast('Refreshed.');
});

if (els.versionBtn) {
  els.versionBtn.addEventListener('click', openVersionModal);
}

els.newTaskBtn.addEventListener('click', () => openTaskModal(null));

els.signOutBtn.addEventListener('click', async () => {
  stopLiveSync();
  await store.signOut();
  state.authenticated = false;
  lastDataVersion = null;
  renderAuthScreen('You have been signed out.');
});

// Pause/resume polling when switching browser tabs
document.addEventListener('visibilitychange', () => {
  if (!state.authenticated) return;
  if (!document.hidden && store.mode === 'live') {
    checkForRemoteUpdates();
  }
  renderChrome();
});

// Instant cross-tab live sync in Local Demo Mode
window.addEventListener('storage', (e) => {
  if (store.mode === 'demo' && state.authenticated && e.key === getLocalStateStorageKey()) {
    loadState({ silent: true, fromRemoteSync: true });
  }
});

els.modalRoot.addEventListener('click', (e) => {
  if (e.target === els.modalRoot) closeModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.modalRoot.classList.contains('hidden')) {
    closeModal();
  }
});

/* ---------- Init ---------- */
loadVersionInfo();
loadState({ silent: true });
