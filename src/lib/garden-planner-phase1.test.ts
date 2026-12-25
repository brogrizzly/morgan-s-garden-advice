import assert from 'node:assert/strict';
import test from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import {
  GARDEN_DOMAIN_VERSION,
  emptyGardenDomain,
  plantSpeciesSchema,
  type GardenDomain,
  type PlantingInstance,
} from './garden-planner-domain.ts';
import {
  estimatePlantCount,
  getContainedCandidatePoints,
  getPlantingGeometryWarnings,
  getResizeWarnings,
  isCircleInsideBedLocal,
  isPointInsideBedLocal,
  localPointToWorld,
  worldPointToLocal,
  displayMeasurementToCm,
  cmToDisplayMeasurement,
  displayDensityToPlantsPerSquareFoot,
  plantsPerSquareFootToDisplay,
} from './garden-planner-geometry.ts';
import { CORE_SPECIES_FAMILIES, curatedSpeciesSeeds } from './garden-planner-catalog.ts';
import {
  ACTIVE_BED_PREFERENCE_KEY,
  LEGACY_GARDEN_PLANNER_STORAGE_KEY,
  createFreshGardenData,
} from './garden-planner-migration.ts';
import {
  GARDEN_STORE_NAMES,
  applyGardenDomainSnapshot,
  initializeGardenPlanner,
  openGardenPlannerDatabase,
  readGardenDomain,
} from './garden-planner-database.ts';
import {
  exportGardenPlannerArchive,
  importGardenPlannerArchive,
  parseGardenPlannerArchiveJson,
  sha256Blob,
} from './garden-planner-archive.ts';
import {
  createBed,
  createPlant,
  type GardenPlan,
  type GardenBed,
} from './garden-planner.ts';

const fixedTimestamp = '2026-12-23T12:00:00.000Z';

function sequentialUuid(start = 1): () => string {
  let value = start;
  return () => `f0000000-0000-4000-8000-${String(value++).padStart(12, '0')}`;
}

class MemoryStorage {
  private values = new Map<string, string>();
  constructor(initial: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(initial)) this.values.set(key, value);
  }
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function addPlanting(
  data: GardenDomain,
  options: Partial<PlantingInstance> & Pick<PlantingInstance, 'position' | 'speciesId'>,
): PlantingInstance {
  const timestamp = fixedTimestamp;
  const planting: PlantingInstance = {
    id: options.id ?? `f1000000-0000-4000-8000-${String(data.plantings.length + 1).padStart(12, '0')}`,
    bedId: options.bedId ?? data.beds[0].id,
    cultivar: null,
    labelOverride: null,
    seedPacketId: null,
    predecessorInstanceId: null,
    seasonYear: null,
    dimensions: { widthCm: null, heightCm: null, depthCm: null },
    matureSpreadCm: null,
    quantity: 1,
    status: 'planned',
    schedule: { pinned: false, plannedSowDate: null, plannedTransplantDate: null },
    actualDates: { sowedAt: null, transplantedAt: null, harvestedAt: null },
    spacingOverrideCm: null,
    intercroppingOverride: false,
    legacyId: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...options,
  };
  data.plantings.push(planting);
  return planting;
}

function makeLegacyPlan(): GardenPlan {
  const firstBed: GardenBed = {
    ...createBed('Coastal bed', 'ft', 'legacy-bed-one'),
    widthCm: 121.92,
    lengthCm: 60.96,
    sunExposure: 'part' as const,
    notes: 'Observed morning shade.',
    plants: [],
  };
  firstBed.plants.push({
    ...createPlant(firstBed, 'calendula', 30, 30, 35, 40, 'legacy-calendula'),
    label: 'Calendula row',
  });
  firstBed.plants.push({
    ...createPlant(firstBed, 'custom', 90, 30, 26, 29, 'legacy-marigold'),
    label: 'Marigold test',
  });
  const secondBed = {
    ...createBed('Greenhouse tray', 'm', 'legacy-bed-two'),
    widthCm: 200,
    lengthCm: 100,
    sunExposure: 'full' as const,
    notes: 'Raised tray notes.',
    plants: [],
  };
  return { version: 1, activeBedId: secondBed.id, beds: [firstBed, secondBed] };
}

test('offline species catalog has 20+ records across the eight stated families', () => {
  assert.ok(curatedSpeciesSeeds.length >= 20);
  const families = new Set(curatedSpeciesSeeds.map((species) => species.family));
  for (const family of CORE_SPECIES_FAMILIES) assert.ok(families.has(family), `Missing family ${family}`);
  for (const slug of ['calendula', 'california-poppy', 'sunflower', 'tulip']) {
    assert.ok(curatedSpeciesSeeds.some((species) => species.slug === slug));
  }
  assert.ok(curatedSpeciesSeeds.find((species) => species.slug === 'fava-bean')?.spacingCm.typical === null);
});

test('unit conversion uses canonical centimeters and is reversible', () => {
  assert.equal(displayMeasurementToCm(1, 'imperial'), 30.48);
  assert.equal(displayMeasurementToCm(1, 'metric'), 100);
  assert.equal(cmToDisplayMeasurement(30.48, 'imperial'), 1);
  assert.equal(cmToDisplayMeasurement(100, 'metric'), 1);
});

test('plant density display converts between square feet and square meters', () => {
  const onePerSquareFootInMetric = plantsPerSquareFootToDisplay(1, 'metric');
  assert.ok(Math.abs(onePerSquareFootInMetric - 10.7639104167) < 1e-8);
  assert.ok(Math.abs(displayDensityToPlantsPerSquareFoot(onePerSquareFootInMetric, 'metric') - 1) < 1e-10);
});

test('rectangular count formulas preserve the requested row and square-foot estimates', () => {
  const data = createFreshGardenData({ idFactory: sequentialUuid(10), timestamp: fixedTimestamp }).data;
  const bed = {
    shape: 'rect' as const,
    dimensions: { widthCm: 121.92, lengthCm: 60.96, diameterCm: null },
    polygonPoints: [],
  };
  const rowCount = estimatePlantCount(bed, 'row', {
    spacingCm: { min: 30, typical: 30, max: 30 },
    plantsPerSquareFoot: null,
  });
  assert.equal(rowCount.count, Math.floor(121.92 / 30) * Math.floor(60.96 / 30));
  assert.equal(rowCount.method, 'row-formula');
  const densityCount = estimatePlantCount(bed, 'square_foot', {
    spacingCm: { min: null, typical: null, max: null },
    plantsPerSquareFoot: 2.5,
  });
  assert.equal(densityCount.count, Math.floor((121.92 / 30.48) * (60.96 / 30.48) * 2.5));
  assert.equal(densityCount.method, 'square-foot-formula');
  assert.ok(data.species.length > 0);
});

test('actual bed boundaries include edges and reject points beyond circles and polygons', () => {
  const circle = {
    shape: 'circle' as const,
    dimensions: { widthCm: 100, lengthCm: 100, diameterCm: 100 },
    polygonPoints: [],
  };
  assert.equal(isPointInsideBedLocal({ xCm: 50, yCm: 50 }, circle), true);
  assert.equal(isPointInsideBedLocal({ xCm: 100, yCm: 50 }, circle), true);
  assert.equal(isPointInsideBedLocal({ xCm: 100, yCm: 100 }, circle), false);
  const polygon = {
    shape: 'polygon' as const,
    dimensions: { widthCm: null, lengthCm: null, diameterCm: null },
    polygonPoints: [
      { xCm: 0, yCm: 0 },
      { xCm: 100, yCm: 0 },
      { xCm: 100, yCm: 40 },
      { xCm: 40, yCm: 40 },
      { xCm: 40, yCm: 100 },
      { xCm: 0, yCm: 100 },
    ],
  };
  assert.equal(isPointInsideBedLocal({ xCm: 20, yCm: 80 }, polygon), true);
  assert.equal(isPointInsideBedLocal({ xCm: 80, yCm: 80 }, polygon), false);
  assert.equal(isPointInsideBedLocal({ xCm: 40, yCm: 75 }, polygon), true);
});

test('hex candidate centers stay within real non-rectangular bed boundaries', () => {
  const circle = {
    shape: 'circle' as const,
    dimensions: { widthCm: 100, lengthCm: 100, diameterCm: 100 },
    polygonPoints: [],
  };
  const candidates = getContainedCandidatePoints(circle, 'intensive_hex', 15);
  assert.ok(candidates.points.length > 0);
  assert.ok(candidates.points.every((point) => isPointInsideBedLocal(point, circle)));
  assert.equal(isCircleInsideBedLocal({ xCm: 50, yCm: 50 }, 50, circle), true);
  assert.equal(isCircleInsideBedLocal({ xCm: 50, yCm: 50 }, 51, circle), false);
});

test('rotated bed transforms round-trip and resize warnings preserve existing plantings', () => {
  const bed = {
    position: { xCm: 200, yCm: 300 },
    rotationDegrees: 90,
  };
  const original = { xCm: 25, yCm: 40 };
  const world = localPointToWorld(original, bed);
  assert.ok(world);
  const local = worldPointToLocal(world, bed);
  assert.ok(local);
  assert.ok(Math.abs(local.xCm - original.xCm) < 1e-8);
  assert.ok(Math.abs(local.yCm - original.yCm) < 1e-8);
  const data = createFreshGardenData({ idFactory: sequentialUuid(100), timestamp: fixedTimestamp }).data;
  const currentBed = data.beds[0];
  const planting = addPlanting(data, { speciesId: data.species[0].id, position: { xCm: 100, yCm: 100 } });
  const warnings = getResizeWarnings(currentBed, {
    shape: 'rect',
    dimensions: { widthCm: 50, lengthCm: 50, diameterCm: null },
    polygonPoints: [],
  }, [planting]);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].plantingId, planting.id);
  assert.equal(data.plantings.length, 1);
});

test('spacing and mature-spread warnings are separate and intercropping can override center spacing', () => {
  const data = createFreshGardenData({ idFactory: sequentialUuid(300), timestamp: fixedTimestamp }).data;
  const calendula = data.species.find((species) => species.slug === 'calendula');
  assert.ok(calendula);
  const first = addPlanting(data, {
    speciesId: calendula.id,
    position: { xCm: 40, yCm: 40 },
    spacingOverrideCm: 40,
    matureSpreadCm: 60,
  });
  const second = addPlanting(data, {
    speciesId: calendula.id,
    position: { xCm: 70, yCm: 40 },
    spacingOverrideCm: 40,
    matureSpreadCm: 60,
  });
  let warnings = getPlantingGeometryWarnings(data.beds[0], data.plantings, new Map(data.species.map((species) => [species.id, species])));
  assert.ok(warnings.some((warning) => warning.code === 'center-spacing'));
  assert.ok(warnings.some((warning) => warning.code === 'mature-spread-overlap'));
  second.intercroppingOverride = true;
  warnings = getPlantingGeometryWarnings(data.beds[0], data.plantings, new Map(data.species.map((species) => [species.id, species])));
  assert.equal(warnings.some((warning) => warning.code === 'center-spacing'), false);
  assert.ok(warnings.some((warning) => warning.code === 'mature-spread-overlap'));
  assert.notEqual(first.id, second.id);
});

test('legacy plan migrates without deleting its localStorage backup or changing bed/plant data', async () => {
  const legacyPlan = makeLegacyPlan();
  const legacyJson = JSON.stringify(legacyPlan);
  const storage = new MemoryStorage({ [LEGACY_GARDEN_PLANNER_STORAGE_KEY]: legacyJson });
  const factory = new IDBFactory();
  const boot = await initializeGardenPlanner({
    indexedDbFactory: factory,
    storage,
    timestamp: fixedTimestamp,
    idFactory: sequentialUuid(1000),
  });
  assert.equal(boot.migrationStatus, 'migrated-legacy');
  assert.equal(storage.getItem(LEGACY_GARDEN_PLANNER_STORAGE_KEY), legacyJson);
  assert.equal(boot.data.beds.length, 2);
  assert.equal(boot.data.beds[0].name, 'Coastal bed');
  assert.equal(boot.data.beds[0].sunExposure, 'part');
  assert.equal(boot.data.beds[0].notes, 'Observed morning shade.');
  assert.equal(boot.data.beds[0].displayUnitsOverride, 'imperial');
  assert.equal(boot.data.beds[0].position, null);
  assert.equal(boot.data.plantings.length, 2);
  assert.equal(boot.data.plantings[0].position.xCm, 30);
  assert.equal(boot.data.plantings[0].spacingOverrideCm, 35);
  assert.equal(boot.data.plantings[0].matureSpreadCm, 40);
  assert.equal(boot.data.plantings[0].labelOverride, 'Calendula row');
  assert.equal(boot.data.beds.find((bed) => bed.name === 'Greenhouse tray')?.displayUnitsOverride, 'metric');
  assert.equal(storage.getItem(ACTIVE_BED_PREFERENCE_KEY), boot.activeBedId);
  assert.ok(boot.data.species.some((species) => species.isUserDefined && species.commonName === 'Marigold test'));
  const originalPlantIds = boot.data.plantings.map((planting) => planting.id);
  boot.db.close();

  const reopened = await initializeGardenPlanner({
    indexedDbFactory: factory,
    storage,
    timestamp: fixedTimestamp,
    idFactory: sequentialUuid(2000),
  });
  assert.equal(reopened.migrationStatus, 'migrated-legacy');
  assert.deepEqual(reopened.data.plantings.map((planting) => planting.id), originalPlantIds);
  reopened.db.close();
});

test('invalid legacy save is left untouched and is never silently overwritten', async () => {
  const invalidJson = '{ broken planner data';
  const storage = new MemoryStorage({ [LEGACY_GARDEN_PLANNER_STORAGE_KEY]: invalidJson });
  const boot = await initializeGardenPlanner({
    indexedDbFactory: new IDBFactory(),
    storage,
    timestamp: fixedTimestamp,
    idFactory: sequentialUuid(2500),
  });
  assert.equal(boot.migrationStatus, 'legacy-invalid');
  assert.equal(storage.getItem(LEGACY_GARDEN_PLANNER_STORAGE_KEY), invalidJson);
  assert.match(boot.migrationNotice ?? '', /remains untouched/i);
  assert.ok(boot.data.beds.length > 0);
  boot.db.close();
});

test('IndexedDB edits persist after re-opening the browser database', async () => {
  const factory = new IDBFactory();
  const storage = new MemoryStorage();
  const boot = await initializeGardenPlanner({
    indexedDbFactory: factory,
    storage,
    timestamp: fixedTimestamp,
    idFactory: sequentialUuid(3000),
  });
  const edited = structuredClone(boot.data);
  edited.beds[0].notes = 'Saved on this device only.';
  await applyGardenDomainSnapshot(boot.db, edited);
  boot.db.close();
  const reopened = await initializeGardenPlanner({
    indexedDbFactory: factory,
    storage,
    timestamp: fixedTimestamp,
    idFactory: sequentialUuid(4000),
  });
  assert.equal(reopened.data.beds[0].notes, 'Saved on this device only.');
  reopened.db.close();
});

test('importing a photo archive into an empty database is lossless and repeatable', async () => {
  const original = createFreshGardenData({ idFactory: sequentialUuid(5000), timestamp: fixedTimestamp }).data;
  const customSpecies = plantSpeciesSchema.parse({
    ...original.species[0],
    id: sequentialUuid(5100)(),
    slug: 'user-garden-flower',
    commonName: 'User garden flower',
    botanicalName: null,
    family: null,
    cultivarContext: 'Entered by the gardener.',
    sources: [],
    dataQuality: 'user_defined',
    isUserDefined: true,
  });
  original.species.push(customSpecies);
  const planting = addPlanting(original, {
    id: sequentialUuid(5200)(),
    speciesId: customSpecies.id,
    position: { xCm: 50, yCm: 50 },
  });
  const photoId = sequentialUuid(5300)();
  const fieldLogId = sequentialUuid(5400)();
  const log = {
    id: fieldLogId,
    timestamp: fixedTimestamp,
    targetType: 'planting' as const,
    targetId: planting.id,
    event: 'photo note',
    notes: 'A private local field note.',
    transcript: null,
    photoIds: [photoId],
    metrics: {},
    createdAt: fixedTimestamp,
    updatedAt: fixedTimestamp,
  };
  const blob = new Blob([new TextEncoder().encode('local flower photo sample')], { type: 'image/png' });
  original.fieldLogs.push(log);
  original.photoBlobs.push({
    id: photoId,
    fieldLogId,
    name: 'flower.png',
    mediaType: blob.type,
    sizeBytes: blob.size,
    sha256: await sha256Blob(blob),
    blob,
    createdAt: fixedTimestamp,
  });
  const sourceDb = await openGardenPlannerDatabase(new IDBFactory());
  await applyGardenDomainSnapshot(sourceDb, original);
  const archive = await exportGardenPlannerArchive(sourceDb, fixedTimestamp);
  const targetDb = await openGardenPlannerDatabase(new IDBFactory());
  const imported = await importGardenPlannerArchive(targetDb, archive);
  assert.ok(imported.totalAdded > 0);
  const restored = await readGardenDomain(targetDb);
  assert.equal(restored.species.find((species) => species.id === customSpecies.id)?.commonName, 'User garden flower');
  assert.equal(restored.fieldLogs[0].notes, 'A private local field note.');
  assert.equal(restored.photoBlobs[0].blob.size, blob.size);
  assert.equal(restored.photoBlobs[0].sha256, await sha256Blob(restored.photoBlobs[0].blob));
  const repeat = await importGardenPlannerArchive(targetDb, archive);
  assert.equal(repeat.totalAdded, 0);
  assert.ok(repeat.totalSkipped > 0);
  assert.equal((await readGardenDomain(targetDb)).photoBlobs.length, 1);
  sourceDb.close();
  targetDb.close();
});

test('archive import rejects invalid references and photo checksum changes before writing', async () => {
  const base = createFreshGardenData({ idFactory: sequentialUuid(6000), timestamp: fixedTimestamp }).data;
  const db = await openGardenPlannerDatabase(new IDBFactory());
  const invalidReference = {
    format: 'morgan-garden-planner',
    archiveVersion: 1,
    exportedAt: fixedTimestamp,
    domain: {
      ...base,
      beds: [{ ...base.beds[0], gardenId: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }],
      photoBlobs: [],
    },
  };
  await assert.rejects(
    importGardenPlannerArchive(db, JSON.stringify(invalidReference)),
  );
  assert.equal((await readGardenDomain(db)).gardens.length, 0);

  const archiveData = { ...emptyGardenDomain(), ...base, version: GARDEN_DOMAIN_VERSION };
  const logId = sequentialUuid(6100)();
  const photoId = sequentialUuid(6200)();
  archiveData.fieldLogs.push({
    id: logId,
    timestamp: fixedTimestamp,
    targetType: 'garden',
    targetId: archiveData.gardens[0].id,
    event: null,
    notes: null,
    transcript: null,
    photoIds: [photoId],
    metrics: {},
    createdAt: fixedTimestamp,
    updatedAt: fixedTimestamp,
  });
  const blob = new Blob(['safe'], { type: 'image/png' });
  archiveData.photoBlobs.push({
    id: photoId,
    fieldLogId: logId,
    name: 'safe.png',
    mediaType: blob.type,
    sizeBytes: blob.size,
    sha256: await sha256Blob(blob),
    blob,
    createdAt: fixedTimestamp,
  });
  const sourceDb = await openGardenPlannerDatabase(new IDBFactory());
  await applyGardenDomainSnapshot(sourceDb, archiveData);
  const json = await exportGardenPlannerArchive(sourceDb, fixedTimestamp);
  const altered = JSON.parse(json) as { domain: { photoBlobs: Array<{ base64: string }> } };
  altered.domain.photoBlobs[0].base64 = 'YnJva2U=';
  await assert.rejects(parseGardenPlannerArchiveJson(JSON.stringify(altered)), /checksum|byte count/i);
  assert.equal((await readGardenDomain(db)).gardens.length, 0);
  sourceDb.close();
  db.close();
});

test('archive conflicts do not overwrite existing records', async () => {
  const factory = new IDBFactory();
  const sourceDb = await openGardenPlannerDatabase(factory);
  const data = createFreshGardenData({ idFactory: sequentialUuid(7000), timestamp: fixedTimestamp }).data;
  await applyGardenDomainSnapshot(sourceDb, data);
  const archive = await exportGardenPlannerArchive(sourceDb, fixedTimestamp);
  const targetDb = await openGardenPlannerDatabase(new IDBFactory());
  const conflicting = structuredClone(data);
  conflicting.gardens[0].name = 'A different existing garden';
  await applyGardenDomainSnapshot(targetDb, conflicting);
  await assert.rejects(importGardenPlannerArchive(targetDb, archive), /differs from the file/i);
  assert.equal((await readGardenDomain(targetDb)).gardens[0].name, 'A different existing garden');
  sourceDb.close();
  targetDb.close();
});

test('all phase-one stores are versioned and available locally', () => {
  assert.equal(GARDEN_DOMAIN_VERSION, 1);
  assert.deepEqual(GARDEN_STORE_NAMES, [
    'gardens',
    'beds',
    'species',
    'plantings',
    'shadeObstacles',
    'companionEdges',
    'seedPackets',
    'fieldLogs',
    'weatherSnapshots',
    'photoBlobs',
  ]);
  assert.ok(emptyGardenDomain().photoBlobs.length === 0);
});
