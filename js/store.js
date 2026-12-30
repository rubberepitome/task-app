import { createSeedState } from './seed.js';
import { cloneBuiltInThemes, DEFAULT_THEME_ID } from './themes.js';

const LOCAL_STATE_KEY = 'bounty_board_demo_state_v1';
const LOCAL_VERSION_KEY = 'bounty_board_demo_version_v1';
const DEMO_USER_KEY = 'bounty_board_demo_user_v1';
const SESSION_TOKEN_KEY = 'bounty_board_session_token_v1';

function getConfig() {
  return window.APP_CONFIG || {};
}

export function isLiveConfigured() {
  const cfg = getConfig();
  return Boolean(cfg.APPS_SCRIPT_URL && cfg.APPS_SCRIPT_URL.trim());
}

export function isGoogleAuthConfigured() {
  const cfg = getConfig();
  return Boolean(cfg.GOOGLE_CLIENT_ID && cfg.GOOGLE_CLIENT_ID.trim());
}

function readLocalState() {
  try {
    const raw = localStorage.getItem(LOCAL_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.tasks) && Array.isArray(parsed.users)) {
        if (!Array.isArray(parsed.themes) || !parsed.themes.length) {
          parsed.themes = cloneBuiltInThemes();
        }
        if (!Array.isArray(parsed.payoutLogs)) {
          parsed.payoutLogs = [];
        }
        if (!parsed.siteSettings) {
          parsed.siteSettings = {
            appTitle: getConfig().APP_NAME || 'Bounty Board',
            themeMode: 'per_user',
            defaultThemeId: getConfig().DEFAULT_THEME_ID || DEFAULT_THEME_ID,
            currencySymbol: getConfig().CURRENCY_SYMBOL || '$'
          };
        }
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read local state, resetting demo seed.', err);
  }
  const seed = createSeedState();
  writeLocalState(seed);
  return seed;
}

function writeLocalState(state) {
  localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(state));
  localStorage.setItem(LOCAL_VERSION_KEY, String(Date.now()));
}

export function getLocalStateStorageKey() {
  return LOCAL_STATE_KEY;
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

async function callAppsScript(action, payload = {}, token = null) {
  const url = (getConfig().APPS_SCRIPT_URL || '').trim();
  if (!url) throw new Error('APPS_SCRIPT_URL is not configured in config.js.');

  const sessionToken = token !== null ? token : localStorage.getItem(SESSION_TOKEN_KEY) || '';
  const response = await fetch(url, {
    method: 'POST',
    // Use text/plain to avoid CORS preflight failures on Google Apps Script Web Apps
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, token: sessionToken, payload })
  });

  if (!response.ok) {
    throw new Error(`Server responded with status ${response.status}.`);
  }

  const data = await response.json();
  if (!data || data.ok === false) {
    const err = new Error(data?.error || 'Request failed.');
    err.code = data?.code;
    throw err;
  }
  return data.data;
}

export class BountyStore {
  constructor() {
    this.mode = isLiveConfigured() ? 'live' : 'demo';
  }

  setMode(mode) {
    this.mode = mode === 'live' && isLiveConfigured() ? 'live' : 'demo';
  }

  getToken() {
    return localStorage.getItem(SESSION_TOKEN_KEY) || '';
  }

  clearSession() {
    localStorage.removeItem(SESSION_TOKEN_KEY);
  }

  getDemoUserId() {
    return localStorage.getItem(DEMO_USER_KEY) || 'u-admin';
  }

  setDemoUserId(userId) {
    localStorage.setItem(DEMO_USER_KEY, userId);
  }

  async signInWithGoogle(idToken) {
    const result = await callAppsScript('auth.google', { idToken }, '');
    if (result?.token) {
      localStorage.setItem(SESSION_TOKEN_KEY, result.token);
    }
    this.mode = 'live';
    return result;
  }

  async signOut() {
    if (this.mode === 'live' && this.getToken()) {
      try {
        await callAppsScript('auth.logout', {});
      } catch {
        // Ignore network errors on logout
      }
    }
    this.clearSession();
  }

  async checkVersion() {
    if (this.mode === 'live') {
      const token = this.getToken();
      if (!token) return null;
      const res = await callAppsScript('app.checkVersion', {}, token);
      return res?.version ? String(res.version) : null;
    }
    return localStorage.getItem(LOCAL_VERSION_KEY) || '0';
  }

  async bootstrap() {
    if (this.mode === 'live') {
      const token = this.getToken();
      if (!token) {
        return { authenticated: false };
      }
      const data = await callAppsScript('app.bootstrap', {}, token);
      return { authenticated: true, ...data };
    }

    const state = readLocalState();
    let currentUserId = this.getDemoUserId();
    let currentUser = state.users.find((u) => u.id === currentUserId);
    if (!currentUser) {
      currentUser = state.users[0];
      this.setDemoUserId(currentUser.id);
    }
    return {
      authenticated: true,
      version: localStorage.getItem(LOCAL_VERSION_KEY) || '0',
      currentUser,
      ...state
    };
  }

  async resetDemoData() {
    const seed = createSeedState();
    writeLocalState(seed);
    this.setDemoUserId('u-admin');
    return this.bootstrap();
  }

  async createTask(payload) {
    if (this.mode === 'live') {
      return callAppsScript('task.create', payload);
    }
    const state = readLocalState();
    const now = new Date().toISOString();
    const assignedTo = payload.assignedTo || '';
    const task = {
      id: uid('t'),
      title: String(payload.title || '').trim(),
      description: String(payload.description || '').trim(),
      bounty: Math.max(0, Number(payload.bounty) || 0),
      status: assignedTo ? 'assigned' : 'open',
      assignedTo,
      deadline: payload.deadline || '',
      category: String(payload.category || 'General').trim() || 'General',
      createdBy: this.getDemoUserId(),
      createdAt: now,
      updatedAt: now
    };
    state.tasks.unshift(task);
    writeLocalState(state);
    return task;
  }

  async updateTask(taskId, updates) {
    if (this.mode === 'live') {
      return callAppsScript('task.update', { taskId, ...updates });
    }
    const state = readLocalState();
    const idx = state.tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) throw new Error('Task not found.');
    const current = state.tasks[idx];
    const nextAssigned = updates.assignedTo !== undefined ? updates.assignedTo : current.assignedTo;
    let nextStatus = updates.status || current.status;
    if (updates.assignedTo !== undefined && !updates.status) {
      if (!nextAssigned && (current.status === 'assigned' || current.status === 'claimed')) {
        nextStatus = 'open';
      } else if (nextAssigned && current.status === 'open') {
        nextStatus = 'assigned';
      }
    }
    state.tasks[idx] = {
      ...current,
      ...updates,
      bounty: updates.bounty !== undefined ? Math.max(0, Number(updates.bounty) || 0) : current.bounty,
      assignedTo: nextAssigned,
      status: nextStatus,
      updatedAt: new Date().toISOString()
    };
    writeLocalState(state);
    return state.tasks[idx];
  }

  async deleteTask(taskId) {
    if (this.mode === 'live') {
      return callAppsScript('task.delete', { taskId });
    }
    const state = readLocalState();
    state.tasks = state.tasks.filter((t) => t.id !== taskId);
    writeLocalState(state);
    return { deleted: taskId };
  }

  async claimTask(taskId) {
    if (this.mode === 'live') {
      return callAppsScript('task.claim', { taskId });
    }
    const state = readLocalState();
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('Task not found.');
    if (task.status !== 'open') throw new Error('This bounty has already been claimed.');
    task.status = 'claimed';
    task.assignedTo = this.getDemoUserId();
    task.updatedAt = new Date().toISOString();
    writeLocalState(state);
    return task;
  }

  async unclaimTask(taskId) {
    if (this.mode === 'live') {
      return callAppsScript('task.unclaim', { taskId });
    }
    const state = readLocalState();
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('Task not found.');
    task.status = 'open';
    task.assignedTo = '';
    task.updatedAt = new Date().toISOString();
    writeLocalState(state);
    return task;
  }

  async completeTask(taskId) {
    if (this.mode === 'live') {
      return callAppsScript('task.complete', { taskId });
    }
    const state = readLocalState();
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('Task not found.');
    task.status = 'pending_payout';
    task.updatedAt = new Date().toISOString();
    writeLocalState(state);
    return task;
  }

  async markPaid(taskId, method, note) {
    if (this.mode === 'live') {
      return callAppsScript('payout.markPaid', { taskId, method, note });
    }
    const state = readLocalState();
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('Task not found.');
    task.status = 'paid';
    task.updatedAt = new Date().toISOString();
    const log = {
      id: uid('p'),
      taskId: task.id,
      userId: task.assignedTo,
      amount: Number(task.bounty) || 0,
      method: method || 'Venmo',
      note: String(note || '').trim(),
      paidBy: this.getDemoUserId(),
      paidAt: new Date().toISOString().slice(0, 10)
    };
    state.payoutLogs.unshift(log);
    writeLocalState(state);
    return log;
  }

  async setUserTheme(themeId) {
    if (this.mode === 'live') {
      return callAppsScript('theme.setUserTheme', { themeId });
    }
    const state = readLocalState();
    const user = state.users.find((u) => u.id === this.getDemoUserId());
    if (user) {
      user.activeTheme = themeId;
      writeLocalState(state);
    }
    return { themeId };
  }

  async saveTheme(themeObj) {
    if (this.mode === 'live') {
      return callAppsScript('theme.save', { theme: themeObj });
    }
    const state = readLocalState();
    const idx = state.themes.findIndex((t) => t.id === themeObj.id);
    if (idx >= 0) {
      if (state.themes[idx].isBuiltIn) {
        throw new Error('Built-in themes cannot be overwritten. Duplicate it to customize.');
      }
      state.themes[idx] = { ...themeObj, isBuiltIn: false };
    } else {
      state.themes.push({ ...themeObj, isBuiltIn: false });
    }
    writeLocalState(state);
    return themeObj;
  }

  async deleteTheme(themeId) {
    if (this.mode === 'live') {
      return callAppsScript('theme.delete', { themeId });
    }
    const state = readLocalState();
    const target = state.themes.find((t) => t.id === themeId);
    if (!target) throw new Error('Theme not found.');
    if (target.isBuiltIn) throw new Error('Built-in themes cannot be deleted.');
    state.themes = state.themes.filter((t) => t.id !== themeId);
    const fallbackId = state.siteSettings.defaultThemeId === themeId
      ? DEFAULT_THEME_ID
      : state.siteSettings.defaultThemeId;
    state.siteSettings.defaultThemeId = fallbackId;
    state.users.forEach((u) => {
      if (u.activeTheme === themeId) u.activeTheme = fallbackId;
    });
    writeLocalState(state);
    return { deleted: themeId };
  }

  async updateSiteSettings(updates) {
    if (this.mode === 'live') {
      return callAppsScript('settings.update', updates);
    }
    const state = readLocalState();
    state.siteSettings = { ...state.siteSettings, ...updates };
    writeLocalState(state);
    return state.siteSettings;
  }
}
