/**
 * Plug-and-Play Theme Engine
 * Defines built-in themes (Minimal Slate, Dark Gothic, Girly Barbie, Cyberpunk Drone),
 * validates imported/custom themes, and applies CSS custom properties globally.
 */

export const FONT_PAIRINGS = [
  {
    id: 'clean',
    label: 'Clean Modern (Inter)',
    heading: "'Inter', system-ui, -apple-system, sans-serif",
    body: "'Inter', system-ui, -apple-system, sans-serif"
  },
  {
    id: 'gothic',
    label: 'Editorial Gothic (Cinzel + Inter)',
    heading: "'Cinzel', Georgia, 'Times New Roman', serif",
    body: "'Inter', system-ui, -apple-system, sans-serif"
  },
  {
    id: 'barbie',
    label: 'Playful Glam (Fredoka + Quicksand)',
    heading: "'Fredoka', 'Quicksand', system-ui, sans-serif",
    body: "'Quicksand', system-ui, -apple-system, sans-serif"
  },
  {
    id: 'cyber',
    label: 'Tactical Drone (Orbitron + JetBrains Mono)',
    heading: "'Orbitron', 'JetBrains Mono', monospace",
    body: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace"
  },
  {
    id: 'serif',
    label: 'Classic Serif (Playfair Display + Inter)',
    heading: "'Playfair Display', Georgia, serif",
    body: "'Inter', system-ui, sans-serif"
  }
];

export const BUILT_IN_THEMES = [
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
      fontBody: "'Quicksand', system-ui, -apple-system, sans-serif",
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

export const DEFAULT_THEME_ID = 'minimal-slate';

export function cloneBuiltInThemes() {
  return BUILT_IN_THEMES.map((t) => ({
    ...t,
    tokens: { ...t.tokens }
  }));
}

export function slugifyThemeId(name) {
  return String(name || 'custom-theme')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || `theme-${Date.now()}`;
}

export function isLightColor(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6;
}

export function getContrastText(hex) {
  return isLightColor(hex) ? '#111827' : '#ffffff';
}

export function validateThemeObject(obj) {
  if (!obj || typeof obj !== 'object') {
    throw new Error('Theme must be a JSON object.');
  }
  const name = String(obj.name || '').trim();
  if (!name) throw new Error('Theme name is required.');
  const raw = obj.tokens && typeof obj.tokens === 'object' ? obj.tokens : {};
  const hexOr = (val, fallback) =>
    typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim() : fallback;

  const bg = hexOr(raw.bg, '#0f172a');
  const primary = hexOr(raw.primary, '#38bdf8');
  const accent = hexOr(raw.accent, '#818cf8');
  const surface = hexOr(raw.surface, '#162032');
  const surfaceElevated = hexOr(raw.surfaceElevated, surface);
  const radiusNum = Number.isFinite(Number(raw.radius))
    ? Math.max(0, Math.min(28, Number(raw.radius)))
    : 12;

  const allowedPatterns = ['none', 'velvet', 'sparkle', 'grid'];
  const allowedCards = ['clean', 'sharp-gold', 'glossy', 'hud'];

  const tokens = {
    bg,
    bgPattern: allowedPatterns.includes(raw.bgPattern) ? raw.bgPattern : 'none',
    surface,
    surfaceElevated,
    text: hexOr(raw.text, isLightColor(bg) ? '#1e293b' : '#f1f5f9'),
    textMuted: hexOr(raw.textMuted, isLightColor(bg) ? '#64748b' : '#94a3b8'),
    primary,
    primaryText: hexOr(raw.primaryText, getContrastText(primary)),
    accent,
    border: hexOr(raw.border, isLightColor(bg) ? '#cbd5e1' : '#273449'),
    success: hexOr(raw.success, '#34d399'),
    warning: hexOr(raw.warning, '#fbbf24'),
    danger: hexOr(raw.danger, '#fb7185'),
    fontHeading: typeof raw.fontHeading === 'string' && raw.fontHeading.trim()
      ? raw.fontHeading.trim()
      : FONT_PAIRINGS[0].heading,
    fontBody: typeof raw.fontBody === 'string' && raw.fontBody.trim()
      ? raw.fontBody.trim()
      : FONT_PAIRINGS[0].body,
    radius: radiusNum,
    cardStyle: allowedCards.includes(raw.cardStyle) ? raw.cardStyle : 'clean',
    bannerGradient: typeof raw.bannerGradient === 'string' && raw.bannerGradient.trim()
      ? raw.bannerGradient.trim()
      : `linear-gradient(135deg, ${surfaceElevated} 0%, ${bg} 100%)`,
    isLight: isLightColor(bg)
  };

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? slugifyThemeId(obj.id) : slugifyThemeId(name),
    name,
    description: String(obj.description || 'Custom user theme.').trim(),
    isBuiltIn: false,
    tokens
  };
}

export function resolveActiveTheme(themes, user, siteSettings) {
  const list = Array.isArray(themes) && themes.length ? themes : BUILT_IN_THEMES;
  const fallbackId = siteSettings?.defaultThemeId || DEFAULT_THEME_ID;
  const mode = siteSettings?.themeMode === 'site_wide' ? 'site_wide' : 'per_user';

  const desiredId =
    mode === 'site_wide'
      ? fallbackId
      : (user?.activeTheme || fallbackId);

  return (
    list.find((t) => t.id === desiredId) ||
    list.find((t) => t.id === fallbackId) ||
    list[0]
  );
}

export function applyTheme(theme) {
  if (!theme || !theme.tokens) return;
  const root = document.documentElement;
  const t = theme.tokens;

  root.style.setProperty('--bg', t.bg);
  root.style.setProperty('--surface', t.surface);
  root.style.setProperty('--surface-elevated', t.surfaceElevated || t.surface);
  root.style.setProperty('--text', t.text);
  root.style.setProperty('--text-muted', t.textMuted);
  root.style.setProperty('--primary', t.primary);
  root.style.setProperty('--primary-text', t.primaryText || getContrastText(t.primary));
  root.style.setProperty('--accent', t.accent);
  root.style.setProperty('--border', t.border);
  root.style.setProperty('--success', t.success || '#34d399');
  root.style.setProperty('--warning', t.warning || '#fbbf24');
  root.style.setProperty('--danger', t.danger || '#fb7185');
  root.style.setProperty('--font-heading', t.fontHeading);
  root.style.setProperty('--font-body', t.fontBody);
  root.style.setProperty('--radius', `${Number(t.radius ?? 12)}px`);
  root.style.setProperty('--radius-sm', `${Math.max(2, Math.round(Number(t.radius ?? 12) * 0.65))}px`);
  root.style.setProperty('--banner-gradient', t.bannerGradient || `linear-gradient(135deg, ${t.surfaceElevated}, ${t.bg})`);
  root.style.setProperty('--color-scheme', t.isLight ? 'light' : 'dark');

  root.dataset.themeId = theme.id;
  root.dataset.bgPattern = t.bgPattern || 'none';
  root.dataset.cardStyle = t.cardStyle || 'clean';
  root.dataset.themeMode = t.isLight ? 'light' : 'dark';
}
