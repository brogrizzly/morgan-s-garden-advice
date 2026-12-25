import {
  GARDEN_DOMAIN_VERSION,
  createGardenProfile,
  createUuid,
  emptyGardenDomain,
  parseGardenDomain,
  plantSpeciesSchema,
  type Bed,
  type GardenDomain,
  type GardenProfile,
  type PlantSpecies,
  type PlantingInstance,
  type PointCm,
} from './garden-planner-domain.ts';
import {
  createInitialPlan,
  parseGardenPlan,
  STORAGE_KEY,
  type GardenBed as LegacyGardenBed,
  type GardenPlan,
  type GardenPlant as LegacyGardenPlant,
} from './garden-planner.ts';
import { getSeedSpeciesRecords } from './garden-planner-catalog.ts';

export const LEGACY_GARDEN_PLANNER_STORAGE_KEY = STORAGE_KEY;
export const LEGACY_MIGRATION_MARKER = 'legacy-planner-v1-imported';
export const ACTIVE_BED_PREFERENCE_KEY = 'morgan-garden-planner-active-bed-v2';

export type MigrationOptions = {
  idFactory?: () => string;
  timestamp?: string;
};

function slugify(value: string): string {
  const normalized = value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const slug = normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
  return slug || 'flower';
}

function createUserSpecies(
  plant: LegacyGardenPlant,
  existingSlugs: Set<string>,
  timestamp: string,
  idFactory: () => string,
): PlantSpecies {
  const baseSlug = `user-${slugify(plant.label)}`;
  let slug = baseSlug;
  let suffix = 2;
  while (existingSlugs.has(slug)) slug = `${baseSlug}-${suffix++}`;
  existingSlugs.add(slug);
  return plantSpeciesSchema.parse({
    id: idFactory(),
    slug,
    commonName: plant.label,
    botanicalName: null,
    family: null,
    lifecycle: null,
    cultivarContext: 'Migrated from the earlier planner. Botanical identity and growing requirements were not recorded.',
    maturityDaysFromSeed: null,
    maturityDaysFromTransplant: null,
    indoorStartFrostOffsetDays: null,
    directSowFrostOffsetDays: null,
    transplantFrostOffsetDays: null,
    spacingCm: { min: null, typical: null, max: null },
    plantsPerSquareFoot: null,
    matureHeightCm: null,
    matureSpreadCm: null,
    rootDepthCm: null,
    sunHoursPerDay: { min: null, max: null },
    germinationTemperatureC: { min: null, max: null },
    frostToleranceC: null,
    waterNeed: null,
    nitrogenRole: null,
    seedViabilityYears: null,
    rotationCooldownYears: null,
    regionPlantingWindows: [],
    sources: [],
    dataQuality: 'user_defined',
    isUserDefined: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

function mapLegacyBed(bed: LegacyGardenBed, gardenId: string, id: string, timestamp: string): Bed {
  return {
    id,
    gardenId,
    legacyId: bed.id,
    name: bed.name,
    type: null,
    shape: 'rect',
    position: null,
    dimensions: {
      widthCm: bed.widthCm,
      lengthCm: bed.lengthCm,
      diameterCm: null,
    },
    polygonPoints: [],
    rotationDegrees: 0,
    spacingMode: null,
    sunExposure: bed.sunExposure,
    notes: bed.notes,
    displayUnitsOverride: bed.unit === 'ft' ? 'imperial' : 'metric',
    soilDepthCm: null,
    soilPH: null,
    irrigation: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function mapLegacyPlant(
  plant: LegacyGardenPlant,
  bedId: string,
  speciesId: string,
  timestamp: string,
  idFactory: () => string,
): PlantingInstance {
  const position: PointCm = { xCm: plant.xCm, yCm: plant.yCm };
  return {
    id: idFactory(),
    bedId,
    speciesId,
    cultivar: null,
    labelOverride: plant.label,
    seedPacketId: null,
    predecessorInstanceId: null,
    seasonYear: null,
    position,
    dimensions: { widthCm: null, heightCm: null, depthCm: null },
    matureSpreadCm: plant.matureSpreadCm,
    quantity: 1,
    status: 'planned',
    schedule: { pinned: false, plannedSowDate: null, plannedTransplantDate: null },
    actualDates: { sowedAt: null, transplantedAt: null, harvestedAt: null },
    spacingOverrideCm: plant.centerSpacingCm,
    intercroppingOverride: false,
    legacyId: plant.id,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function createDefaultData(options: Required<MigrationOptions>): { data: GardenDomain; activeBedId: string } {
  const data = emptyGardenDomain();
  const garden: GardenProfile = createGardenProfile('My garden', options.idFactory(), options.timestamp);
  const legacyPlan: GardenPlan = createInitialPlan(options.idFactory);
  const legacyBed = legacyPlan.beds[0];
  const bed = mapLegacyBed(legacyBed, garden.id, options.idFactory(), options.timestamp);
  data.gardens.push(garden);
  data.beds.push(bed);
  data.species.push(...getSeedSpeciesRecords(options.timestamp));
  return { data: parseGardenDomain(data), activeBedId: bed.id };
}

export function migrateLegacyGardenPlan(
  input: unknown,
  options: MigrationOptions = {},
): { data: GardenDomain; activeBedId: string; legacyBedCount: number; legacyPlantCount: number } {
  const normalizedOptions: Required<MigrationOptions> = {
    idFactory: options.idFactory ?? createUuid,
    timestamp: options.timestamp ?? new Date().toISOString(),
  };
  const legacyPlan = parseGardenPlan(input) as GardenPlan;
  const data = emptyGardenDomain();
  const garden = createGardenProfile(
    'My garden',
    normalizedOptions.idFactory(),
    normalizedOptions.timestamp,
  );
  const speciesRecords = getSeedSpeciesRecords(normalizedOptions.timestamp);
  const speciesBySlug = new Map(speciesRecords.map((species) => [species.slug, species]));
  const existingSlugs = new Set(speciesBySlug.keys());
  const legacyBedIdMap = new Map<string, string>();
  const bedRecords = legacyPlan.beds.map((legacyBed) => {
    const id = normalizedOptions.idFactory();
    legacyBedIdMap.set(legacyBed.id, id);
    return mapLegacyBed(legacyBed, garden.id, id, normalizedOptions.timestamp);
  });
  const customSpeciesByLabel = new Map<string, PlantSpecies>();
  const plantings: PlantingInstance[] = [];
  for (const legacyBed of legacyPlan.beds) {
    const bedId = legacyBedIdMap.get(legacyBed.id);
    if (!bedId) throw new Error('Legacy bed ID mapping failed.');
    for (const legacyPlant of legacyBed.plants) {
      const kindSlug = legacyPlant.kind === 'custom' ? null : legacyPlant.kind;
      let species = kindSlug ? speciesBySlug.get(kindSlug) : undefined;
      if (!species) {
        const labelKey = legacyPlant.label.trim().toLowerCase();
        species = customSpeciesByLabel.get(labelKey);
        if (!species) {
          species = createUserSpecies(legacyPlant, existingSlugs, normalizedOptions.timestamp, normalizedOptions.idFactory);
          customSpeciesByLabel.set(labelKey, species);
        }
      }
      plantings.push(mapLegacyPlant(legacyPlant, bedId, species.id, normalizedOptions.timestamp, normalizedOptions.idFactory));
    }
  }
  data.gardens.push(garden);
  data.beds.push(...bedRecords);
  data.species.push(...speciesRecords, ...customSpeciesByLabel.values());
  data.plantings.push(...plantings);

  const activeBedId = legacyBedIdMap.get(legacyPlan.activeBedId);
  if (!activeBedId) throw new Error('Legacy active bed did not map to a migrated bed.');
  const validated = parseGardenDomain({ ...data, version: GARDEN_DOMAIN_VERSION });
  return {
    data: validated,
    activeBedId,
    legacyBedCount: legacyPlan.beds.length,
    legacyPlantCount: plantings.length,
  };
}

export function createFreshGardenData(options: MigrationOptions = {}): { data: GardenDomain; activeBedId: string } {
  const normalizedOptions: Required<MigrationOptions> = {
    idFactory: options.idFactory ?? createUuid,
    timestamp: options.timestamp ?? new Date().toISOString(),
  };
  return createDefaultData(normalizedOptions);
}

export function parseLegacyGardenPlanJson(json: string): GardenPlan {
  return parseGardenPlan(JSON.parse(json) as unknown);
}
