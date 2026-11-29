# Briefkasten

A personal, offline-first PWA for tracking monthly letter subscriptions from overseas.
Every letter is filed under the **month it belongs to** (its issue month), not the month it arrived.
The app computes which issues are still legitimately in transit and which are overdue.

- Vanilla HTML/CSS/JavaScript (ES modules). No framework, no build step, no runtime dependencies.
- All data lives in your browser's IndexedDB. No backend, no account, no sync. Use **Settings → Export** for backups.
- Hosted as static files on Cloudflare Pages.

## Project layout

```
public/              ← everything that gets deployed (Cloudflare Pages output directory)
  index.html
  manifest.webmanifest   PWA manifest (name, icons, standalone display)
  sw.js                  service worker: network-first, falls back to cache offline
  _headers               Cloudflare Pages headers (no-cache for sw.js / index.html)
  icons/                 app icons (SVG sources + rendered PNGs)
  css/app.css
  js/
    app.js           bootstrap + hash router
    dates.js         pure YYYY-MM / YYYY-MM-DD calendar maths (timezone-safe)
    status.js        pure status algorithm (upcoming / in transit / overdue)
    model.js         record factories + validation
    db.js            IndexedDB layer
    backup-core.js   pure backup validation + merge logic
    backup.js        export to / import from one JSON file (photos as base64)
    photos.js        client-side photo resize (max 1600px, JPEG 0.8)
    views/           screens
tests/               node --test unit tests (not deployed)
package.json         only defines the test script; no dependencies
```

## Using the app

- **Month** (home): every subscription for the chosen month with its status. Switch between *By issue month* and *By arrival date*.
- **Overdue**: everything past its expected arrival date, oldest first. The tab shows a count.
- **Letters**: your subscriptions. Open one for its month grid, and tap any month to log it.
- **Logging a month**: choose Received (with arrival date, default today), Lost or Skipped. Optionally add the *theme of the month* and photos.
  Writing a theme or adding a photo to an unlogged month marks it received.
- **Settings**: backup, storage usage, erase all data.

### Backups
Settings → **Export backup** creates one `.json` file with everything, photos included.
On iPhone, choose **Save to Files** (e.g. iCloud Drive). Settings → **Import backup** shows what's in the file and lets you **merge** or **replace**.
Backups contain your personal data: keep them out of this repository (they're gitignored).

## How the status works

For every subscription and every issue month from `startMonth` to `min(endMonth, current month)`:

1. **Mail date** = the `mailDay` in that month, clamped to the month's last day (31 → 30 Nov). If the mail day is unknown, the last day of the month.
2. **Expected by** = mail date + `transitWeeks × 7` days.
3. If you have logged that month (received / lost / skipped), that wins. Otherwise:
   - today before the mail date → 📭 **upcoming**
   - today up to and including *expected by* → 🚚 **in transit**
   - later → ⚠️ **overdue** (since *expected by* + 1 day)

"Today" is the calendar date in Europe/Vienna. All date maths runs on calendar dates, never on UTC timestamps.
Computed statuses are never stored, so changing a subscription's transit time or mail day updates every past month immediately.

## Run locally

Any static file server works. Serve the `public/` folder, for example:

```sh
# Python (preinstalled on macOS/Linux)
python3 -m http.server 8080 --directory public

# or Node
npx serve public -l 8080
```

Then open <http://localhost:8080>.

Use `http://localhost`, not a `file://` URL: ES modules, IndexedDB and service workers need a proper origin.
To try it on your phone over Wi-Fi, use `http://<your-computer-ip>:8080`. Service workers and installing only work on `localhost` or HTTPS, so the full PWA experience on a phone needs the deployed Cloudflare URL.

### Adding files
`public/sw.js` lists every file to precache for offline use (`PRECACHE`). When you add a new JS/CSS/image file, add it there too.

## Run tests

Needs Node.js 20 or newer (uses the built-in test runner, nothing to install):

```sh
npm test          # same as: node --test
```

The tests cover the calendar maths, the status algorithm and backup merging: month-end clamping, unknown mail day, leap years, year boundaries, end month, editions overriding the computed status, and retroactive transit-time changes.

## Branches and releases

- **`main` is production.** Every push to `main` deploys automatically to the live site.
- All development happens on feature branches. Cloudflare builds a **preview URL** for every push to a feature branch.
- "Move to prod" = merge the feature branch into `main`, which triggers the production deploy.

## Deploy to Cloudflare Pages (Git integration, step by step)

This is a one-time setup. After that, every push to `main` updates the live app automatically, and nothing needs to run on your computer.
Every step works in a phone browser, but a desktop screen is more comfortable.

### 1. Create a Cloudflare account
1. Go to <https://dash.cloudflare.com/sign-up> and sign up (the free plan is enough).
2. Confirm your email address.

### 2. Create the Pages project and connect GitHub
1. In the Cloudflare dashboard, open **Workers & Pages** in the left sidebar. On a phone, open the ☰ menu first.
2. Click **Create** (or **Create application**), then choose the **Pages** tab and **Connect to Git** / **Import an existing Git repository**.
   Make sure it's *Pages*, not *Workers*: Pages is the one with "build output directory" settings.
3. Choose **GitHub** and click **Connect GitHub**. GitHub asks you to install the *Cloudflare Workers and Pages* app:
   - choose your account,
   - pick **Only select repositories**, select **`Briefkasten`**,
   - click **Install & Authorize**.
4. Back in Cloudflare, select the **Briefkasten** repository and click **Begin setup**.

### 3. Build settings
Enter exactly these values:

| Setting | Value |
|---|---|
| Project name | `briefkasten` (this becomes `briefkasten.pages.dev`; if taken, pick another) |
| Production branch | `main` |
| Framework preset | `None` |
| Build command | *(leave empty)* |
| Build output directory | `public` |
| Root directory (advanced) | *(leave empty)* |
| Environment variables | *(none)* |

Click **Save and Deploy**. The first deploy takes under a minute. If `main` doesn't contain the app yet (nothing has been moved to prod), the first production deploy just publishes the initial commit, and the next merge into `main` replaces it.

### 4. Check that automatic deploys are on
1. Open the project → **Settings** → **Builds & deployments** (sometimes shown as **Build** → **Branch control**).
2. **Production branch:** `main`, with **automatic deployments enabled**.
3. **Preview branches:** *All non-production branches*. Every feature branch then gets its own URL like `https://<branch-name>.briefkasten.pages.dev`, so you can test before moving to prod.

### 5. Open and install the app
1. Open `https://briefkasten.pages.dev` (or the name you chose).
2. **iPhone (Safari):** Share button → **Add to Home Screen**.
   **Android (Chrome):** ⋮ menu → **Install app** / **Add to Home screen**.
3. Open it once while online. After that it works offline.
4. Updates: when you open the app while online it loads the newest version automatically. If you don't see a change, close the app fully and open it again.

### Day-to-day releases
1. Work is pushed to a feature branch, and Cloudflare posts a preview URL. Find it under **Workers & Pages → briefkasten → Deployments**.
2. Test on the preview URL.
3. Say "move to prod": the feature branch is merged into `main`, and Cloudflare deploys it to the live URL within about a minute.
4. To roll back: **Deployments** → pick an earlier production deployment → ⋯ → **Rollback to this deployment**.

> ⚠️ Your data lives on your device, separately for each URL (origin). The preview URL and the live URL have **separate** data, and so do the home-screen app and the browser tab on iOS.
> Keep using the same live URL or installed app for your real data, and export a backup now and then.

### Optional: custom domain
Project → **Custom domains** → **Set up a custom domain** and follow the DNS instructions.
Data does not carry over between domains. Export from the old URL and import on the new one.
