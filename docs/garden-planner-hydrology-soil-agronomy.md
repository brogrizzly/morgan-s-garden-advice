# Hydrology and soil agronomy foundations

Morgan Garden Planner — design checkpoint, 2026-12-25. Complement the all-season roadmap and proposed journal/seed schemas. Basics first: a simple, private field notebook and dimensional calculator; model-based recommendations only after data quality, migration and device testing. These are candidate capabilities, not shipped runtime ones.

## 1. Physical system

Soil is a porous material with solid particles, organic matter, water, air and living organisms. Texture (sand/silt/clay), structure (aggregation and pores), soil depth, compaction and drainage govern how water enters and moves through the profile. Water content and plant availability are different: fine-textured soil can hold substantial water that is too tightly held for plants to use. Saturated soil is not necessarily appropriately watered; inadequate aeration can limit root function. See NRCS [1–3].

For a fixed-depth root-zone control volume and specified period, express all fluxes as equivalent water depth (mm):

`deltaS = P + I + C - ET - R - D`

- P: measured/estimated gross precipitation reaching the modeled surface.
- I: applied irrigation reaching that surface, not necessarily pump output.
- C: upward capillary flow across the lower boundary.
- ET: soil evaporation plus plant transpiration.
- R: net surface export/runoff; if run-on is significant, record a distinct positive inflow term.
- D: deep percolation below the lower boundary.
- S: soil-water storage. Model assumptions must explicitly account for or exclude surface interception/storage and lateral flows; no double counting of an already-effective rainfall measurement.

A changing root depth requires an additional storage/boundary treatment; do not assume fixed-root-zone conservation across changing volume. FAO [4] provides a root-zone depletion formulation and water-stress adjustments. A simplified daily balance is an educational estimate, not a substitute for bed measurements. Unknown fluxes stay unknown; zero is valid only when measured or explicitly assumed with a reason. Retain any imbalance/residual, rather than silently clamping away the discrepancy.

### Dimensional calculators

Keep the existing geometry in canonical cm. Hydrologic depth in mm, volume in liters, area in m², and calculations using explicit units.

- A(m²) = A(cm²) / 10,000.
- V(L) = waterDepth(mm) × A(m²). A 1 mm depth across 1 m² represents 1 L.
- Uniform gross irrigation from measured applied volume V: depth(mm) = V(L) / A(m²).
- Measured mean delivery Q(L/min) × elapsed minutes = delivered liters; this is not necessarily infiltrated volume.
- Infiltration trial interval rate = measured depth infiltrated (mm) / elapsed hours, with method, initial wetness, replicate/site and time retained. Do not confuse surface infiltration with deeper drainage; compare comparable conditions [3].
- Slope percent = 100 × rise/run using the same units; require nonzero run and label orientation. Elevation and paths are optional local geometry, not automatic terrain/drainage inference.
- Volumetric water content theta is a volume fraction (0–1); percent VWC is 100 × theta. Gravimetric moisture and sensor indices are distinct metrics, never interchangeable without a documented valid conversion.
- In a homogeneous effective root zone of depth Zr in meters, plant-available capacity estimate TAW(mm) = 1000 × (thetaFC − thetaPWP) × Zr; both thresholds must be independently supported, 0 ≤ thetaPWP ≤ thetaFC ≤ 1, Zr > 0. For layers, sum depth-weighted capacities over the explored profile. No guessed capacity from a generic soil name. FC is field capacity, PWP permanent wilting point [2,4].
- Potential crop ET estimate ETc = Kc × ET0 where reference evapotranspiration ET0 (mm/day) and dimensionless stage/crop coefficient Kc have provenance and appropriate context. Water stress can reduce actual ET; distinguish potential from actual, and do not treat predicted ET as irrigation prescription [4].

Synthetic arithmetic fixtures (not actual garden data): 2 m × 1.5 m bed = 3 m²; 8 mm = 24 L gross uniform surface water; 10 L across 3 m² = 3.333… mm. With P=8, I=0, C=0, ET=2, R=1, D=3 mm, deltaS=+2 mm; on 3 m² that is +6 L modeled storage. With thetaFC=0.30, thetaPWP=0.15, Zr=0.20 m, TAW=30 mm. Missing D yields unknown complete balance rather than assuming zero.

## 2. Soil agronomy: measurement groups

- Physical: soil type/texture, texture fractions (mineral sand/silt/clay; sum to 100% within documented rounding), depth/horizons, coarse fragments, aggregate stability, compaction method, bulk density, infiltration method/rate, rooting depth, cover and drainage observations.
- Chemical: pH (method, soil-to-solution medium), electrical conductivity (unit and extraction method; salinity interpretation context), lab-measured organic matter (method), nutrient analyte, extractant, units, result/qualifier and lab recommendations. Do not compare unlike nutrient tests or calculate a fertilizer dose from incomplete information. pH is logarithmic; do not average disparate readings as if they were concentrations. Nitrogen, phosphorus and potassium values require crop and lab interpretation [5,6].
- Biological: living roots, crop or cover species, visible organisms, decomposition and amendments. These are observations, not direct measurements of microbial diversity or disease diagnosis. Track soil cover, minimal unnecessary disturbance, diverse crops/roots and organic inputs; evaluate local conditions rather than generating universal amendment instructions [1,6].
- Environmental: soil temperature at a recorded depth, soil moisture with sensor/method/depth, rainfall from gauge, irrigation method and volume, saturation/ponding duration, drying, wind/salt exposure, fog, and localized runoff.

A bed, pot or soil-management area gets its own profile. Containers differ in media depth, drainage holes and boundary behavior; do not apply field-soil assumptions automatically. Dates and notes remain in journal history; profiles show a sourced summary, not replacement of observations.

Practical starter assessments: observe ponding after rain, record soil texture method (e.g., jar test as an approximation), take photos of soil structure, track moisture and temperature at a fixed depth, and link a representative laboratory sample report when obtained. Preserve raw values/units and method, date, location within the selected bed, and replicates. Follow lab or OSU sampling instructions rather than mixing distinct soil management areas [5,6]. Do not diagnose a disease, nutrient deficiency, toxicity or safe animal forage from summary observations alone.

## 3. Proposed record shapes

These are field lists for a later versioned strict JSON Schema, not fields to insert into current v1/v2 validators.

- SoilProfile: id, gardenId, bedId or management-zone ID, kind (in-ground/raised/container/unknown), validFrom, sourceRecordIds, optional texture, horizons/depth, drainage class and confidence, optional orientation/slope/cover, profileNotes, revision. Unknown values nullable; a profile update retains historical evidence.
- SoilSample: id, targetId, observedOn, observedAt nullable, sampleDepthTopCm, sampleDepthBottomCm, samplingMethod, sampleCount, labName/report reference nullable, measurement records, evidence tier/source, photo/log IDs. A measurement includes analyte, numeric value or qualifier, canonical unit with original unit/raw reading, method, detection threshold if returned, uncertainty, sample reference.
- WaterEvent: id, targetId, observedOn/time window, kind (rain/irrigation/runoff/ponding/drainage/soil_moisture), waterDepthMm or volumeL or a qualitative observation as appropriate, equipment/method, duration, area reference/snapshot, source/evidence, linked field log and photos. Do not force an exact value when only wet/dry is known.
- HydrologyEstimate: model/version, target, time interval, fixed root-depth/control-volume assumptions, all input source IDs, value/status per flux (measured/estimated/assumed_zero/unknown), output/residual and units, uncertainty/coverage, generatedAt. Never overwrite source records. A later data refresh creates a new estimate with input versions.
- AmendmentEvent: material, recorded amount/unit or unknown, area/target, method/date, source and notes, linked lab suggestion if applicable. No automatic treatment dose or nutrient balance without adequate data.

Manual entry and journal integration first. Soil tests/measurements should export with lossless JSON plus useful CSV. Preserve old IDs, dates, photo media, geometry and archived source values; introduce storage and archive changes only with reviewed migration/validation. No new store or schema version is active yet.

## 4. Coos Bay / coastal-context use case

This planner should distinguish coastal conditions from a broad USDA zone: wet-season drainage and duration of saturation, cooler growing conditions, marine fog/wind exposure, and dry-season irrigation needs. Record actual local data before classifying the gardener's soil or prescribing changes. For calendula/poppy trials, link emergence date and denominator, seed lot, soil temperature and moisture, wetness duration, light context and actual bed location as user labels, not exact GPS. Match measurements by time/depth/context; correlation is not proof of a mechanism or heritable cold tolerance.

NASA POWER provides gridded weather/solar time series, with parameter-specific data sources, resolutions, time convention and availability (see [7,8]). The planner may retrieve precipitation, temperature, wind, humidity, solar radiation and other supported parameters for a user-selected coarse reference grid. Distinguish modeled/grid data from a rain gauge or probe in the bed; store parameter, units, source dataset/version, grid or spatial metadata, time period/time basis, retrieval date, quality/missingness and revision. Cache overlapping requests and respect service guidance. No automatic exact device location, background API requirement, or fabricated soil moisture. Regional moisture products are not garden measurements.

## 5. Build gates

Phase 2: journal tags and manual measurement/unit capture, soil/water data model review, simple dimension-checked calculators, no automatic irrigation. Phase 3: water history, soil profile and water zones, comparison by bed and season; optional salinity/fertility lab report linking. Phase 4: opt-in data snapshots and versioned water-balance estimates where inputs suffice; uncertain or missing data shown explicitly. Offer a suggested inspection/watering task for user review, never actuate irrigation.

Acceptance: cm²-to-m²/L conversion rectangle and circle, zero/negative area rejection, depth vs volume validation, measured-versus-estimated provenance, texture sums, VWC bounds, FC/PWP ordering, layered root zone test, missing-flux unknown, modeled versus local observation separation, no duplicate water events, date and sample depth fidelity, CSV and media round-trip, accessible quick log, manual offline path and iPhone testing. Use conservation identities with synthetic data, not invented measurements from the user's garden.

## References

[1] USDA NRCS, [Soil Health for Water Quality and Quantity](https://www.nrcs.usda.gov/conservation-basics/soil/soil-health/soil-health-for-water-quality-and-quantity).
[2] USDA NRCS, [Soil Quality Physical Indicator Information Sheet Series: Available Water Capacity](https://www.nrcs.usda.gov/sites/default/files/2022-10/nrcs142p2_051590.pdf).
[3] USDA NRCS, [Soil Quality Indicators: Infiltration](https://www.nrcs.usda.gov/sites/default/files/2022-10/Infiltration.pdf).
[4] FAO, [Crop Evapotranspiration, Irrigation and Drainage Paper 56, Chapter 8](https://www.fao.org/4/X0490E/x0490e0e.htm).
[5] Oregon State University Extension, [How do I test my garden soil?](https://extension.oregonstate.edu/catalog/em-9685-how-do-i-test-my-garden-soil).
[6] Oregon State University Extension, [Soil: The dirty secrets of a living landscape](https://extension.oregonstate.edu/catalog/pub/em-9304-soil-dirty-secrets-living-landscape).
[7] NASA POWER, [Data methodology](https://power.larc.nasa.gov/docs/methodology/).
[8] NASA POWER, [Daily API documentation](https://power.larc.nasa.gov/docs/services/api/temporal/daily/).

Sources reviewed 2026-12-25. This design is an educational and implementation reference, not a current soil diagnosis, a calibrated hydrological model or a deployed service.
