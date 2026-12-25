# RootDown — all-season garden planner roadmap

Design checkpoint: 2026-12-25. RootDown is the public product name; existing route, database and archive identifiers remain stable. This is a proposed build order, not a claim of measured retention or delivered features. The Phase 1 GitHub port is separate from this design. Preserve its deterministic centimeter geometry, stable record IDs, private offline model and nondestructive resize behavior.

## Product direction

A garden is a changing biological system with spatial, temporal, observational and logistical state. A plan is an intention; a field log is evidence of a real event; a recommendation is an inference that the gardener can accept or dismiss. Keep these three distinguishable. The system should work for flowers, food crops, perennials, seed saving, research and informal gardens, including unplanned self-seeding.

The six recurring jobs are: weekly actions, time-aware bed occupancy, fast field capture, multi-year memory, prevent spatial mistakes, and local observation-informed decisions. Expected impact and complexity below are qualitative engineering judgments, not user-research measurements.

| Build order | Feature | Daily/seasonal value | Complexity | Dependency |
|---|---|---|---|---|
| P2.1 | Quick field log and unified photo journal | Very high | Low–medium | Migration, storage/media safety, field-log contract |
| P2.2 | Manual seed library and inventory, then local packet scan | High | Medium | Seed contract, journal, reviewed scan contract |
| P2.3 | This Week (initial user-created actions and date windows) | Very high | Medium | Task/date contract; stable garden/bed/planting IDs, basic logging |
| P3.1 | Dependency-aware flexible sow, pot-up, harden, transplant and harvest windows; succession | Very high | Medium | Time engine, explicit anchors, stable task IDs |
| P3.2 | Seasonal bed timeline and overlap review | High | Medium | Time-indexed occupancy, geometry, legacy unknown-date handling |
| P3.3 | Rotation, cultivar experience and seed lineage views | High | Medium | Durable dated observations, plant-family provenance, seed IDs |
| P4.1 | Local microclimate and NASA POWER snapshots | High | Medium–high | Weather snapshot contract, manually chosen coarse location, local observation provenance |
| P4.2 | Shade, sprawl beyond basic existing spacing, water and path/access analysis | Medium–high | High | Orientation, obstacles, mature dimensions/ranges, paths, water zones and evidence |
| P4.3 | Optional photographic plant recognition | Medium | High | Journal, consent, provider/device tests; manual catalog search and unidentified observations available first |

P2.1/P2.2 may be delivered in small independent releases. Manual entry must work before OCR. P2.3 can start with simple manual tasks; automatic task derivation waits for the temporal model. Existing mature spread/spacing geometry is a foundation, not proof that shade/access/water planning is implemented. Do not merge new runtime schemas without the migration and acceptance gates below.

## Five primary navigation views

- **This Week**: user-selected garden(s); current local calendar week, today, upcoming, waiting/needs review, completed. Actions: done (optionally log event), defer, skip, change date, add note/photo. No guilt language or automatic notifications. Separate planned task completion from actual biological observations.
- **Garden**: existing geometry UI plus month/season selector when temporal semantics are ready. Stable plant and bed IDs; view current, planned and historical occupancy separately; select placement for work, history or quick log.
- **Journal**: capture directly from navigation or a selected bed/planting; default timestamp and selected target; optional photo, event tag, short note. Browse one chronology and photo gallery, zoom into relevant records, edit capture date with provenance, and export. No mandatory typing or exhaustive forms.
- **Seeds**: inventory by physical lot, barcode/manual intake, confirmed species or explicitly user-defined identity, quantities, dates, germination trials, lineage and acquisition. Show possible duplicates; never silently join different packets. Scan evidence and journal link by ID, not duplicate images.
- **History**: filters by year, bed, cultivar, family, seed lot and event type; compare prior seasons and display unknown/incomplete history honestly. Show observed bloom/germination/harvest windows with sample counts, conditions and dates. Not a claim of genetic improvement.

All controls accessible on mobile: large tap targets, high contrast/low-glare option, reduced motion, text alternatives, keyboard/manual entry fallback. No login required for core use. Target under ten seconds for simple date-and-tag log from a selected target, excluding camera OS permission/photo processing; test this on physical devices, not a guarantee.

## Temporal domain contract (design before implementation)

Do not overwrite current strict schemas yet. The following are candidate fields/relationships for a later reviewed schema revision. Each record needs explicit schema_version/compatibility rules, UUIDs, local date semantics and referential checks. Separate planning records from factual FieldLog records, whether implemented via additional versioned tables or an equally explicit relation.

| Record/projection | Essential fields |
|---|---|
| Season / calendar context | gardenId, calendar time zone (IANA), user-defined season label and optional start/end dates; season boundaries are not inferred from latitude alone |
| Planting occupancy episode | id, gardenId, bedId, stable plantingId linked to geometry, speciesId, seedPacketId nullable, cultivar snapshot nullable, planned bed entry/exit windows, actual entry/exit dates nullable, entry/exit certainty, life cycle (annual/biennial/perennial/unknown), state (planned/active/ended/unknown), source field log IDs, created/updated times |
| Action/task intent | id, gardenId, targetType/Id, actionType (start indoors/direct sow/pot up/harden/transplant/succession sow/harvest/seed collect/other), expected local-date window, optional anchor/dependency, state, reason, rule version and assumptions, actual completion log link nullable, revision history |
| Date window | earliest, latest, precision/unknown reason, basis (user/packet/regional/local observation/derived), source references and rule version; optional lock/manual override |
| Observation | Existing proposed FieldLog v2: observedOn/observedAt, recorded timestamp, targetType/Id, eventType, evidence, measures, photos and related seed IDs |
| Contextual profile / rule | source classification, plant/cultivar, garden context, relevant conditions, sample count, date range, last updated, user adoption, nullable confidence/uncertainty; never erase the baseline |

Stable placement identity does not mean a plant is permanently occupying that geometry. Separate episodes permit sequential or interplanted crops; indoor starts are tasks/observations, not outdoor bed occupancy. The same bed can hold peas, beans and kale over one year. An actual perennial episode with known entry and no known removal persists into subsequent years; distinguish known active/no scheduled removal from a missing or uncertain end. Do not infer that an undated legacy placement has occupied the bed forever or is currently active. Legacy dates remain unknown until explicitly reviewed.

Date-only gardening events use local calendar dates, not UTC-midnight conversions. Explicit windows are inclusive on-screen; normalize occupancy intervals internally to half-open [entry, exit) only after defining exit as the first unoccupied local date. A date of removal whose time is unknown cannot imply all-day vacancy on that same date. Date arithmetic uses calendar days with local-zone handling, including DST and leap year. Unknown boundaries yield possible/unknown conflicts, never false certainty.

### Elastic schedule engine

Anchor a dependent window to the actual observed or explicitly rescheduled predecessor date when available; retain the initial planned window and all changes. A dependency must be typed, acyclic, and reference an action or defined milestone. Use explicit base dates and integer minimum/maximum day offsets. For a known anchor A and offsets [a,b], candidate window is [A+a,A+b] in calendar days. For a range anchor [Alo,Ahi], use [Alo+a,Ahi+b] and preserve the uncertainty. If anchor is unknown, downstream remains unknown or awaiting anchor, not a fabricated date.

Example (synthetic, not crop advice): transplant originally planned May 10–14 shifts to May 20–24 when the gardener explicitly postpones its upstream anchor by 10 days. A relative harvest window shifts only when dependent on that anchor; an independently fixed date or manual lock stays unchanged and may produce a conflict. If the sowing happened May 12, subsequent predictions derive from the recorded actual anchor, not from the prior expected date. A missed date alone never changes a biological record.

A deterministic recompute previews affected future tasks and occupancy windows. The user accepts or rejects the revised plan. Completed/skipped/cancelled tasks and observation timestamps stay intact; actual dates outrank plans for historical views and conflict alerts. No repeated acceptance duplicates tasks: stable occurrence IDs for succession and idempotent actions. Use graph validation (no cycles); bound recomputation; preserve revision data and original intent. If actual observations contradict the plan, display the discrepancy and ask before changing future intentions. No auto-writes from weather or recognition.

## Quick log and journal

Reuse the existing journal and scan specs. A selected bed/planting plus date/time and an event tag is sufficient; optional photo and notes. Preserve observed date separately from recorded timestamp. New tasks can link a completed field log, but pressing Done does not assert germination, flowering, survival, or harvest occurred unless that event is explicitly logged. When media processing fails, offer retry or save note-only with clear indication. Attach photos through the common bounded ingest pipeline, not base64 arrays; original photo retention a clear user choice. A failed multi-record commit rolls back or leaves a clearly marked draft. Include field events for flowers and perennials as first-class rather than forcing vegetable yields.

## Year-over-year memory

- Rotation shows botanical family, bed, actual occupancy and evidence over selected seasons; unknown family/dates remain unknown, intended rotations are clearly separate. Rotation suggestions are cautionary, not guarantees; overlapping crops and perennial presence are visible. Family source/reference and version need a PlantSpecies schema extension.
- Variety performance: record user ratings/notes (taste, flower color, bloom duration, survival, disease observations) and optional measured yield with unit, denominator/replicates, context, season and cultivar/lot links. Do not convert missing observations into failure. Do not compare yield in mismatched units or species without appropriate normalization.
- Inventory: physical lot, recorded additions/usage/adjustments, measured counts versus estimates, and dated germination tests. Printed quantity or germination rate stays label evidence. A planned sowing does not deduct stock until a confirmed inventory event; prevent duplicate consumption when completing a linked action twice.
- Seed lineage: self-sown unknown parents and open pollination remain explicit; never promise inherited hardiness from isolated observations.

## Geometry plus time

For date D, filter episodes intersecting D using the appropriate planned or actual view. Run the existing canonical centimeter spatial engine only against contemporaneous relevant episodes. Definite spatial and temporal overlap can flag a conflict; uncertain dates yield possible overlap. Gardeners can intentionally interplant, acknowledge a conflict, and record reasons without automatic plant movement. Treat mature spread as a range with source. Directional shade requires geographic orientation, obstacle/plant height, seasonal sun-angle method and uncertainty; it is not determined by screen orientation alone. Path reach, watering zones and soil/wind context are future inputs, not extant behavior.

## Hydrology and soil agronomy foundation

See [Hydrology and soil agronomy foundations](garden-planner-hydrology-soil-agronomy.md) for water balance, soil physical/chemical/biological properties, manual observations, unit-safe calculations, NASA context, and staged validation. Start with field measurements, not automatic irrigation.

## Local data as evidence

Optional profile: regional context, drainage, observed first/last frost, summer heat, marine fog, wind/salt exposure and irrigation. Preserve separate evidence such as soil temperature, germination counts, bloom dates, actual rain and NASA POWER gridded meteorology/solar snapshots. A grid estimate is regional context, not a measurement at the exact bed; retain dataset/parameter, spatial representation, chosen location, units, retrieval time, source, observation period, missingness and status. Never require exact device location or send it automatically. Allow gardeners to select a coarse reference location and/or record local conditions manually. If NASA retrieval is unavailable or delayed, retain pending/missing status, never invent values.

Rule selection is visible: generic regional/packet reference + dated local observations + explicit user override. A gardener can adopt a local adjustment for a particular garden, cultivar and context; keep source and sample size, preserve original baseline, and offer reset. Distinguish printed claim, third-party guidance, field observation and inference; do not extrapolate small trials as universal rules. Do not infer goat safety from an image, seed packet, growth or local animal interactions. Use separate reviewed evidence with unknown as default.

## Acceptance gates

1. **Before runtime migration:** version dispatch, additive defaults, legacy archive fixture/import, all foreign keys, transaction rollback and lossless data-only plus media archive round-trip. Preserve photo bytes/references, IDs, bed geometry and complete original legacy fields. Explicit unfinished migrations block new write versions.
2. **Quick logging:** selected target -> dated log with optional tag/photo; manual flow works offline; no forced keyboard; local timestamp and editable observation date; duplicate taps idempotent; test under ten seconds for simple log on a physical iPhone. Photo failure does not silently lose notes.
3. **Seeds:** two visually identical packets remain separate unless explicitly linked; unknown cultivar allowed; scan drafts do not write canonical records; confirmed evidence linked and exported; offline manual flow always available.
4. **This Week and scheduling:** spring sowing -> 10-day manual delay preview; only eligible future relative descendants move; fixed/locked/completed tasks and factual logs unchanged; unknown anchor safe; cycle rejection; repeated recomputation idempotent; DST/leap-date regression; weekly local boundaries.
5. **Bed timeline:** synthetic spring peas, summer beans, fall kale in same coordinates without false conflict if dates do not overlap; concurrent episodes warn with intentional interplant acknowledgement; unknown legacy dates remain visibly unknown; perennial carries through year transition; end/removal exclusive-boundary tests.
6. **History:** actual records versus plans, unknown family/date, comparable units and sample counts; seed count not deducted by schedule alone; no fake genetics or safety classifications.
7. **Climate:** missing source data, offline, grid vs site provenance, manually chosen coarse location, explicit local adaptation/reset; no changes to original snapshot.
8. **Release:** physical iPhone Safari and installed PWA verification, photo memory/backup reminders, export/import, no telemetry, no secret in static bundle, no dependency on paid AI or Replit. Verify real operation before marketing.

No new source code, runtime store, API, fee, merge or deployment is authorized by this roadmap. It complements the existing [seed/field/journal schemas](schemas/README.md) and [seed scan contract](schemas/seed-packet-scan-contract.v1.json). Build the smallest reliable loop first: capture → remember → plan → observe → adapt.
