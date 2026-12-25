# GitHub-first garden planner checkpoint — December 25, 2026

## Baseline and scope

GitHub main at e791c9ff5ce387e8400e2721fde88956c4066faa is a static React/Vite site with existing field journal and CI. The current Replit project contains a newer Phase 1 garden planner, including IndexedDB domain stores, geometry, archive, migration, species catalog and an offline service worker. The two projects are not synchronized. Do not overwrite the existing GitHub website with the Replit monorepo or claim they are equivalent.

## Direction

Develop directly on GitHub, with no Replit Agent credits required. Reuse the Phase 1 planner implementation rather than recreate a divergent database schema. Preserve the existing GitHub site and reference journal; isolate the planner as a static application route. GitHub Pages is a candidate host, not confirmed configured.

## Acceptance checklist

1. Port planner-specific source, tests, versioned specification, and only necessary dependencies; adapt URLs to the repository Pages base path and avoid server dependencies.
2. Preserve the IndexedDB migrations, archive export/import and unit/geometry validation. Clearly explain that browser storage is origin-specific; export from Replit and import on the GitHub-hosted planner rather than assume data transfers.
3. Retain garden/beds, rectangle/circle/polygon dimensions, plant placement, counts and area, editable plant presets, soil/sun/notes. Maintain accessible touch controls and low-glare mode.
4. Build a standalone static entry or correctly handle direct links under the repository subpath. Cache only planner assets; scope the service worker to the planner. Install and verify the PWA on supported browsers; no account, telemetry, backend or live API calls.
5. Run existing lint, repository and browser regression tests plus planner geometry, IndexedDB migration/archive and offline-reload tests. Verify mobile viewport, direct navigation, persistence and export/reimport. Record any tests not run.
6. Commit to a non-destructive branch, review changes, then merge without force-push. Confirm Pages setup and deployment before advertising a live URL.

Later phases: seed library, field notes, photo attachments, NASA snapshot import. Do not conflate regional remote estimates with direct garden observations. Preserve original garden data and photo privacy.
