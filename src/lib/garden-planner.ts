import { z } from 'zod';

export type PlannerUnit = 'ft' | 'm';
export type SunExposure = 'full' | 'part' | 'shade' | 'unknown';
export type FlowerKind = 'calendula' | 'california-poppy' | 'sunflower' | 'tulip' | 'custom';

export type FlowerPreset = {
  kind: Exclude<FlowerKind, 'custom'>;
  label: string;
  centerSpacingCm: number;
  matureSpreadCm: number;
};

export type GardenPlant = {
  id: string;
  kind: FlowerKind;
  label: string;
  xCm: number;
  yCm: number;
  centerSpacingCm: number;
  matureSpreadCm: number;
};

export type GardenBed = {
  id: string;
  name: string;
  widthCm: number;
  lengthCm: number;
  unit: PlannerUnit;
  sunExposure: SunExposure;
  notes: string;
  plants: GardenPlant[];
};

export type GardenPlan = {
  version: 1;
  activeBedId: string;
  beds: GardenBed[];
};

export const STORAGE_KEY = 'morgan-garden-planner-v1';
export const MAX_BEDS = 24;
export const MAX_PLANTS_PER_BED = 500;
export const MAX_BED_DIMENSION_CM = 10_000;
export const MIN_BED_DIMENSION_CM = 30;
const CM_PER_FOOT = 30.48;
const CM_PER_METER = 100;
const SQUARE_FEET_PER_SQUARE_METER = 10.7639104167;

// These are editable starting values for layout exploration, not growing advice.
export const flowerPresets: readonly FlowerPreset[] = [
  { kind: 'calendula', label: 'Calendula', centerSpacingCm: 30, matureSpreadCm: 35 },
  { kind: 'california-poppy', label: 'California poppy', centerSpacingCm: 25, matureSpreadCm: 30 },
  { kind: 'sunflower', label: 'Sunflower', centerSpacingCm: 60, matureSpreadCm: 60 },
  { kind: 'tulip', label: 'Tulip', centerSpacingCm: 15, matureSpreadCm: 20 },
];

const plantSchema = z.object({
  id: z.string().trim().min(1).max(64),
  kind: z.enum(['calendula', 'california-poppy', 'sunflower', 'tulip', 'custom']),
  label: z.string().trim().min(1).max(80),
  xCm: z.number().finite().min(0).max(MAX_BED_DIMENSION_CM),
  yCm: z.number().finite().min(0).max(MAX_BED_DIMENSION_CM),
  centerSpacingCm: z.number().finite().min(1).max(MAX_BED_DIMENSION_CM),
  matureSpreadCm: z.number().finite().min(1).max(MAX_BED_DIMENSION_CM),
}).strict();

const bedSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  widthCm: z.number().finite().min(MIN_BED_DIMENSION_CM).max(MAX_BED_DIMENSION_CM),
  lengthCm: z.number().finite().min(MIN_BED_DIMENSION_CM).max(MAX_BED_DIMENSION_CM),
  unit: z.enum(['ft', 'm']),
  sunExposure: z.enum(['full', 'part', 'shade', 'unknown']),
  notes: z.string().max(2000),
  plants: z.array(plantSchema).max(MAX_PLANTS_PER_BED),
}).strict();

const gardenPlanSchema = z.object({
  version: z.literal(1),
  activeBedId: z.string().trim().min(1).max(64),
  beds: z.array(bedSchema).min(1).max(MAX_BEDS),
}).strict().superRefine((plan, context) => {
  const bedIds = new Set<string>();
  for (const [bedIndex, bed] of plan.beds.entries()) {
    if (bedIds.has(bed.id)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['beds', bedIndex, 'id'], message: 'Bed IDs must be unique.' });
    }
    bedIds.add(bed.id);

    const plantIds = new Set<string>();
    for (const [plantIndex, plant] of bed.plants.entries()) {
      if (plantIds.has(plant.id)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['beds', bedIndex, 'plants', plantIndex, 'id'], message: 'Plant IDs must be unique within a bed.' });
      }
      plantIds.add(plant.id);
      if (plant.xCm > bed.widthCm || plant.yCm > bed.lengthCm) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['beds', bedIndex, 'plants', plantIndex],
          message: 'Plant centers must be inside their bed.',
        });
      }
    }
  }

  if (!bedIds.has(plan.activeBedId)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['activeBedId'], message: 'The active bed must exist in the plan.' });
  }
});

export function toCm(value: number, unit: PlannerUnit): number {
  if (!Number.isFinite(value)) throw new RangeError('Enter a finite measurement.');
  return value * (unit === 'ft' ? CM_PER_FOOT : CM_PER_METER);
}

export function fromCm(cm: number, unit: PlannerUnit): number {
  if (!Number.isFinite(cm)) throw new RangeError('Measurement must be finite.');
  return cm / (unit === 'ft' ? CM_PER_FOOT : CM_PER_METER);
}

export function formatUnits(cm: number, unit: PlannerUnit): string {
  const value = fromCm(cm, unit);
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: unit === 'ft' ? 2 : 2,
  }).format(value);
  return `${formatted} ${unit}`;
}

export function createId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('This browser does not support secure local IDs.');
  }
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createBed(name: string, unit: PlannerUnit = 'ft', id = createId()): GardenBed {
  return {
    id,
    name,
    widthCm: toCm(unit === 'ft' ? 8 : 2.4, unit),
    lengthCm: toCm(unit === 'ft' ? 4 : 1.2, unit),
    unit,
    sunExposure: 'unknown',
    notes: '',
    plants: [],
  };
}

export function createInitialPlan(idFactory: () => string = createId): GardenPlan {
  const firstBed = createBed('My garden bed', 'ft', idFactory());
  return { version: 1, activeBedId: firstBed.id, beds: [firstBed] };
}

export function createPlant(
  _bed: GardenBed,
  kind: FlowerKind,
  xCm: number,
  yCm: number,
  centerSpacingCm?: number,
  matureSpreadCm?: number,
  id = createId(),
): GardenPlant {
  void _bed; // Retain the legacy API signature for callers.
  const preset = flowerPresets.find((flower) => flower.kind === kind);
  return {
    id,
    kind,
    label: preset?.label ?? 'My flower',
    xCm,
    yCm,
    centerSpacingCm: centerSpacingCm ?? preset?.centerSpacingCm ?? 30,
    matureSpreadCm: matureSpreadCm ?? preset?.matureSpreadCm ?? 30,
  };
}

export function getPlantWarnings(bed: GardenBed, plant: GardenPlant): string[] {
  const warnings: string[] = [];
  if (plant.xCm < 0 || plant.yCm < 0 || plant.xCm > bed.widthCm || plant.yCm > bed.lengthCm) {
    warnings.push('Plant center is outside the bed bounds.');
    return warnings;
  }

  const radius = Math.max(0, plant.matureSpreadCm) / 2;
  if (
    plant.xCm - radius < 0 ||
    plant.yCm - radius < 0 ||
    plant.xCm + radius > bed.widthCm ||
    plant.yCm + radius > bed.lengthCm
  ) {
    warnings.push('Estimated mature spread may extend beyond the bed edge.');
  }

  for (const other of bed.plants) {
    if (other.id === plant.id) continue;
    const centerDistance = Math.hypot(plant.xCm - other.xCm, plant.yCm - other.yCm);
    const requiredCenterSpacing = Math.max(plant.centerSpacingCm, other.centerSpacingCm);
    if (centerDistance < requiredCenterSpacing) {
      warnings.push(`Plant centers are closer than the adjustable ${formatUnits(requiredCenterSpacing, bed.unit)} center-spacing setting.`);
    }
    const spreadDistance = (plant.matureSpreadCm + other.matureSpreadCm) / 2;
    if (centerDistance < spreadDistance) {
      warnings.push('Estimated mature spreads overlap; mature spread is separate from center spacing.');
    }
  }
  return [...new Set(warnings)];
}

export function getBedSummary(bed: GardenBed): {
  plantCount: number;
  areaSquareFeet: number;
  areaSquareMeters: number;
  estimatedSpreadSquareFeet: number;
  estimatedSpreadSquareMeters: number;
} {
  const areaSquareMeters = (bed.widthCm / CM_PER_METER) * (bed.lengthCm / CM_PER_METER);
  const areaSquareFeet = areaSquareMeters * SQUARE_FEET_PER_SQUARE_METER;
  const estimatedSpreadSquareMeters = bed.plants.reduce(
    (sum, plant) => sum + Math.PI * ((plant.matureSpreadCm / 2) / CM_PER_METER) ** 2,
    0,
  );
  return {
    plantCount: bed.plants.length,
    areaSquareFeet,
    areaSquareMeters,
    estimatedSpreadSquareFeet: estimatedSpreadSquareMeters * SQUARE_FEET_PER_SQUARE_METER,
    estimatedSpreadSquareMeters,
  };
}

export function parseGardenPlan(input: unknown): GardenPlan {
  return gardenPlanSchema.parse(input);
}

export function parseGardenPlanJson(json: string): GardenPlan {
  return parseGardenPlan(JSON.parse(json) as unknown);
}

export function exportGardenPlanJson(plan: GardenPlan): string {
  return JSON.stringify(parseGardenPlan(plan), null, 2);
}

type PlannerStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function loadGardenPlan(storage: PlannerStorage): GardenPlan | null {
  const stored = storage.getItem(STORAGE_KEY);
  return stored === null ? null : parseGardenPlanJson(stored);
}

export function saveGardenPlan(plan: GardenPlan, storage: PlannerStorage): void {
  storage.setItem(STORAGE_KEY, exportGardenPlanJson(plan));
}
