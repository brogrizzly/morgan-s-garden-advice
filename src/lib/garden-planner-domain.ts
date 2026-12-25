import { z } from 'zod';

export const GARDEN_DOMAIN_VERSION = 1 as const;
export type DisplayUnits = 'metric' | 'imperial';
export type BedShape = 'rect' | 'circle' | 'polygon';
export type BedType = 'raised' | 'in-ground' | 'container' | 'trellis' | null;
export type SpacingMode = 'square_foot' | 'intensive_hex' | 'row' | null;
export type PointCm = { xCm: number; yCm: number };

const uuidSchema = z.string().uuid();
const timestampSchema = z.string().datetime({ offset: true });
const positiveNumberSchema = z.number().finite().positive();
const nullablePositiveNumberSchema = positiveNumberSchema.nullable();
const monthDaySchema = z.string().regex(/^\d{2}-\d{2}$/).refine((value) => {
  const [month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(2000, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}, 'Expected a valid MM-DD date.');

export const pointCmSchema = z.object({
  xCm: z.number().finite(),
  yCm: z.number().finite(),
}).strict();

const sourceSchema = z.object({
  sourceId: z.string().trim().min(1).max(80),
  verifiedFields: z.array(z.string().trim().min(1).max(100)).min(1),
  cultivarOrRegionContext: z.string().max(500).nullable(),
}).strict();

const regionWindowSchema = z.object({
  region: z.string().trim().min(1).max(100),
  months: z.array(z.number().int().min(1).max(12)).min(1).max(12),
  sourceId: z.string().trim().min(1).max(80),
}).strict();

export const gardenProfileSchema = z.object({
  id: uuidSchema,
  name: z.string().trim().min(1).max(100),
  coarseLatitude: z.number().finite().min(-90).max(90).nullable(),
  coarseLongitude: z.number().finite().min(-180).max(180).nullable(),
  zone: z.string().trim().max(40).nullable(),
  springFrostMonthDay: monthDaySchema.nullable(),
  fallFrostMonthDay: monthDaySchema.nullable(),
  compassNorthDegrees: z.number().finite().min(0).lt(360).nullable(),
  displayUnits: z.enum(['metric', 'imperial']),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();
export type GardenProfile = z.infer<typeof gardenProfileSchema>;

const bedDimensionsSchema = z.object({
  widthCm: nullablePositiveNumberSchema,
  lengthCm: nullablePositiveNumberSchema,
  diameterCm: nullablePositiveNumberSchema,
}).strict();

function polygonAreaTwice(points: PointCm[]): number {
  let area = 0;
  for (let index = 0; index < points.length; index++) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    area += current.xCm * next.yCm - next.xCm * current.yCm;
  }
  return area;
}

function segmentsCross(a: PointCm, b: PointCm, c: PointCm, d: PointCm): boolean {
  const orientation = (p: PointCm, q: PointCm, r: PointCm) =>
    (q.xCm - p.xCm) * (r.yCm - p.yCm) - (q.yCm - p.yCm) * (r.xCm - p.xCm);
  const epsilon = 1e-8;
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  return ((o1 > epsilon && o2 < -epsilon) || (o1 < -epsilon && o2 > epsilon)) &&
    ((o3 > epsilon && o4 < -epsilon) || (o3 < -epsilon && o4 > epsilon));
}

function isSimplePolygon(points: PointCm[]): boolean {
  for (let first = 0; first < points.length; first++) {
    const firstNext = (first + 1) % points.length;
    for (let second = first + 1; second < points.length; second++) {
      const secondNext = (second + 1) % points.length;
      if (first === second || firstNext === second || secondNext === first) continue;
      if (segmentsCross(points[first], points[firstNext], points[second], points[secondNext])) return false;
    }
  }
  return true;
}

export const bedSchema = z.object({
  id: uuidSchema,
  gardenId: uuidSchema,
  legacyId: z.string().max(100).nullable(),
  name: z.string().trim().min(1).max(100),
  type: z.enum(['raised', 'in-ground', 'container', 'trellis']).nullable(),
  shape: z.enum(['rect', 'circle', 'polygon']),
  position: pointCmSchema.nullable(),
  dimensions: bedDimensionsSchema,
  polygonPoints: z.array(pointCmSchema).max(500),
  rotationDegrees: z.number().finite().min(0).lt(360),
  spacingMode: z.enum(['square_foot', 'intensive_hex', 'row']).nullable(),
  sunExposure: z.enum(['full', 'part', 'shade', 'unknown']).nullable(),
  notes: z.string().max(2000),
  displayUnitsOverride: z.enum(['metric', 'imperial']).nullable(),
  soilDepthCm: nullablePositiveNumberSchema,
  soilPH: z.number().finite().min(0).max(14).nullable(),
  irrigation: z.string().trim().max(200).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict().superRefine((bed, context) => {
  if (bed.shape === 'rect' && (!bed.dimensions.widthCm || !bed.dimensions.lengthCm)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['dimensions'], message: 'Rectangular beds need width and length.' });
  }
  if (bed.shape === 'circle' && !bed.dimensions.diameterCm) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['dimensions', 'diameterCm'], message: 'Circular beds need a diameter.' });
  }
  if (bed.shape === 'polygon' && bed.polygonPoints.length < 3) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['polygonPoints'], message: 'Polygon beds need at least three points.' });
  }
  if (bed.shape === 'polygon' && bed.polygonPoints.length >= 3 && Math.abs(polygonAreaTwice(bed.polygonPoints)) < 1e-8) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['polygonPoints'], message: 'Polygon beds need a non-zero area.' });
  }
  if (bed.shape === 'polygon' && bed.polygonPoints.length >= 3 && !isSimplePolygon(bed.polygonPoints)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['polygonPoints'], message: 'Polygon boundary edges cannot cross.' });
  }
  if (bed.shape !== 'polygon' && bed.polygonPoints.length > 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['polygonPoints'], message: 'Only polygon beds can have polygon points.' });
  }
  if (bed.shape === 'circle' && bed.dimensions.widthCm !== null && bed.dimensions.widthCm !== bed.dimensions.diameterCm) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['dimensions', 'widthCm'], message: 'Circle width must match its diameter when provided.' });
  }
  if (bed.shape === 'circle' && bed.dimensions.lengthCm !== null && bed.dimensions.lengthCm !== bed.dimensions.diameterCm) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['dimensions', 'lengthCm'], message: 'Circle length must match its diameter when provided.' });
  }
  if (bed.shape === 'rect' && bed.dimensions.diameterCm !== null) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['dimensions', 'diameterCm'], message: 'Rectangular beds cannot have a circle diameter.' });
  }
  if (bed.shape === 'polygon' && (bed.dimensions.widthCm !== null || bed.dimensions.lengthCm !== null || bed.dimensions.diameterCm !== null)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['dimensions'], message: 'Polygon bounds come from their points; scalar dimensions must be null.' });
  }
});
export type Bed = z.infer<typeof bedSchema>;

const lifecycleSchema = z.enum([
  'annual',
  'biennial',
  'perennial',
  'annual_or_biennial',
  'annual_or_perennial',
  'mixed',
]).nullable();

export const plantSpeciesSchema = z.object({
  id: uuidSchema,
  slug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  commonName: z.string().trim().min(1).max(100),
  botanicalName: z.string().trim().max(150).nullable(),
  family: z.string().trim().max(100).nullable(),
  lifecycle: lifecycleSchema,
  cultivarContext: z.string().max(500).nullable(),
  maturityDaysFromSeed: z.number().finite().positive().nullable(),
  maturityDaysFromTransplant: z.number().finite().positive().nullable(),
  indoorStartFrostOffsetDays: z.number().int().nullable(),
  directSowFrostOffsetDays: z.number().int().nullable(),
  transplantFrostOffsetDays: z.number().int().nullable(),
  spacingCm: z.object({
    min: nullablePositiveNumberSchema,
    typical: nullablePositiveNumberSchema,
    max: nullablePositiveNumberSchema,
  }).strict(),
  plantsPerSquareFoot: nullablePositiveNumberSchema,
  matureHeightCm: nullablePositiveNumberSchema,
  matureSpreadCm: nullablePositiveNumberSchema,
  rootDepthCm: nullablePositiveNumberSchema,
  sunHoursPerDay: z.object({
    min: z.number().finite().min(0).max(24).nullable(),
    max: z.number().finite().min(0).max(24).nullable(),
  }).strict(),
  germinationTemperatureC: z.object({
    min: z.number().finite().nullable(),
    max: z.number().finite().nullable(),
  }).strict(),
  frostToleranceC: z.number().finite().nullable(),
  waterNeed: z.enum(['low', 'moderate', 'high']).nullable(),
  nitrogenRole: z.enum(['fixer', 'heavy_feeder', 'light_feeder', 'unknown']).nullable(),
  seedViabilityYears: nullablePositiveNumberSchema,
  rotationCooldownYears: z.number().int().min(0).nullable(),
  regionPlantingWindows: z.array(regionWindowSchema).max(100),
  sources: z.array(sourceSchema).max(100),
  dataQuality: z.enum(['source_backed', 'derived_estimate', 'illustrative', 'user_defined']),
  isUserDefined: z.boolean(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict().superRefine((species, context) => {
  const { min, typical, max } = species.spacingCm;
  if (min !== null && max !== null && min > max) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['spacingCm'], message: 'Minimum spacing cannot exceed maximum spacing.' });
  }
  if (typical !== null && ((min !== null && typical < min) || (max !== null && typical > max))) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['spacingCm', 'typical'], message: 'Typical spacing must be within the source range.' });
  }
  if (species.dataQuality === 'user_defined' && !species.isUserDefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['isUserDefined'], message: 'User-defined species must be marked as user-defined.' });
  }
});
export type PlantSpecies = z.infer<typeof plantSpeciesSchema>;

const plantingScheduleSchema = z.object({
  pinned: z.boolean(),
  plannedSowDate: z.string().date().nullable(),
  plannedTransplantDate: z.string().date().nullable(),
}).strict();

const plantingActualDatesSchema = z.object({
  sowedAt: timestampSchema.nullable(),
  transplantedAt: timestampSchema.nullable(),
  harvestedAt: timestampSchema.nullable(),
}).strict();

export const plantingInstanceSchema = z.object({
  id: uuidSchema,
  bedId: uuidSchema,
  speciesId: uuidSchema,
  cultivar: z.string().trim().max(100).nullable(),
  labelOverride: z.string().trim().max(100).nullable(),
  seedPacketId: uuidSchema.nullable(),
  predecessorInstanceId: uuidSchema.nullable(),
  seasonYear: z.number().int().min(1900).max(9999).nullable(),
  position: pointCmSchema,
  dimensions: z.object({
    widthCm: nullablePositiveNumberSchema,
    heightCm: nullablePositiveNumberSchema,
    depthCm: nullablePositiveNumberSchema,
  }).strict(),
  matureSpreadCm: nullablePositiveNumberSchema,
  quantity: z.number().finite().positive(),
  status: z.enum(['planned', 'started', 'transplanted', 'established', 'harvested', 'failed']),
  schedule: plantingScheduleSchema,
  actualDates: plantingActualDatesSchema,
  spacingOverrideCm: nullablePositiveNumberSchema,
  intercroppingOverride: z.boolean(),
  legacyId: z.string().max(100).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();
export type PlantingInstance = z.infer<typeof plantingInstanceSchema>;

const obstacleGeometrySchema = z.object({
  shape: z.enum(['rect', 'circle', 'polygon']),
  position: pointCmSchema.nullable(),
  rotationDegrees: z.number().finite().min(0).lt(360),
  dimensions: bedDimensionsSchema,
  polygonPoints: z.array(pointCmSchema).max(500),
}).strict();

export const shadeObstacleSchema = z.object({
  id: uuidSchema,
  gardenId: uuidSchema,
  name: z.string().trim().min(1).max(100),
  geometry: obstacleGeometrySchema,
  heightCm: nullablePositiveNumberSchema,
  seasonalTransmittance: z.object({
    spring: z.number().finite().min(0).max(1).nullable(),
    summer: z.number().finite().min(0).max(1).nullable(),
    fall: z.number().finite().min(0).max(1).nullable(),
    winter: z.number().finite().min(0).max(1).nullable(),
  }).strict(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();
export type ShadeObstacle = z.infer<typeof shadeObstacleSchema>;

export const companionEdgeSchema = z.object({
  id: uuidSchema,
  sourceSpeciesId: uuidSchema,
  targetSpeciesId: uuidSchema,
  direction: z.enum(['directed', 'bidirectional']),
  relation: z.string().trim().min(1).max(100),
  mechanism: z.string().max(1000).nullable(),
  evidenceTier: z.enum(['research', 'extension', 'observational', 'folklore']).nullable(),
  sourceIds: z.array(z.string().trim().min(1).max(80)).max(100),
  note: z.string().max(1000).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();
export type CompanionEdge = z.infer<typeof companionEdgeSchema>;

export const seedPacketSchema = z.object({
  id: uuidSchema,
  speciesId: uuidSchema,
  cultivar: z.string().trim().max(100).nullable(),
  vendor: z.string().trim().max(100).nullable(),
  packYear: z.number().int().min(1900).max(9999).nullable(),
  estimatedQuantity: z.number().finite().nonnegative().nullable(),
  germinationOverride: z.number().finite().min(0).max(100).nullable(),
  notes: z.string().max(2000).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();
export type SeedPacket = z.infer<typeof seedPacketSchema>;

export const fieldLogSchema = z.object({
  id: uuidSchema,
  timestamp: timestampSchema,
  targetType: z.enum(['garden', 'bed', 'planting']),
  targetId: uuidSchema,
  event: z.string().trim().max(120).nullable(),
  notes: z.string().max(10_000).nullable(),
  transcript: z.string().max(10_000).nullable(),
  photoIds: z.array(uuidSchema).max(100),
  metrics: z.record(z.union([z.number().finite(), z.string(), z.boolean(), z.null()])),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();
export type FieldLog = z.infer<typeof fieldLogSchema>;

export const weatherSnapshotSchema = z.object({
  id: uuidSchema,
  gardenId: uuidSchema,
  date: z.string().date(),
  precipitationMm: z.number().finite().nonnegative().nullable(),
  precipitationProbability: z.number().finite().min(0).max(100).nullable(),
  temperatureMinC: z.number().finite().nullable(),
  temperatureMaxC: z.number().finite().nullable(),
  estimatedSoilTemperatureC: z.number().finite().nullable(),
  advisories: z.array(z.string().max(500)).max(100),
  fetchedAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).strict();
export type WeatherSnapshot = z.infer<typeof weatherSnapshotSchema>;

export const photoBlobSchema = z.object({
  id: uuidSchema,
  fieldLogId: uuidSchema,
  name: z.string().trim().min(1).max(255),
  mediaType: z.string().trim().min(1).max(100),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  blob: z.instanceof(Blob),
  createdAt: timestampSchema,
}).strict().superRefine((photo, context) => {
  if (photo.sizeBytes !== photo.blob.size) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['sizeBytes'], message: 'Photo byte count must match its Blob.' });
  }
  if (photo.mediaType !== photo.blob.type) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['mediaType'], message: 'Photo media type must match its Blob.' });
  }
});
export type PhotoBlob = z.infer<typeof photoBlobSchema>;

export const gardenDomainSchema = z.object({
  version: z.literal(GARDEN_DOMAIN_VERSION),
  gardens: z.array(gardenProfileSchema),
  beds: z.array(bedSchema),
  species: z.array(plantSpeciesSchema),
  plantings: z.array(plantingInstanceSchema),
  shadeObstacles: z.array(shadeObstacleSchema),
  companionEdges: z.array(companionEdgeSchema),
  seedPackets: z.array(seedPacketSchema),
  fieldLogs: z.array(fieldLogSchema),
  weatherSnapshots: z.array(weatherSnapshotSchema),
  photoBlobs: z.array(photoBlobSchema),
}).strict().superRefine((data, context) => {
  const uniqueIds = (rows: Array<{ id: string }>, path: string) => {
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      if (seen.has(row.id)) context.addIssue({ code: z.ZodIssueCode.custom, path: [path, index, 'id'], message: `${path} IDs must be unique.` });
      seen.add(row.id);
    });
  };
  uniqueIds(data.gardens, 'gardens');
  uniqueIds(data.beds, 'beds');
  uniqueIds(data.species, 'species');
  uniqueIds(data.plantings, 'plantings');
  uniqueIds(data.shadeObstacles, 'shadeObstacles');
  uniqueIds(data.companionEdges, 'companionEdges');
  uniqueIds(data.seedPackets, 'seedPackets');
  uniqueIds(data.fieldLogs, 'fieldLogs');
  uniqueIds(data.weatherSnapshots, 'weatherSnapshots');
  uniqueIds(data.photoBlobs, 'photoBlobs');

  const fk = (rows: Array<{ id: string }>, ids: Set<string>, path: string, field: string) => {
    rows.forEach((row, index) => {
      const value = (row as Record<string, unknown>)[field];
      if (typeof value === 'string' && !ids.has(value)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: [path, index, field], message: `${field} references a missing record.` });
      }
    });
  };
  const gardenIds = new Set(data.gardens.map((row) => row.id));
  const bedIds = new Set(data.beds.map((row) => row.id));
  const speciesIds = new Set(data.species.map((row) => row.id));
  const plantingIds = new Set(data.plantings.map((row) => row.id));
  const seedPacketIds = new Set(data.seedPackets.map((row) => row.id));
  const fieldLogIds = new Set(data.fieldLogs.map((row) => row.id));
  const photoById = new Map(data.photoBlobs.map((row) => [row.id, row]));
  fk(data.beds, gardenIds, 'beds', 'gardenId');
  fk(data.shadeObstacles, gardenIds, 'shadeObstacles', 'gardenId');
  fk(data.weatherSnapshots, gardenIds, 'weatherSnapshots', 'gardenId');
  fk(data.plantings, bedIds, 'plantings', 'bedId');
  fk(data.plantings, speciesIds, 'plantings', 'speciesId');
  fk(data.seedPackets, speciesIds, 'seedPackets', 'speciesId');
  fk(data.companionEdges, speciesIds, 'companionEdges', 'sourceSpeciesId');
  fk(data.companionEdges, speciesIds, 'companionEdges', 'targetSpeciesId');
  fk(data.fieldLogs, new Set([...gardenIds, ...bedIds, ...plantingIds]), 'fieldLogs', 'targetId');
  fk(data.photoBlobs, fieldLogIds, 'photoBlobs', 'fieldLogId');
  fk(data.plantings, seedPacketIds, 'plantings', 'seedPacketId');
  fk(data.plantings, plantingIds, 'plantings', 'predecessorInstanceId');
  data.fieldLogs.forEach((log, logIndex) => {
    for (const [photoIndex, photoId] of log.photoIds.entries()) {
      const photo = photoById.get(photoId);
      if (!photo || photo.fieldLogId !== log.id) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['fieldLogs', logIndex, 'photoIds', photoIndex], message: 'Field log photo reference is missing or belongs to another log.' });
      }
    }
  });

  const slugs = new Set<string>();
  data.species.forEach((species, index) => {
    if (slugs.has(species.slug)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['species', index, 'slug'], message: 'Species slugs must be unique.' });
    }
    slugs.add(species.slug);
  });
  data.fieldLogs.forEach((log, index) => {
    const targetIds = log.targetType === 'garden' ? gardenIds : log.targetType === 'bed' ? bedIds : plantingIds;
    if (!targetIds.has(log.targetId)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['fieldLogs', index, 'targetId'], message: 'Field log target does not match its target type.' });
    }
  });
  data.plantings.forEach((planting, index) => {
    if (planting.predecessorInstanceId === planting.id) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['plantings', index, 'predecessorInstanceId'], message: 'A planting cannot be its own predecessor.' });
    }
  });
});
export type GardenDomain = z.infer<typeof gardenDomainSchema>;

export function parseGardenDomain(value: unknown): GardenDomain {
  return gardenDomainSchema.parse(value);
}

export function emptyGardenDomain(): GardenDomain {
  return {
    version: GARDEN_DOMAIN_VERSION,
    gardens: [],
    beds: [],
    species: [],
    plantings: [],
    shadeObstacles: [],
    companionEdges: [],
    seedPackets: [],
    fieldLogs: [],
    weatherSnapshots: [],
    photoBlobs: [],
  };
}

export function createUuid(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (!globalThis.crypto?.getRandomValues) throw new Error('This browser cannot create secure garden IDs.');
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createGardenProfile(
  name = 'My garden',
  id = createUuid(),
  timestamp = new Date().toISOString(),
): GardenProfile {
  return gardenProfileSchema.parse({
    id,
    name,
    coarseLatitude: null,
    coarseLongitude: null,
    zone: null,
    springFrostMonthDay: null,
    fallFrostMonthDay: null,
    compassNorthDegrees: null,
    displayUnits: 'imperial',
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}
