# Bounty Board (\$0 Budget Task & Payout App)

A responsive Bounty Task Board built for **≤ 10 users** with:
- **\$0 hosting** on **Netlify** (zero build step)
- **\$0 database** powered by **Google Sheets + Google Apps Script**
- **Google Account Sign-In** (no passwords stored in your spreadsheet)
- **Full-screen plug-and-play Theme Engine**:
  - **Minimal Slate** *(default)*
  - **Dark Gothic** (obsidian black, antique gold, serif elegance)
  - **Girly Barbie** (blush pearl, hot pink, glossy curves, sparkles)
  - **Cyberpunk Drone** (void blue HUD, neon cyan, corner brackets, grid)
  - **Theme Studio** with live preview editor, duplicate, delete, and **JSON Import/Export**
  - **Per-User Choice** vs. **Site-Wide Lock** (Admin toggle)

---

## 1. Preview Immediately (Local Demo Mode)
Open `index.html` using any local server (or drag-and-drop this folder onto Netlify). With `config.js` left blank, the app runs in **Local Demo Mode** using `localStorage` with a built-in role switcher so you can test Admin & Member workflows, payouts, and themes right away.

---

## 2. Deploy to Netlify (\$0, ~2 minutes)
1. Push this repo (`c:\GitHub\task-app`) to GitHub (or use **Netlify Drop** at https://app.netlify.com/drop and drag the folder in).
2. If connecting via GitHub, Netlify automatically reads `netlify.toml` (no build command, publish directory `.`).
3. Note your live Netlify URL (e.g. `https://your-bounty-board.netlify.app`).

---

## 3. Connect Google Sheets Database (\$0, ~5 minutes)
1. Create a new **Google Sheet**.
2. Click **Extensions → Apps Script**.
3. Copy everything from `google-sheets/Code.gs` into the editor and save.
4. Select `setupSheet` in the function dropdown and click **Run** (approve the sheet permissions prompt).
   - This automatically creates the 5 tabs: `Users`, `Tasks`, `Themes`, `SiteSettings`, and `PayoutLogs`, and seeds the 4 built-in themes.
5. Open the **`Users`** tab and add your team's Google email addresses (≤ 10 rows). Make sure your row has `role = admin`.
6. Back in Apps Script, click **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - Click **Deploy** and copy the `/exec` URL.

---

## 4. Enable Google Account Sign-In (\$0, ~3 minutes)
1. Go to [Google Cloud Console](https://console.cloud.google.com/) → create a free project.
2. Open **APIs & Services → OAuth consent screen**:
   - Choose **External**, fill in app name & your email, and add your team's Gmail addresses as **Test users** (or publish).
3. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized JavaScript origins:** add your Netlify URL (e.g. `https://your-bounty-board.netlify.app`) and optionally `http://localhost:8080` for local testing.
4. Copy the generated **Client ID**.
5. Optional extra security: paste the Client ID into `GOOGLE_CLIENT_ID` at the top of `Code.gs` and redeploy the Apps Script Web App.

---

## 5. Wire `config.js` & Redeploy
Edit `config.js`:
```js
window.APP_CONFIG = {
  APP_NAME: 'Bounty Board',
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/YOUR_ID/exec',
  GOOGLE_CLIENT_ID: 'YOUR_CLIENT_ID.apps.googleusercontent.com',
  DEFAULT_THEME_ID: 'minimal-slate',
  CURRENCY_SYMBOL: '$',
  ALLOW_DEMO_FALLBACK: false
};
```
Commit/push to GitHub (or re-drop onto Netlify). Your live app is ready!
