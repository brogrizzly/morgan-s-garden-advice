# Garden Planner — GitHub Phase 1 port, December 25, 2026

This branch ports the existing December 23 Replit Phase 1 planner into the Morgan garden advice GitHub repository without invoking Replit Agent or overwriting the current website. The original spec and engineering plan are preserved as historical design/implementation records; their earlier “unpublished” and no-push instructions describe the December 23 work, not this explicitly requested GitHub checkpoint.

## Implemented

- Independent Vite HTML entry at `/garden-planner/` with a link from the existing garden site and a route back.
- Existing IndexedDB schemas, migration, geometry, local species catalog, garden/bed editor, placement, local notes, archive export/import and print preserved. No API client or Replit server imported.
- Relative production assets for repository subpath deployment; standalone manifest, replacement flower icons in the existing dark/coral palette, service worker scoped to the planner directory.
- Install caches the HTML shell, required bundled scripts/styles, manifest and icons, and fails rather than falsely declaring readiness if cache creation fails. Cache version incorporates the built shell, service worker, manifest and icon contents. Development mode does not promise offline readiness.
- Dependencies pinned to the source planner's catalog-compatible versions: Zod 3.25.76, Lucide React 0.545.0, fake-indexeddb 6.2.9 (tests only). Existing root package and lockfile extended; no private Replit backend, credentials, telemetry or personal records imported.
- New planner browser regression included in existing GitHub Actions check pipeline. Legacy behavior preserved with narrow compatibility fixes for TypeScript and the root lint configuration.

## Local verification

| Check | Outcome |
|---|---|
| TypeScript and Vite production build | Pass |
| Existing Phase 1 and legacy unit tests | 22/22 pass |
| ESLint | 0 errors, 3 existing editor effect dependency warnings remain; deliberate draft synchronization retained |
| New browser regression | Pass: homepage navigation, placement, IndexedDB persistence, offline reload, mobile width |
| Additional subdirectory smoke | Pass: `/morgan-s-garden-advice/garden-planner/`, 390×844, calendula placement, persisted after online and offline reload; correct service worker scope and no uncaught errors |
| Existing website browser tests | 2/2 selected tests passed: navigation/intake and focus/hover contrast |
| Original photo/manifest tests | Not run locally: GitHub clone failed with a certificate error; original photos not materialized. They are unchanged and remain in the remote tree; full GitHub CI required. |
| Physical iPhone/Safari install | Not tested |
| Live GitHub Pages deployment | Not performed or verified |

Browser test used an independently acquired headless Chromium binary because the standard Playwright browser download was blocked. This test runner was temporary; it is not an app dependency.

## Data migration and deployment boundaries

The old Replit origin and a future GitHub Pages origin have distinct browser storage. Export the JSON archive from the existing planner and import it at the new origin. Do not delete the earlier data until you have verified the imported records and kept an offline backup. The browser tests used synthetic plants, not the owner's actual garden.

Use `npm ci`, `npm run build`, `npm run test:planner`, and `npm run test:browser`. The production output is `dist/`, including `garden-planner/index.html`. A static host must serve the directory route with a trailing slash over HTTPS. GitHub Pages publishing and a merge into main should follow successful full CI and review; this branch alone is not a public live app.
