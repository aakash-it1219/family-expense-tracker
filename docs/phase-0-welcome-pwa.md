# Phase 0 — Welcome screen as an installable PWA

| | |
|---|---|
| **Status** | In progress |
| **Last updated** | 2026-12-05 |
| **Goal** | A single "Welcome to Family Expense Manager" screen that installs on an iPhone (and Android) as a PWA |
| **Related** | [architecture.md](architecture.md) |

---

## 1. Why this phase

Before building login, expenses or the API, we prove the hardest platform part end to end: **a page that installs on a phone, opens full screen with its own icon, and still opens when offline.** Everything later is built on top of this shell.

## 2. Scope

**In scope**

- A monorepo skeleton (pnpm workspaces) matching [architecture.md §6](architecture.md#6-repository-layout), with only `apps/web` for now.
- `apps/web`: React + TypeScript + Vite + Tailwind CSS.
- One screen: app name, a short welcome line, and install guidance.
- PWA setup with `vite-plugin-pwa`: web app manifest, service worker, offline app shell.
- App icons for iOS and Android, generated from a single SVG.
- iOS-specific install hints ("Share → Add to Home Screen"), since iOS has no install button.
- Free HTTPS hosting so the PWA can be installed from a real phone.

**Out of scope (later phases)**

- API, database, login, Docker, VPS, CI/CD deploy to staging/prod.

## 3. How installing works on iPhone vs Android

| | iPhone / iPad (Safari) | Android (Chrome) |
|---|---|---|
| Install trigger | **Manual only:** Share button → *Add to Home Screen* | Browser shows an install prompt; we can also show our own *Install* button (`beforeinstallprompt`) |
| Requirements | HTTPS, manifest, `apple-touch-icon` | HTTPS, manifest with 192 + 512 px icons, service worker |
| Opens as | Full screen app (`display: standalone`) | Full screen app |
| Notes | Only Safari (and, since iOS 17.4 outside the EU, some other browsers) can add to Home Screen. No install prompt API exists, so the app must **explain** the steps. | Works on any HTTPS host |

**HTTPS is required.** A phone cannot install the app from `http://192.168.x.x:5173`. So we need an HTTPS URL; see §6.

## 4. The welcome screen

```
┌────────────────────────────┐
│          [app icon]        │
│                            │
│  Welcome to                │
│  Family Expense Manager    │
│                            │
│  Track your family's       │
│  spending in one place.    │
│                            │
│ ┌────────────────────────┐ │
│ │ Install on your phone  │ │  ← changes by device:
│ │ 1. Tap Share  ⬆        │ │     iPhone: Share → Add to Home Screen
│ │ 2. Add to Home Screen  │ │     Android: [Install app] button
│ └────────────────────────┘ │     Already installed: "You're all set ✓"
└────────────────────────────┘
```

Behaviour:

- **Already installed** (opened from the Home Screen, `display-mode: standalone`): hide install help, show "You're all set".
- **iPhone in Safari**: show the two-step Share → Add to Home Screen guide.
- **Android / desktop Chrome**: show an *Install app* button wired to `beforeinstallprompt`.
- **Other**: show generic text ("Use your browser menu to install").
- Respects iPhone safe areas (notch / home bar) and light/dark mode.

## 5. Implementation steps

| # | Step | Output |
|---|---|---|
| 1 | Use Node 24 LTS (`.nvmrc`), enable pnpm via Corepack | Consistent toolchain |
| 2 | Root `package.json` + `pnpm-workspace.yaml` | Monorepo skeleton |
| 3 | Scaffold `apps/web` (Vite + React + TS) | Dev server runs |
| 4 | Add Tailwind CSS (`@tailwindcss/vite`) | Mobile-first styling |
| 5 | Build the welcome screen + `useInstallState` hook (detects iOS / Android / installed) | The screen in §4 |
| 6 | Add `vite-plugin-pwa`: manifest (name, short name, colors, `display: standalone`, `start_url`), auto-updating service worker, precached app shell | Installable, works offline |
| 7 | Generate icons from `public/logo.svg` with `@vite-pwa/assets-generator` (192, 512, maskable, `apple-touch-icon` 180) | Correct icons on both platforms |
| 8 | iOS meta tags: `apple-mobile-web-app-capable`, status bar style, title, `viewport-fit=cover` | Proper full-screen look on iPhone |
| 9 | Verify locally: `pnpm build && pnpm preview`, Chrome DevTools → Application → Manifest / Service worker, Lighthouse PWA checks | No manifest or SW errors |
| 10 | Deploy to HTTPS (§6) and install on iPhone | App icon on Home Screen |

## 6. Getting it onto your iPhone

Pick one. Option A is the recommended path for Phase 0.

| Option | How | Pros | Cons |
|---|---|---|---|
| **A. GitHub Pages** (recommended) | GitHub Action builds `apps/web` and publishes `dist/` on every push to `main`. URL: `https://aakash-it1219.github.io/family-expense-tracker/` | Free, permanent HTTPS URL, no server | Needs the repo push fixed first; free Pages requires a public repo (or GitHub Pro); app is served under a `/family-expense-tracker/` sub-path (Vite `base` handles it) |
| B. Temporary tunnel | `pnpm preview` + `cloudflared tunnel --url http://localhost:4173` | Instant, no push needed | URL changes every run; the installed app stops working when the laptop is off |
| C. VPS (final target) | Caddy on the VPS from architecture.md | The real production setup | Comes later with Docker + CI/CD |

### Install steps on iPhone

1. Open the HTTPS URL in **Safari**.
2. Tap the **Share** button (square with an up arrow).
3. Scroll and tap **Add to Home Screen** → **Add**.
4. Open the app from the new Home Screen icon. It opens full screen and shows "You're all set".
5. Turn on Airplane mode and open it again. It still opens (offline app shell).

## 7. Done when

- [x] `pnpm dev` shows the welcome screen.
- [x] `pnpm build` passes with no TypeScript errors and outputs `manifest.webmanifest` and `sw.js`.
- [ ] Chrome DevTools shows a valid manifest and an active service worker; Lighthouse reports it installable.
- [ ] Deployed to an HTTPS URL.
- [ ] Installed on iPhone from Safari: correct icon and name, opens full screen, works offline.
- [ ] Installed on Android with the *Install app* button.

## 8. Risks and notes

- **Pushing to GitHub is currently blocked:** git is signed in as a different GitHub account (`aakashchandak`). Fix the credentials before Option A.
- **iOS caches the manifest at install time.** After changing the icon or name, delete the app from the Home Screen and add it again.
- **Service worker updates:** with `registerType: 'autoUpdate'`, a new version loads on the next launch after it is downloaded.
- **Sub-path hosting:** on GitHub Pages, `base`, `start_url` and `scope` must all be `/family-expense-tracker/`. The build reads this from an environment variable so the VPS build can use `/`.

## 9. Running it

```bash
nvm use            # Node 24, from .nvmrc
corepack enable    # provides pnpm
pnpm install
pnpm dev           # http://localhost:5173 (also on your LAN, but phones need HTTPS to install)
pnpm build && pnpm preview   # test the production build + service worker
pnpm --filter web icons      # regenerate icons after editing apps/web/public/logo.svg
```

Deploying: `.github/workflows/pages.yml` publishes to GitHub Pages on every push to `main`. One-time setup: repo **Settings → Pages → Source: GitHub Actions**.
