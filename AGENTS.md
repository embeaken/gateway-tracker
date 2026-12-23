# AGENTS.md

This file provides guidance for agents working in this repository.

## Commands

- `pnpm run dev` — Start Vite dev server
- `pnpm run build` — Vite build only (no type-check; run `type-check` separately)
- `pnpm run type-check` — TypeScript validation (`vue-tsc --build`)
- `pnpm run lint` — ESLint with auto-fix

## Architecture

Vue 3 single-page app tracking the Gateway Hudson River tunnel project, with `vue-router` (history mode) and no state management library. Data is static JSON written by scripts, plus one live feed (cameras) served by Netlify Functions.

**Routes (`src/router.ts`):** `/` is the dashboard (`src/views/DashboardView.vue`), `/cameras` is the camera archive (`src/views/CamerasView.vue`: one `CameraArchive` card per site, linkable as `#site-id`; state is local, not in the URL). `App.vue` holds the header, explainer, `<RouterView>` and footer. The router sets each page's title and canonical URL; `netlify.toml` rewrites unknown paths to `index.html`, and `public/sitemap.xml` lists the pages (update it when adding routes or sites).

**Dashboard layout (`DashboardView.vue`):** `AppHeader` ("What is this?" opens the `OverviewExplainer` drawer), then a two-column grid inside `.container`:
- **Main column:** `RouteMap` (route side view with estimated TBM positions), two `TbmCard`s, `CameraWall`, `PhotoGallery` beside `FundingCard`, then `PackagesTable`.
- **Right rail:** `ProjectTimeline` and `ActivityTimeline` (the GDC feed, photos excluded because the gallery covers them). On wide screens the rail is sticky and the feed scrolls inside it.

Cards other than the route map and TBM cards use `DashCard` (small uppercase title, optional right-aligned meta). Camera tiles open `CameraModal` (EarthCam's interactive player). Photos open `PhotoLightbox`, which both the gallery and the feed use.

**Data:**
- `src/assets/data.ts`: hand-maintained facts (projects/cameras, route geometry, `tbms`, construction packages, funding split, milestones). Every figure comes from a GDC document; sources are noted inline, and the full list was `docs/research/data-catalog.md`. TBM launch dates live only in `tbms`; the camera status text, explainer copy, map estimates and TBM cards all derive from it. Milestones are only facts and GDC-stated dates, and `done` is flipped by hand, never inferred from the date.
- `src/assets/activityData.json`: the GDC feed, written by `scripts/update_data.py`.
- `src/assets/fundingData.json`: federal grant payments, written by `scripts/update_funding.py`.

Types are in `src/types.ts`, `src/assets/activityDataTypes.ts` and `src/assets/fundingData.ts`. GDC photos are resized through Netlify Image CDN (`src/imageCdn.ts`).

**Camera backend (`netlify/functions/`, shared code in `src/earthcam.ts`):**
- `GET /api/cams` lists the latest still of every EarthCam view. It's CDN-cached for 5 minutes.
- `GET /api/cam-archive/:site/:camera?ref&date=` lists a New York day's stills (10-minute interval) from EarthCam's archive. Past days are cached for a year; today for 60 seconds in browsers and 5 minutes at the CDN. `/api/cams` also returns each view's `camera`, `ref` and `since` so the page can call it. Once a selection settles, `CameraArchive` preloads the same time on each adjacent day (and, at either end of a day, the photo the step buttons land on). Only past days' lists are kept in memory.
- `GET /api/cam-panoramas/:site/:camera` lists every capture (date only) of a camera's near-daily panorama, oldest first, from EarthCam's month listings (the first month comes from the site's page, so callers can't make it fetch arbitrary months). `/api/cams` also returns each site's `panoramas` (camera names). They appear as tabs in each camera card, and are served through `/api/cam-frame?size=half` when zoomed (the originals are 5–25MB). EarthCam's "Ultra HD" panoramas are deliberately not used: they're taken every few weeks.
- `GET /api/cam-frame/:host/:id[?size=half|full]` proxies one still at EarthCam's `medium` size (1440px) or larger for zooming, cached forever; frame URLs are unique per still.
- The browser never calls EarthCam for stills, so EarthCam's load stays flat regardless of traffic. Tiles go through Netlify Image CDN (`cdnSiteImage`).
- In dev, `vite.config.ts` serves the functions from the Vite dev server (matching each function's `config.path`), so `pnpm run dev` works without `netlify dev`.

## Design System

All styling uses CSS custom properties defined in `src/assets/main.css`. No Tailwind, no component library.

**Palette** follows gatewayprogram.org: blue-grey slate `--color-chrome` (header, footer, camera stages), Gateway lime `--color-accent`, teal `--color-primary` for links. Dark mode is neutral charcoal, not green; neutrals are cool grey, not green-tinted: keep green for the accent, logo and status colours. The logo (`BrandMark`) uses `--color-tbm` and `--color-tbm-hub` in both themes.

**Dark mode requires dual selectors** — both must be present for any dark override:
```css
[data-theme="dark"] .element { ... }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .element { ... }
}
```

**Card pattern:** `background: var(--color-card-bg)`, `border: 1px solid var(--color-border)`, `border-radius: var(--radius-md)`, `padding: var(--spacing-xl)`. Use `--color-card-bg` (not `--color-background`) — the page background is pale cool grey (`#F3F5F5`), cards stay white.

**Breakpoints:** 768px (mobile; below it the route map keeps a 960px width and pans sideways), 900px (TBM cards side by side), 1200px (rail moves beside the main column), 1700px (photos and funding side by side). The camera wall picks its column count with container queries.

**Numbers** on the dashboard use `--font-family-mono` (JetBrains Mono). Dashboard colors (`--color-line`, `--color-ok`, `--color-alert`, `--color-fund-*`, `--color-text-tertiary`) have dark-mode values in both dark blocks of `main.css`.

## Conventions

- `<script setup lang="ts">` with Composition API everywhere
- Scoped styles in every component
- Flat component structure in `src/components/` (no subdirectories)
- Every outbound HTTP request we control (scripts, any future backend) sends `User-Agent: hudson.tube`

## Data Update Script

`scripts/update_data.py` writes `src/assets/activityData.json` (and its PDF cache, `scripts/data/pdf-index.json`) by fetching fresh data from four sources. Run via:

```sh
HUDSON_TUBE_ANTHROPIC_API_KEY=... uv run scripts/update_data.py [--force] [--summary-file PATH]
```

`--force` ignores all caches and re-reads everything. `--summary-file` also writes the run summary as Markdown; the `update-data.yml` workflow uses it as the PR body, so read the PR description for anything needing review.

[`uv`](https://docs.astral.sh/uv/) manages deps automatically via inline script metadata, so no virtualenv setup is needed. Without the API key, PDF titles come from filenames, PDFs aren't downloaded so dates fall back to the upload folder (`YYYY-MM-01`, or today for this month's folder), and PDFs that match no filename pattern are listed as unclassified instead of read.

**Sources:**
- **Bluesky:** public AT Protocol API, `@gatewayprogram.bsky.social` (no reposts/replies)
- **Photos:** scraped from `gatewayprogram.org/photo-gallery.html` (WordPress block gallery). Photos are uncapped; previously saved photos no longer listed in the gallery are retained by URL, even with `--force`.
- **Videos:** scraped from `gatewayprogram.org/video-gallery.html` (YouTube embed iframes). Upload dates come from each video's `youtube.com/watch` page.
- **Press releases and construction notices:** PDFs under `gatewayprogram.org/wp-content/uploads/YYYY/MM/`. GDC serves no directory listings (403), so they're found from the PDF links on the site's pages (the home page and every `.html` page it links to), plus every URL already in `pdf-index.json`. Only `https://www.gatewayprogram.org` links are accepted (scraped URLs become links and image sources on the site). Up to 100 of each, newest first.

**PDF classification:** filename patterns (`PRESS_RELEASE_PATTERNS`, `CONSTRUCTION_NOTICE_PATTERNS`, `IGNORED_PDF_PATTERNS`) are only a fast path. Any other PDF is downloaded and the LLM decides whether it's a press release, a construction notice, or "other" (board materials, procurement, reports, forms). GDC's filenames are too inconsistent for patterns alone: `CN-…`, `TBM-Mining-Starting_…` and `…-Look-Ahead-…` all slipped through before. A PDF that states no date gets, in order: an exact date from its filename; its upload day (the `Last-Modified` header of the download, if it falls in the folder's month; recorded as `dateFrom: "upload"`); else the folder month (`YYYY-MM-01`, or today for this month's folder). A month-only filename guess only replaces the folder month when it's a different month, and a bare year is never a date. All of these are flagged for review. The header is the upload day, usually the publication day, except when GDC bulk re-uploads old files (e.g. Oct 6–7, 2025): nothing detects that, so `--force` would give those files the dump day if they state no date. Whole upload months are processed, then items are de-duplicated (same title and date), sorted by date, and trimmed, because GDC sometimes re-uploads years of old files into one month.

**Caching:**
- `scripts/data/pdf-index.json` records category, title, date and `classifiedBy` (`filename` or `llm`) for every PDF ever read, including "other" ones, so each file is downloaded and sent to the LLM once. To fix a misclassified file, edit its `category` there; to fix a date, edit `date`. Cached entries are never re-dated, so to re-read one file, delete its entry.
- `activityData.json` is the cache for photo and video dates.

**LLM (`LLM_MODEL`, currently Claude Sonnet 5.5):**
- PDF title, date, and category when the filename didn't decide it: one call per new PDF
- Dates from filenames for items whose PDF didn't state one, and for new photos: batched
- Videos don't use the LLM

**Data flow:** Python writes JSON → `activityData.ts` imports it and re-exports with types from `activityDataTypes.ts`. To add/change types, edit `activityDataTypes.ts` (static) and update the `activityData.ts` re-exports. Neither is generated.

## Funding Data Script

`scripts/update_funding.py` writes `src/assets/fundingData.json` from the USAspending.gov API: committed, obligated and paid amounts and monthly payments for the four federal grants (FTA CIG, FRA FSP, FTA RAISE, and the FRA Mega grant to Amtrak for Hudson Yards). `committed` (the signed-agreement maximum) is set in the script, because USAspending only has obligations. The update-data workflow runs it after `update_data.py` and appends its summary to the PR body.

Monthly figures are derived from fiscal-year-to-date account data, so a period can span several months (`from`/`to`). If the monthly figures don't add up to the award's reported total, the script refuses to write the file. Accuracy beats freshness here.
