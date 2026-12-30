/**
 * Bounty Board — Google Sheets + Google Apps Script Backend API ($0)
 * Option A Auth: Google Account Sign-In (no passwords stored in the sheet!)
 *
 * Setup:
 * 1. Create a new Google Sheet.
 * 2. Open Extensions -> Apps Script.
 * 3. Paste this entire file into Code.gs and save.
 * 4. Optionally set GOOGLE_CLIENT_ID below to strictly verify the token audience.
 * 5. Run `setupSheet()` once from the toolbar to create all 5 tabs + seed themes.
 * 6. Add your own Gmail address as the first Admin row in the `Users` tab.
 * 7. Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 8. Copy the Web App URL into `config.js` (APPS_SCRIPT_URL).
 */

const GOOGLE_CLIENT_ID = '844656958247-vh235pdukvokklds693jvlehgq5t6jcu.apps.googleusercontent.com'; // Verifies token audience
const DATA_VERSION_KEY = 'data_version';
const SESSION_TTL_SECONDS = 60 * 60 * 6; // 6 hours

const SHEET_DEFS = {
  Users: ['id', 'email', 'displayName', 'role', 'activeTheme', 'active'],
  Tasks: ['id', 'title', 'description', 'bounty', 'status', 'assignedTo', 'deadline', 'category', 'createdBy', 'createdAt', 'updatedAt'],
  Themes: ['id', 'name', 'description', 'isBuiltIn', 'tokensJson', 'createdBy', 'updatedAt'],
  SiteSettings: ['key', 'value'],
  PayoutLogs: ['id', 'taskId', 'userId', 'amount', 'method', 'note', 'paidBy', 'paidAt']
};

const BUILT_IN_THEMES_SEED = [
  {
    id: 'minimal-slate',
    name: 'Minimal Slate',
    description: 'Clean, modern slate dashboard with crisp borders and balanced contrast.',
    isBuiltIn: true,
    tokens: {
      bg: '#0f172a',
      bgPattern: 'none',
      surface: '#162032',
      surfaceElevated: '#1e293b',
      text: '#f1f5f9',
      textMuted: '#94a3b8',
      primary: '#38bdf8',
      primaryText: '#082f49',
      accent: '#818cf8',
      border: '#273449',
      success: '#34d399',
      warning: '#fbbf24',
      danger: '#fb7185',
      fontHeading: "'Inter', system-ui, -apple-system, sans-serif",
      fontBody: "'Inter', system-ui, -apple-system, sans-serif",
      radius: 12,
      cardStyle: 'clean',
      bannerGradient: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
      isLight: false
    }
  },
  {
    id: 'dark-gothic',
    name: 'Dark Gothic',
    description: 'Sleek obsidian black, antique gold filigree trim, crimson accents, and serif elegance.',
    isBuiltIn: true,
    tokens: {
      bg: '#070709',
      bgPattern: 'velvet',
      surface: '#100f14',
      surfaceElevated: '#17151c',
      text: '#f2ece1',
      textMuted: '#9e9585',
      primary: '#d4af37',
      primaryText: '#0a090c',
      accent: '#9b1c31',
      border: '#332b1e',
      success: '#5ea37a',
      warning: '#d19a3e',
      danger: '#c93c4f',
      fontHeading: "'Cinzel', Georgia, 'Times New Roman', serif",
      fontBody: "'Inter', system-ui, -apple-system, sans-serif",
      radius: 4,
      cardStyle: 'sharp-gold',
      bannerGradient: 'linear-gradient(135deg, #1c1318 0%, #09080c 60%, #1c160b 100%)',
      isLight: false
    }
  },
  {
    id: 'girly-barbie',
    name: 'Girly Barbie',
    description: 'Glossy bubblegum pink, blush pearl surfaces, sparkling accents, and rounded curves.',
    isBuiltIn: true,
    tokens: {
      bg: '#fff0f7',
      bgPattern: 'sparkle',
      surface: '#ffffff',
      surfaceElevated: '#ffe4f1',
      text: '#4a0d2f',
      textMuted: '#9c4e78',
      primary: '#ff1493',
      primaryText: '#ffffff',
      accent: '#ff69b4',
      border: '#ffc0de',
      success: '#16a37a',
      warning: '#e67e22',
      danger: '#e11d48',
      fontHeading: "'Fredoka', 'Quicksand', system-ui, sans-serif",
      fontBody: "'Quicksand', system-ui, sans-serif",
      radius: 20,
      cardStyle: 'glossy',
      bannerGradient: 'linear-gradient(135deg, #ff1493 0%, #ff69b4 55%, #ffb6d9 100%)',
      isLight: true
    }
  },
  {
    id: 'cyberpunk-drone',
    name: 'Cyberpunk Drone',
    description: 'Void blue HUD, neon cyan telemetry, tactical corner brackets, and scanline grid.',
    isBuiltIn: true,
    tokens: {
      bg: '#050811',
      bgPattern: 'grid',
      surface: '#0a1020',
      surfaceElevated: '#0f1830',
      text: '#e0faff',
      textMuted: '#6fa2b8',
      primary: '#00f5ff',
      primaryText: '#03131c',
      accent: '#ff2a85',
      border: '#123e54',
      success: '#00ffa6',
      warning: '#ffb800',
      danger: '#ff2a6d',
      fontHeading: "'Orbitron', 'JetBrains Mono', monospace",
      fontBody: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
      radius: 2,
      cardStyle: 'hud',
      bannerGradient: 'linear-gradient(135deg, #07192b 0%, #050811 55%, #230921 100%)',
      isLight: false
    }
  }
];

function setupSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEET_DEFS).forEach((name) => {
    const headers = SHEET_DEFS[name];
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(headers);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  });

  // Seed default SiteSettings if empty
  const settingsSheet = ss.getSheetByName('SiteSettings');
  if (settingsSheet.getLastRow() === 1) {
    settingsSheet.appendRow(['appTitle', 'Bounty Board']);
    settingsSheet.appendRow(['themeMode', 'per_user']);
    settingsSheet.appendRow(['defaultThemeId', 'minimal-slate']);
    settingsSheet.appendRow(['currencySymbol', '$']);
  }

  // Seed built-in themes if empty
  const themesSheet = ss.getSheetByName('Themes');
  if (themesSheet.getLastRow() === 1) {
    const now = new Date().toISOString();
    BUILT_IN_THEMES_SEED.forEach((t) => {
      themesSheet.appendRow([t.id, t.name, t.description, true, JSON.stringify(t.tokens), 'system', now]);
    });
  }

  // Seed placeholder admin row if Users tab is empty (replace email with yours!)
  const usersSheet = ss.getSheetByName('Users');
  if (usersSheet.getLastRow() === 1) {
    const ownerEmail = Session.getActiveUser().getEmail() || 'your-email@gmail.com';
    usersSheet.appendRow(['u-admin', ownerEmail, 'Admin', 'admin', 'minimal-slate', true]);
  }
}

function doGet() {
  return jsonResponse({ ok: true, data: { service: 'Bounty Board API', status: 'healthy' } });
}

function doPost(e) {
  try {
    const body = JSON.parse((e.postData && e.postData.contents) || '{}');
    const action = String(body.action || '');
    const token = String(body.token || '');
    const payload = body.payload || {};

    if (action === 'auth.google') {
      return jsonResponse({ ok: true, data: handleGoogleAuth(payload.idToken) });
    }
    if (action === 'auth.logout') {
      if (token) CacheService.getScriptCache().remove('sess_' + token);
      return jsonResponse({ ok: true, data: { signedOut: true } });
    }

    const user = requireAuth(token);

    switch (action) {
      case 'app.checkVersion':
        return jsonResponse({ ok: true, data: { version: getDataVersion() } });

      case 'app.bootstrap':
        return jsonResponse({ ok: true, data: buildBootstrap(user) });

      case 'task.create':
        requireAdmin(user);
        return jsonResponse({ ok: true, data: withLock(() => { const res = createTask(user, payload); bumpDataVersion(); return res; }) });

      case 'task.update':
        requireAdmin(user);
        return jsonResponse({ ok: true, data: withLock(() => { const res = updateTask(payload); bumpDataVersion(); return res; }) });

      case 'task.delete':
        requireAdmin(user);
        return jsonResponse({ ok: true, data: withLock(() => { const res = deleteTask(payload.taskId); bumpDataVersion(); return res; }) });

      case 'task.claim':
        return jsonResponse({ ok: true, data: withLock(() => { const res = claimTask(user, payload.taskId); bumpDataVersion(); return res; }) });

      case 'task.unclaim':
        return jsonResponse({ ok: true, data: withLock(() => { const res = unclaimTask(user, payload.taskId); bumpDataVersion(); return res; }) });

      case 'task.complete':
        return jsonResponse({ ok: true, data: withLock(() => { const res = completeTask(user, payload.taskId); bumpDataVersion(); return res; }) });

      case 'payout.markPaid':
        requireAdmin(user);
        return jsonResponse({ ok: true, data: withLock(() => { const res = markPaid(user, payload); bumpDataVersion(); return res; }) });

      case 'theme.setUserTheme':
        return jsonResponse({ ok: true, data: withLock(() => { const res = setUserTheme(user, payload.themeId); bumpDataVersion(); return res; }) });

      case 'theme.save':
        return jsonResponse({ ok: true, data: withLock(() => { const res = saveTheme(user, payload.theme); bumpDataVersion(); return res; }) });

      case 'theme.delete':
        return jsonResponse({ ok: true, data: withLock(() => { const res = deleteTheme(user, payload.themeId); bumpDataVersion(); return res; }) });

      case 'settings.update':
        requireAdmin(user);
        return jsonResponse({ ok: true, data: withLock(() => { const res = updateSettings(payload); bumpDataVersion(); return res; }) });

      default:
        return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
    }
  } catch (err) {
    return jsonResponse({
      ok: false,
      code: err.code || 'ERROR',
      error: err && err.message ? err.message : String(err)
    });
  }
}

/* ---------- Auth Helpers ---------- */
function handleGoogleAuth(idToken) {
  if (!idToken) throw new Error('Missing Google ID token.');
  const resp = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true }
  );
  if (resp.getResponseCode() !== 200) {
    throw new Error('Could not verify Google sign-in token.');
  }
  const info = JSON.parse(resp.getContentText());
  if (GOOGLE_CLIENT_ID && info.aud !== GOOGLE_CLIENT_ID) {
    throw new Error('Token audience mismatch.');
  }
  if (String(info.email_verified) !== 'true' || !info.email) {
    throw new Error('Google email is not verified.');
  }

  const email = String(info.email).trim().toLowerCase();
  const users = readObjects('Users');
  const match = users.find(
    (u) => String(u.email || '').trim().toLowerCase() === email && String(u.active).toLowerCase() !== 'false'
  );
  if (!match) {
    throw new Error('Your Google account (' + email + ') is not listed in the Users tab.');
  }

  const sessionToken = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('sess_' + sessionToken, match.id, SESSION_TTL_SECONDS);
  return { token: sessionToken, user: sanitizeUser(match) };
}

function requireAuth(token) {
  if (!token) {
    const err = new Error('Please sign in.');
    err.code = 'UNAUTHORIZED';
    throw err;
  }
  const userId = CacheService.getScriptCache().get('sess_' + token);
  if (!userId) {
    const err = new Error('Session expired. Please sign in again.');
    err.code = 'UNAUTHORIZED';
    throw err;
  }
  const user = readObjects('Users').find((u) => u.id === userId);
  if (!user || String(user.active).toLowerCase() === 'false') {
    const err = new Error('Account inactive or removed.');
    err.code = 'UNAUTHORIZED';
    throw err;
  }
  return sanitizeUser(user);
}

function requireAdmin(user) {
  if (String(user.role || '').toLowerCase() !== 'admin') {
    throw new Error('Admin access required for this action.');
  }
}

function sanitizeUser(u) {
  return {
    id: String(u.id),
    email: String(u.email),
    displayName: String(u.displayName || u.email),
    role: String(u.role || 'member').toLowerCase(),
    activeTheme: String(u.activeTheme || 'minimal-slate'),
    active: String(u.active).toLowerCase() !== 'false'
  };
}

/* ---------- Data Operations ---------- */
function buildBootstrap(currentUser) {
  const users = readObjects('Users').map(sanitizeUser).filter((u) => u.active);
  const tasks = readObjects('Tasks').map((t) => ({
    ...t,
    bounty: Number(t.bounty) || 0,
    assignedTo: String(t.assignedTo || ''),
    deadline: formatDateValue(t.deadline)
  }));
  const themes = readObjects('Themes').map((row) => {
    let tokens = {};
    try {
      tokens = JSON.parse(row.tokensJson || '{}');
    } catch (e) {
      tokens = {};
    }
    return {
      id: String(row.id),
      name: String(row.name),
      description: String(row.description || ''),
      isBuiltIn: String(row.isBuiltIn).toLowerCase() === 'true',
      tokens
    };
  });
  const payoutLogs = readObjects('PayoutLogs').map((p) => ({
    ...p,
    amount: Number(p.amount) || 0,
    paidAt: formatDateValue(p.paidAt)
  })).reverse();

  const settingsRows = readObjects('SiteSettings');
  const siteSettings = {
    appTitle: 'Bounty Board',
    themeMode: 'per_user',
    defaultThemeId: 'minimal-slate',
    currencySymbol: '$'
  };
  settingsRows.forEach((r) => {
    if (r.key) siteSettings[String(r.key)] = String(r.value || '');
  });

  return { version: getDataVersion(), currentUser, users, tasks, themes, payoutLogs, siteSettings };
}

function createTask(user, payload) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Tasks');
  const now = new Date().toISOString();
  const id = 't-' + Utilities.getUuid().slice(0, 8);
  const assignedTo = String(payload.assignedTo || '');
  const status = assignedTo ? 'assigned' : 'open';
  const row = [
    id,
    String(payload.title || '').trim(),
    String(payload.description || '').trim(),
    Math.max(0, Number(payload.bounty) || 0),
    status,
    assignedTo,
    String(payload.deadline || ''),
    String(payload.category || 'General').trim() || 'General',
    user.id,
    now,
    now
  ];
  sheet.appendRow(row);
  return { id, status };
}

function updateTask(payload) {
  const rowInfo = findRowById('Tasks', payload.taskId);
  if (!rowInfo) throw new Error('Task not found.');
  const sheet = rowInfo.sheet;
  const current = rowInfo.obj;
  const nextAssigned = payload.assignedTo !== undefined ? String(payload.assignedTo || '') : String(current.assignedTo || '');
  let nextStatus = payload.status || current.status;
  if (payload.assignedTo !== undefined && !payload.status) {
    if (!nextAssigned && (current.status === 'assigned' || current.status === 'claimed')) nextStatus = 'open';
    else if (nextAssigned && current.status === 'open') nextStatus = 'assigned';
  }
  const updated = [
    current.id,
    payload.title !== undefined ? String(payload.title).trim() : current.title,
    payload.description !== undefined ? String(payload.description).trim() : current.description,
    payload.bounty !== undefined ? Math.max(0, Number(payload.bounty) || 0) : Number(current.bounty) || 0,
    nextStatus,
    nextAssigned,
    payload.deadline !== undefined ? String(payload.deadline || '') : formatDateValue(current.deadline),
    payload.category !== undefined ? String(payload.category || 'General').trim() : current.category,
    current.createdBy,
    current.createdAt,
    new Date().toISOString()
  ];
  sheet.getRange(rowInfo.rowIndex, 1, 1, updated.length).setValues([updated]);
  return { id: current.id, status: nextStatus };
}

function deleteTask(taskId) {
  const rowInfo = findRowById('Tasks', taskId);
  if (!rowInfo) throw new Error('Task not found.');
  rowInfo.sheet.deleteRow(rowInfo.rowIndex);
  return { deleted: taskId };
}

function claimTask(user, taskId) {
  const rowInfo = findRowById('Tasks', taskId);
  if (!rowInfo) throw new Error('Task not found.');
  if (String(rowInfo.obj.status) !== 'open') {
    throw new Error('This bounty has already been claimed.');
  }
  setTaskField(rowInfo, 'status', 'claimed');
  setTaskField(rowInfo, 'assignedTo', user.id);
  setTaskField(rowInfo, 'updatedAt', new Date().toISOString());
  return { id: taskId, status: 'claimed' };
}

function unclaimTask(user, taskId) {
  const rowInfo = findRowById('Tasks', taskId);
  if (!rowInfo) throw new Error('Task not found.');
  const isOwner = String(rowInfo.obj.assignedTo) === user.id;
  if (!isOwner && user.role !== 'admin') throw new Error('Only the assignee or Admin can release this task.');
  setTaskField(rowInfo, 'status', 'open');
  setTaskField(rowInfo, 'assignedTo', '');
  setTaskField(rowInfo, 'updatedAt', new Date().toISOString());
  return { id: taskId, status: 'open' };
}

function completeTask(user, taskId) {
  const rowInfo = findRowById('Tasks', taskId);
  if (!rowInfo) throw new Error('Task not found.');
  const isOwner = String(rowInfo.obj.assignedTo) === user.id;
  if (!isOwner && user.role !== 'admin') throw new Error('Only the assignee or Admin can mark this done.');
  setTaskField(rowInfo, 'status', 'pending_payout');
  setTaskField(rowInfo, 'updatedAt', new Date().toISOString());
  return { id: taskId, status: 'pending_payout' };
}

function markPaid(user, payload) {
  const rowInfo = findRowById('Tasks', payload.taskId);
  if (!rowInfo) throw new Error('Task not found.');
  setTaskField(rowInfo, 'status', 'paid');
  setTaskField(rowInfo, 'updatedAt', new Date().toISOString());

  const logSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('PayoutLogs');
  const logId = 'p-' + Utilities.getUuid().slice(0, 8);
  const paidAt = new Date().toISOString().slice(0, 10);
  logSheet.appendRow([
    logId,
    rowInfo.obj.id,
    String(rowInfo.obj.assignedTo || ''),
    Number(rowInfo.obj.bounty) || 0,
    String(payload.method || 'Venmo'),
    String(payload.note || '').trim(),
    user.id,
    paidAt
  ]);
  return { id: logId, paidAt };
}

function setUserTheme(user, themeId) {
  const rowInfo = findRowById('Users', user.id);
  if (!rowInfo) throw new Error('User row not found.');
  const col = SHEET_DEFS.Users.indexOf('activeTheme') + 1;
  rowInfo.sheet.getRange(rowInfo.rowIndex, col).setValue(String(themeId || 'minimal-slate'));
  return { themeId };
}

function saveTheme(user, theme) {
  if (!theme || !theme.id || !theme.name) throw new Error('Invalid theme object.');
  const existing = findRowById('Themes', theme.id);
  const now = new Date().toISOString();
  if (existing) {
    if (String(existing.obj.isBuiltIn).toLowerCase() === 'true') {
      throw new Error('Built-in themes cannot be overwritten. Duplicate it first.');
    }
    existing.sheet.getRange(existing.rowIndex, 1, 1, 7).setValues([[
      theme.id,
      theme.name,
      theme.description || '',
      false,
      JSON.stringify(theme.tokens || {}),
      existing.obj.createdBy || user.id,
      now
    ]]);
  } else {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Themes');
    sheet.appendRow([
      theme.id,
      theme.name,
      theme.description || '',
      false,
      JSON.stringify(theme.tokens || {}),
      user.id,
      now
    ]);
  }
  return { id: theme.id };
}

function deleteTheme(user, themeId) {
  const existing = findRowById('Themes', themeId);
  if (!existing) throw new Error('Theme not found.');
  if (String(existing.obj.isBuiltIn).toLowerCase() === 'true') {
    throw new Error('Built-in themes cannot be deleted.');
  }
  existing.sheet.deleteRow(existing.rowIndex);
  return { deleted: themeId };
}

function updateSettings(payload) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('SiteSettings');
  const rows = readObjects('SiteSettings');
  Object.keys(payload).forEach((key) => {
    const idx = rows.findIndex((r) => String(r.key) === key);
    if (idx >= 0) {
      sheet.getRange(idx + 2, 2).setValue(String(payload[key]));
    } else {
      sheet.appendRow([key, String(payload[key])]);
    }
  });
  return payload;
}

/* ---------- Sheet Helpers ---------- */
function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function readObjects(sheetName) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  return values.map((row) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[String(h)] = row[i];
    });
    return obj;
  });
}

function findRowById(sheetName, id) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]) === String(id)) {
      const obj = {};
      headers.forEach((h, colIdx) => {
        obj[String(h)] = values[i][colIdx];
      });
      return { sheet, rowIndex: i + 2, obj };
    }
  }
  return null;
}

function setTaskField(rowInfo, field, value) {
  const col = SHEET_DEFS.Tasks.indexOf(field) + 1;
  if (col > 0) rowInfo.sheet.getRange(rowInfo.rowIndex, col).setValue(value);
}

function formatDateValue(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val);
}

function getDataVersion() {
  const cache = CacheService.getScriptCache();
  let v = cache.get(DATA_VERSION_KEY);
  if (v) return v;
  const props = PropertiesService.getScriptProperties();
  v = props.getProperty(DATA_VERSION_KEY);
  if (!v) {
    v = String(Date.now());
    props.setProperty(DATA_VERSION_KEY, v);
  }
  cache.put(DATA_VERSION_KEY, v, 21600);
  return v;
}

function bumpDataVersion() {
  const v = String(Date.now());
  try {
    CacheService.getScriptCache().put(DATA_VERSION_KEY, v, 21600);
  } catch (e) {
    // Ignore cache write errors
  }
  try {
    PropertiesService.getScriptProperties().setProperty(DATA_VERSION_KEY, v);
  } catch (e) {
    // Ignore properties write errors
  }
  return v;
}

/**
 * Simple trigger: automatically runs whenever a user edits cells directly
 * inside the Google Sheet UI, so connected apps pick up manual edits too.
 */
function onEdit() {
  bumpDataVersion();
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
