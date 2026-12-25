# Photo identification and seed packet scanning — proposed

Two user-facing journal tools, built on the existing local-first records and media proposal.

## Plant identification

Take a photograph (or multiple close-ups of the same plant's different organs), add it to the Garden Journal and optionally request candidate names. The provider's proposed results are not verified identity or a livestock-safety classification. Show scientific/common names, source, score if supplied, uncertainty and an explicit unknown option. The gardener reviews and decides whether to link the observation to a species. No automatic cultivar or hybrid conclusions.

Offline mode remains manual local catalog search and unidentified journal entries. Online photo identification is optional, requires explicit consent for selected photo transmission, and cannot embed a shared API secret in a static GitHub Pages client. A later local model requires license, accuracy, iPhone memory and energy evaluation before any claim of offline plant recognition.

## Seed packet scan

Capture the front and back. Local OCR extracts candidate text and a deterministic parser proposes fields. Use the existing seed catalog and a user-confirmed match first; if requested, look up extracted names or product identifiers against manufacturer and taxonomic references. Confirm/edit individual fields before accepting. If data cannot be matched or read, preserve the original and leave fields unknown. Never assume a barcode identifies an exact cultivar or that a vendor's germination percentage is a measured local trial.

Save the reviewed SeedPacket, provenance, related FieldLog and photo evidence as one linked operation. A photograph appears in the unified journal without creating duplicate binary files. Instructions from packet, vendor and regional sources are separate claims, not silently blended into a single growing fact.

## Candidate technologies (not chosen or activated)

- [Tesseract.js self-hosted assets](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md): browser OCR with explicitly packaged worker, core and language assets. Verify actual offline behavior and memory on iPhone.
- [Pl@ntNet identification](https://my.plantnet.org/doc/api/identify) and [terms](https://my.plantnet.org/terms_of_use): optional network recognition; current terms advertise an allowance up to 500 queries/day. Account/key, attribution, permission, quota and backend cost remain implementation decisions.
- [GBIF Taxon API](https://techdocs.gbif.org/en/openapi/): taxonomic lookup; not product/cultivar verification.
- [OSU Extension coastal Oregon planting guidance](https://extension.oregonstate.edu/catalog/pub/ec-871-vegetable-gardening-oregon): contextual regional sources, not a guarantee for an individual garden.

The complete machine-readable proposal is [photo-scan-intake-contract.v1.json](photo-scan-intake-contract.v1.json). Implement after the journal, schema migration, photo limits and archive foundations are ready. No uploaded photos, lookup provider, new application dependencies or runtime schema changes are part of this checkpoint.
