# Pocket — Design System & UI Guide

> **Status:** Describes the UI **as built** (web `apps/web`, Android app `apps/mobile`, v1.2.0).
> Token values are copied from `apps/web/src/app/globals.css` and `apps/mobile/src/theme.ts` —
> those two files are the source of truth; if you change a token, change **both**.
> Related: [PRD.md](PRD.md) (screens and states), [ARCHITECTURE.md](ARCHITECTURE.md).

---

## 1. Visual direction and design principles

**Direction: soft "clay" (neumorphic) light UI.** Pale blue-grey field, off-white raised cards
with a light top-left highlight and a soft bottom-right shadow, inset "wells" for pressed or
input areas, pastel tints for categories, a serif display face for titles and a monospaced face
for small labels and metadata.

Principles:
1. **Calm and personal.** One accent family (pastels on a cool grey field), no harsh colours.
   Light is the default; an optional **dark clay** theme (Settings → Appearance: Light / Dark /
   System) keeps the same shapes with deep blue-grey surfaces and muted pastels (§2.1).
2. **Same brand on web and app.** Mobile tokens are literal copies of web tokens; component
   names map 1:1 (`.clay` ↔ `clay.card`, `.clay-pill` ↔ `clay.pill`, `.clay-press` ↔
   `clay.press`, `.clay-well-sm` ↔ `clay.well`).
3. **Content first.** Photos/videos are shown big (masonry on web, timeline grid on mobile);
   documents are compact cards/rows with name, size, date.
4. **Plain-language copy.** Short sentences that say what happened and what to do next
   ("Saved 2 of 3. x.pdf was not saved — click Upload to retry.").
5. **Motion with purpose, never required.** Lifts, rises and springs give feedback; every
   animation is disabled or reduced under `prefers-reduced-motion` (web).
6. **Thumb-friendly mobile.** Floating pill tab bar at the bottom, search FAB, ≥ 44 px targets.

## 2. Colour palette

| Token (web CSS var / mobile `colors.*`) | Value | Use |
|---|---|---|
| `--ink` / `ink` | `#3e4a5c` | Primary text, icons, dark buttons/bars |
| `--muted` / `muted` | `#6d7b8c` | Secondary text, metadata, placeholders |
| `--field` / `field` | `#e7eef6` | **Page background** (both platforms, splash, adaptive icon bg) |
| `--clay` / `clay` | `#f6f8fc` | Raised card / pill surface |
| `--accent` / `accent` | `#d9e0ff` | Primary action tint, "All files"/selected state |
| `--lilac` / `lilac` | `#e7e4f8` | Category tint (e.g. Videos) |
| `--mint` / `mint` | `#ddefe8` | Category / success tint (e.g. Documents, "saved") |
| `--peach` / `peach` | `#f8e6dc` | Warning / retry tint ("Preview retrying…", failed) |
| `well` (mobile) / `.clay-well-sm` bg | `#e4ecf5` | Inset wells (inputs, small wells) |
| `.land-well` bg | `#e3ebf4` | Large landing wells |
| `--shadow-dark` | `rgba(178,194,214,0.55)` | Bottom-right clay shadow |
| `--shadow-light` | `rgba(255,255,255,0.95)` | Top-left clay highlight |
| Focus ring | `#8ea0d8` | Keyboard focus outline |

Rules: text on clay/field uses `ink` or `muted` only. Pastels are backgrounds, never text.
Error/warning copy uses `ink` text on a `peach` chip/notice, not red text.

### 2.1 Dark theme

Same token names, different values. Web: `:root[data-theme="dark"]:has(.pocket-app)` in
`globals.css` (only the signed-in app, i.e. Drive and Settings, switches; landing, login,
download and developer pages keep their light artwork). Mobile: `darkColors` in
`apps/mobile/src/theme.ts`. Keep both identical.

| Token | Dark value |
|---|---|
| `ink` | `#e3e9f2` |
| `muted` | `#9aa8ba` |
| `field` | `#161b24` |
| `clay` | `#1f2632` |
| `accent` | `#2f3a5c` |
| `lilac` | `#352f4f` |
| `mint` | `#213a33` |
| `peach` | `#45302a` |
| `well` | `#1a2029` |
| `shadow-dark` | `rgba(5,8,13,0.62)` |
| `shadow-light` (top-left highlight) | `rgba(56,68,88,0.32)` |
| Inner highlight (`--highlight`) | `rgba(255,255,255,0.05)` (light: `rgba(255,255,255,0.85)`) |
| Focus ring (`--focus`) | `#9fb0ea` |

Web behaviour: the preference lives in `localStorage["pocket-theme"]` (absent = System). An
inline script in `<head>` (`lib/theme.ts`) sets `data-theme` before first paint, so there is no
light flash, and follows the OS while on System. Switching adds `.theme-fade` for ~0.5 s so colours
cross-fade (skipped under `prefers-reduced-motion`). New web styles must use the CSS variables
(`--clay`, `--well`, `--highlight`, `--press-dark`, `--press-light`, `--focus`) rather than raw
light colours so they work in both themes.

## 3. Typography

| Role | Family | Weights | Web | Mobile (`text.*`) |
|---|---|---|---|---|
| Display / titles | **Fraunces** | 500, 600 | `var(--font-display)`, e.g. `text-2xl sm:text-3xl` (sidebar brand), `text-3xl sm:text-5xl` (landing h2) | `title` 28, `heading` 20 |
| Body / UI | **Plus Jakarta Sans** | 400, 500, 600 | default body font | `body` 15, `muted` 15/22, `small` 13 |
| Labels / metadata | **JetBrains Mono** | 400, 500 | `var(--font-mono)`, `text-[11px] sm:text-xs` | `mono` 12, `tagline` 11 |

Web fonts load with `next/font` (self-hosted, no layout shift); mobile with
`@expo-google-fonts/*`. Display text uses tight tracking (`tracking-[-0.02em]`, `leading-none`).

## 4. Spacing and layout

- **Base unit:** Tailwind 4-px scale on web; mobile uses the same rhythm (4/8/12/14/16/18/24).
- **Radii:** cards 28 px (`.clay`), small wells 20 px, landing wells 40 px, pills 999 px,
  small icon buttons `rounded-2xl` (16 px).
- **Web app shell** (`(drive)/layout.tsx`):
  `mx-auto max-w-6xl grid gap-4 sm:gap-6 p-3 sm:p-5 lg:p-8`, one column on mobile,
  `lg:grid-cols-[260px_minmax(0,1fr)]` on desktop — 260 px sticky sidebar
  (`lg:sticky lg:top-8 lg:h-[calc(100svh-4rem)]`) + content.
- **Mobile shell:** full-bleed `field` background, safe-area insets, content padded ~16–18 px,
  bottom clearance `NAV_CLEARANCE = 96` so lists scroll above the floating tab bar.

## 5. Reusable components

### Web (`apps/web/src/components`)
| Component | Purpose |
|---|---|
| `sidebar.tsx` | Logo + "Pocket / Your Files. Your Space", section links (All, Photos, Videos, Documents, Settings, Developer), folder list (`drive-folders.tsx`), hamburger toggle below `lg` |
| `drive-board.tsx` | Drive content: header, upload dropzone/queue, file grid (masonry media tiles + document cards), per-file actions (open, download, folder menu, delete), media viewer modal |
| `drive-folders.tsx` | Folder list + create / rename / delete (server actions) |
| `login-form.tsx` | Step-by-step Telegram sign-in with polling |
| `logout-button.tsx` | Log out (DELETE `/session`) |
| `settings-nav.tsx` | Settings category pills (Overview, Profile, Appearance, Account & storage, About); sections listed in `lib/settings-sections.ts` |
| `profile-avatar.tsx` | Avatar circle: photo (`/profile/avatar?v=…`), emoji, or initials on `accent` |
| `profile-editor.tsx` | Display name form, photo upload, "Use initials", emoji grid + any-emoji field (server actions) |
| `sidebar-profile.tsx` | Avatar link in the sidebar header → `/settings/profile` (streamed with Suspense) |
| `theme-picker.tsx` | Light / Dark / System radio cards |
| `keyboard-shortcuts.tsx` | Global shortcuts + `?` help dialog |
| `android-app-link.tsx` | APK link (uses `NEXT_PUBLIC_ANDROID_APK_URL` override) |
| `LandingShowcase.tsx`, `pointer-highlight*.tsx`, `ui/pointer-highlight.tsx`, `developer-showcase.tsx` | Landing/marketing visuals (gsap, motion, three) |
| `page-rise.tsx`, `smooth-scroll.tsx` | Page entrance animation, Lenis smooth scroll |
| `logo.tsx` | SVG logo |

CSS utility classes (`globals.css`): `.clay`, `.clay-pill`, `.clay-press`, `.clay-well-sm`,
`.land-well`, `.clay-card-alive` (hover sheen card), `.ambient-field` (background),
`.live` / `[data-drive-rise]` (hover-lift elements), `.no-scrollbar`, animation helpers
`.pulse-ring`, `.float-slow*`, `.journey-*`.

### Mobile (`apps/mobile/src/components`)
| Component | Purpose |
|---|---|
| `ui.tsx` | `Logo`, `Card`, `BrandHeader`, `PillButton`, `Chip`, `Notice` |
| `screen.tsx`, `headers.tsx` | Safe-area screen wrapper, screen headers |
| `media-grid.tsx` | FlashList grid for photos/videos with thumbnails (on-device video frames via `thumbnail-queue`) |
| `file-list.tsx`, `file-row.tsx` | Document/all-files list rows with actions |
| `upload-panel.tsx` | Picker + upload queue with per-file progress, accepts share-to-Pocket files, optional `folderId` |
| `zoomable-image.tsx` | Pinch / double-tap zoom in the viewer |
| `boot-loader.tsx`, `shimmer.tsx` | Centered boot loader, shimmer skeleton tiles |
| `share-intent-handler.tsx` | Receives Android share intents → share inbox → `/create` |
| `profile-avatar.tsx` | Round avatar: photo, emoji, or initials from `GET /api/profile` (Photos header, Settings) |

Mobile theme: `theme.ts` holds `themes.light` / `themes.dark` (same token names as web; dark
values in §2.1); screens read them with `useTheme()` / `useStyles(makeStyles)` from
`state/theme.tsx`. The choice (Light / Dark) is saved on the phone; switching fades through a
short cover (skipped with reduce motion). No System option yet: following the OS needs
`userInterfaceStyle: "automatic"` in `app.json`, a native change that needs a new APK. The
native splash stays light.

Reuse rule: build new UI from these pieces and the clay classes/styles; do not introduce a
second visual language or a UI kit.

## 6. Navigation patterns

- **Web:** left sidebar (sticky on desktop, collapsible under a hamburger on small screens);
  views are URL query params (`/drive?view=photos`, `/drive?folder=<id>`) so they are linkable
  and work with Back. Keyboard: `1` All, `2` Photos, `3` Videos, `4` Documents, `5` Settings,
  `6` Developer, `U` upload, `←/→` previous/next photo, `Esc` close, `?` help.
  Landing page: top section nav (`aria-label="Page sections"`) and a mobile section nav.
- **Mobile:** Expo Router stack + `(tabs)`: floating pill tab bar with **Photos**,
  **Collections**, **Create**; a floating **search** button; push screens for
  collection/folder/settings/search/developer; modal-style screens for `folder-name` and `move`;
  `viewer` is a transparent modal with swipe-down to dismiss. Android back works everywhere.

## 7. Forms and input patterns

- One question per step (sign-in): phone → code → password (shows Telegram hint) → email →
  email code → first/last name. The current step's field is auto-focused; submit on Enter.
- Inputs sit in inset wells (`clay-well-sm` / `clay.well`); buttons are pills.
- Validation is server-driven: Telegram's error is shown as a plain message under the field
  (`PHONE_NUMBER_INVALID` → "That phone number was not accepted. Use international format, for example +15551234567.", etc. — messages live in `services/telegram/src/errors.ts`).
- Folder name: 1–64 chars, trimmed; duplicate → "A folder with that name already exists."
- Destructive actions: mobile confirms file delete (`lib/confirm.ts`) and folder delete with an
  `Alert`; web confirms folder delete (`window.confirm`). **Gaps:** web file delete and log out
  on both platforms run immediately without a confirm.

## 8. Loading, empty and error states

See the full matrix in [PRD.md §9](PRD.md#9-loading-empty-and-error-states). Visual rules:
- **Loading:** web media tiles pulse until the image/video loads; mobile uses `Shimmer`
  skeleton tiles and a centered `BootLoader`; pull-to-refresh on lists.
- **Empty:** one muted sentence inside a clay card telling the user the next action.
- **Error / retry:** `Notice` (mobile) / message line (web) in plain language; failed upload
  rows keep a retry affordance; preview status chips "Preparing preview…" (clay) and
  "Preview retrying…" (peach).

## 9. Interaction and animation rules

- Hover (pointer devices only, `@media (hover:hover)`): lift `translateY(-3px)` +
  `brightness(1.04)`.
- Press: `translateY(1px) scale(0.985)` + `brightness(0.98)`.
- Timing: `0.28s cubic-bezier(0.22, 1, 0.36, 1)` for transform; disabled buttons don't move.
- Web page entrance: `page-rise` (gsap); landing uses gsap/ScrollTrigger, Lenis smooth scroll,
  `motion` and a three.js scene — **landing only**, keep the app screens light.
- Mobile: Reanimated 4 springs (upload screen, tab bar, viewer), haptics on key actions
  (`lib/haptics.ts`), shimmer for skeletons.
- `prefers-reduced-motion: reduce` turns off transitions and keyframe animations on web.
  **Gap:** mobile does not yet check the OS "reduce motion" setting.

## 10. Responsive behaviour

| Width | Web behaviour |
|---|---|
| < 640 px | Single column, `p-3`, sidebar collapsed behind hamburger, compact type |
| ≥ 640 (`sm`) | `p-5`, larger type, more grid columns |
| ≥ 1024 (`lg`) | Two-column shell with 260 px sticky sidebar, `p-8` |
| Max | Content capped at `max-w-6xl` (72 rem) and centered |

Mobile app: portrait, phone-first; grids use 3 columns for media; the viewer supports
landscape media via contain-fit.

## 11. Accessibility

- Visible focus: `button/a/input:focus-visible { outline: 2px solid #8ea0d8; outline-offset: 3px }`.
- Icon-only buttons carry `aria-label` (web) / `accessibilityLabel` + `accessibilityRole`
  (mobile); dialogs have labelled close buttons.
- Colour contrast: `ink #3e4a5c` on `clay #f6f8fc` ≈ 8.4:1; `muted #6d7b8c` on `field #e7eef6`
  ≈ 3.7:1 — fine for secondary/large text, **avoid muted for small essential text**.
- Keyboard: full drive navigation via shortcuts; Esc closes overlays.
- Reduced motion respected on web.
- Gaps (future): mobile reduce-motion, screen-reader labels for every media tile, alt text is
  the file name.

## 12. Page-level layouts

- **Landing `/`:** sticky top bar (logo, section nav, "Download app", "Register / Login"), hero
  with display headline, animated showcase, feature sections, Android download CTA, footer.
- **Login `/login`:** centered clay card, logo, one step at a time, status line.
- **Download `/download`:** clay card with big "Download for Android" pill, numbered install
  steps, note that updates arrive over the air, "Android 7+".
- **Drive `/drive`:** sidebar + content: header (title, view, counts), upload area, folder bar
  (when in a folder: rename / delete), grid of media tiles + document cards; viewer modal.
- **Settings `/settings`:** sidebar + "Settings" title + category pills. Overview: profile card
  (avatar, name → Profile) and a list of categories. Sub-pages: `/settings/profile` (avatar
  preview, display name, photo / emoji / initials), `/settings/appearance` (theme cards),
  `/settings/account` (Telegram user id, folder, Log out), `/settings/about`. Developer links to
  `/developer`.
- **Developer `/developer`:** credits page.
- **Mobile Photos:** brand header (upload + account buttons), day-grouped timeline grid.
- **Mobile Collections:** 2×2 covers (Photos, Videos, Documents, All files) + Folders list +
  "New folder".
- **Mobile Settings `/settings`:** category list (Profile card, Appearance, Account & storage,
  About, Developer); each opens its own screen. **Profile** edits the display name and avatar
  (photo via the bundled document picker, one of 32 emoji or any single emoji, or initials).
- **Mobile Create:** upload panel with picker and queued shared files.
- **Mobile Viewer:** black/transparent full screen, swipe pager, zoom, filmstrip, actions
  (share/download, move, delete).
