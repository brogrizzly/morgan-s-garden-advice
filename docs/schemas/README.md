# Seed library, field logs and garden journal — proposed domain schema v2

Design checkpoint, December 25, 2026. This documents the next schema contract for the existing Phase 1 planner. It does **not** change runtime Zod schemas, IndexedDB version, the archive exporter/importer, the current UI, or existing data. The current implementation remains domain/archives v1 until migration, semantic checks, storage, export and physical-device tests are implemented.

See the [all-season product roadmap](../garden-planner-all-season-roadmap.md) for the proposed Phase 2–4 sequence and temporal planning contract. It is not a runtime schema change.

## Normative draft files

| File | Purpose |
|---|---|
| [seed-packet.v2.schema.json](seed-packet.v2.schema.json) | Strict JSON Schema Draft 2020-12 for one physical seed lot / accession; stable species ID, lot, dates, quantity and uncertainty, storage, parent references, pollination, evidence. |
| [field-log.v2.schema.json](field-log.v2.schema.json) | Strict schema for dated garden/bed/plant/seed-packet observations; typed measurements, raw germination assessments and inventory events. |
| [seed-field-migration-contract.v2.json](seed-field-migration-contract.v2.json) | Version dispatch, additive defaults, semantic/cross-record validation, transaction and CSV requirements. |
| [seed-field.v2.examples.json](seed-field.v2.examples.json) | Synthetic v1/v2 regression fixtures, not actual experimental records. |
| [journal-photo-metadata.v2.schema.json](journal-photo-metadata.v2.schema.json) | Metadata projection for journal photos and future separate media manifest; existing blobs retain their IDs and hashes. |
| [garden-journal-contract.v2.json](garden-journal-contract.v2.json) | Unified chronological journal/gallery behavior, ingest and backup boundaries, mobile acceptance. |

## Photo recognition and seed packet intake (next feature)

- [Photo identification and seed packet scanning](photo-scan-intake.md): separate local OCR, optional online plant identification, source-aware review and journal links.
- [Machine-readable intake contract](photo-scan-intake-contract.v1.json): draft fields, consent, storage boundaries, candidate providers and acceptance tests.

### Strict seed-packet scan schema (draft v1)

- [Seed packet scan schema](seed-packet-scan.v1.schema.json): 24 typed field reviews, front/back/detail captures, OCR attempts, optional consented text lookup, candidate evidence, unknown/conflicting values and explicit save/link confirmation.
- [Scan workflow and semantic validation contract](seed-packet-scan-contract.v1.json): state transitions, canonical mapping, foreign-key and evidence checks, duplicate handling, privacy and journal/archive requirements. Supersedes the illustrative seed-packet portion of the earlier intake draft; plant-photo recognition remains separate.
- [Synthetic scan fixtures](seed-packet-scan.v1.fixtures.json): partial capture requiring review, unreadable packet, synthetic committed scenario. No real OCR, network lookup or saved garden data.
- [Shape validator](validate-seed-packet-scan.py): standalone check using Python `jsonschema` with format checking. Run `python docs/schemas/validate-seed-packet-scan.py` in an environment with that package; no planner runtime dependency added. All three positive examples accepted and 14 malformed shape examples rejected locally. Semantic validation and iPhone tests remain unimplemented.

## Research model

**SeedPacket** represents a physical lot, not a proven cultivar. A packet may reference a source garden, bed or collection log, and documented parent seed packets and maternal/pollen-parent planting instances. Open pollination remains open and unknown parentage remains unknown. Quantities retain both unit and basis; old untyped quantities are preserved without assuming they count seeds. Never discard the original packet or claim an offspring is genetically hardy based on a winter flower.

**FieldLog** keeps the original `event`, `notes`, `transcript`, `metrics`, timestamp and photo references. A structured event type, date precision, provenance, typed measurements, and associated seed batches are added. A log may target a seed packet directly, or remain centered on a garden, bed or planting. The original v1 timestamp is preserved and marked legacy-unspecified rather than reinterpreted as an exact capture time.

**Germination trial** records an explicit denominator, assessment kind (germination versus field emergence), actual dates, conditions, and cumulative observed counts. Rate = 100 × cumulative observed count / seeds started. Example: 15 of 20 is 75% for the synthetic trial only, not a prediction of the owner's seeds. No result means null. Repeated assessments and replicates keep the underlying numbers analyzable. Species defaults and the legacy germination override remain separate.

**Garden Journal** is a single private chronology combining dated field notes, photo sets and measurements. The all-photo gallery, garden/bed histories and seed accession views project the same linked records. The user can find and compare an observation from August, October or December without duplicating images. The proposed media ingest pipeline limits derivative image dimensions and bytes, protects original photographs, and separates data-only backup from full media delivery. Missing media must be visible, not silently discarded. No automatic location retrieval, server upload or public photo publishing.

## Compatibility and rollout

- Existing record fields, UUIDs, values, units, timestamps, references and photo bytes stay intact. Version 1 remains readable; schema v2 is a proposal.
- New archive `schema_version` is an integer and is distinct from archive serialization version and IndexedDB database version. A strict version dispatcher and deterministic additive defaults precede any write. Version 2 export is reserved until all stores and media representations are validated, not just these two records.
- JSON Schema validates record shape; cross-store foreign keys, parent cycles, chronological consistency, cumulative germination bounds and archived media bytes must be checked by the runtime before writes.
- CSV is a convenience for research. Lossless JSON and validated media bundles are authoritative backups. CSV is not a destructive restore mechanism.
- New species evidence tiers and nullable goat-safety metadata will be a separate PlantSpecies schema change. No seed or journal record implies a plant is safe.
- iPhone Safari storage persistence, compressed photo ingestion, backup reminders and standalone-file storage adapters are still implementation work. Physical iPhone testing is required before claiming these features operate reliably.

## Draft validation record

Validated all three JSON schemas with Draft 2020-12 and format checking. Seed/field-log schemas accepted four valid migrated/synthetic examples and rejected nine intentionally invalid shape examples; the journal metadata schema accepted two synthetic present/omitted media metadata examples and rejected one invalid checksum. Both legacy fixtures passed the actual Phase 1 Zod validators, and pure additive conversion matched the expected v2 fixtures without changing any v1 property. This verifies record shape and deterministic example conversion, not the unresolved runtime semantic rules, actual photo bytes, cross-store migration or iOS behavior.

Do not merge a runtime schema change until the complete migration runner, transactional database upgrade, legacy import, updated reference checks, export modes and UI acceptance checks are tested.
