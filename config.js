// Bounty Task Board Configuration
// Leave APPS_SCRIPT_URL and GOOGLE_CLIENT_ID empty to run in instant Local Demo Mode.
// When ready to go live with Google Sheets + Google Sign-In, paste both values below.
// See README.md for the 5-minute setup guide.

window.APP_CONFIG = {
  APP_NAME: 'Bounty Board',
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbzmNE12t4jtJLkL_OWe3penkoYUDqWtmJvBmO7-ohKYKUv_x-lIPMS_p5CUAKUbJ7yu/exec',
  GOOGLE_CLIENT_ID: '844656958247-vh235pdukvokklds693jvlehgq5t6jcu.apps.googleusercontent.com',     // e.g. '1234567890-abcdef.apps.googleusercontent.com'
  DEFAULT_THEME_ID: 'minimal-slate',
  CURRENCY_SYMBOL: '$',
  ALLOW_DEMO_FALLBACK: false, // Set to false in production once Google Sheets is connected
  POLL_INTERVAL_MS: 12000     // Check for updates every 12 seconds while tab is active
};
