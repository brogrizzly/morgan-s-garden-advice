import type { Bed, BedShape, PlantSpecies, PlantingInstance, PointCm } from './garden-planner-domain.ts';

export const CM_PER_FOOT = 30.48;
export const SQUARE_METERS_PER_SQUARE_FOOT = 0.09290304;
export const HEX_ROW_FACTOR = Math.sqrt(3) / 2;
export const MAX_GEOMETRY_CANDIDATES = 100_000;
const EDGE_EPSILON_CM = 1e-7;

export type BoundsCm = { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
export type PlantingEstimate = {
  count: number | null;
  method: 'square-foot-formula' | 'row-formula' | 'contained-candidate-points' | 'unavailable';
  isEstimate: true;
  truncated: boolean;
  note: string;
};
export type GeometryWarning = {
  code: 'outside-bed' | 'center-spacing' | 'mature-spread-overlap' | 'mature-spread-outside' | 'unsupported-geometry';
  plantingId: string;
  relatedPlantingId?: string;
  message: string;
};

export function displayMeasurementToCm(value: number, units: 'metric' | 'imperial'): number {
  if (!Number.isFinite(value)) throw new RangeError('Enter a finite measurement.');
  return value * (units === 'imperial' ? CM_PER_FOOT : 100);
}

export function cmToDisplayMeasurement(valueCm: number, units: 'metric' | 'imperial'): number {
  if (!Number.isFinite(valueCm)) throw new RangeError('Measurement must be finite.');
  return valueCm / (units === 'imperial' ? CM_PER_FOOT : 100);
}

export function plantsPerSquareFootToDisplay(value: number, units: 'metric' | 'imperial'): number {
  if (!Number.isFinite(value)) throw new RangeError('Plant density must be finite.');
  return units === 'imperial' ? value : value / SQUARE_METERS_PER_SQUARE_FOOT;
}

export function displayDensityToPlantsPerSquareFoot(value: number, units: 'metric' | 'imperial'): number {
  if (!Number.isFinite(value)) throw new RangeError('Plant density must be finite.');
  return units === 'imperial' ? value : value * SQUARE_METERS_PER_SQUARE_FOOT;
}

function bedShapeBounds(bed: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints'>): BoundsCm | null {
  if (bed.shape === 'rect') {
    const width = bed.dimensions.widthCm;
    const height = bed.dimensions.lengthCm;
    if (width === null || height === null) return null;
    return { minX: 0, minY: 0, maxX: width, maxY: height, width, height };
  }
  if (bed.shape === 'circle') {
    const diameter = bed.dimensions.diameterCm;
    if (diameter === null) return null;
    return { minX: 0, minY: 0, maxX: diameter, maxY: diameter, width: diameter, height: diameter };
  }
  if (bed.polygonPoints.length < 3) return null;
  const xs = bed.polygonPoints.map((point) => point.xCm);
  const ys = bed.polygonPoints.map((point) => point.yCm);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function getBedBoundsCm(bed: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints'>): BoundsCm | null {
  return bedShapeBounds(bed);
}

export function localPointToWorld(point: PointCm, bed: Pick<Bed, 'position' | 'rotationDegrees'>): PointCm | null {
  if (!bed.position) return null;
  const radians = bed.rotationDegrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    xCm: bed.position.xCm + point.xCm * cos - point.yCm * sin,
    yCm: bed.position.yCm + point.xCm * sin + point.yCm * cos,
  };
}

export function worldPointToLocal(point: PointCm, bed: Pick<Bed, 'position' | 'rotationDegrees'>): PointCm | null {
  if (!bed.position) return null;
  const dx = point.xCm - bed.position.xCm;
  const dy = point.yCm - bed.position.yCm;
  const radians = -bed.rotationDegrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { xCm: dx * cos - dy * sin, yCm: dx * sin + dy * cos };
}

function pointOnSegment(point: PointCm, start: PointCm, end: PointCm, epsilon = EDGE_EPSILON_CM): boolean {
  const dx = end.xCm - start.xCm;
  const dy = end.yCm - start.yCm;
  const cross = (point.yCm - start.yCm) * dx - (point.xCm - start.xCm) * dy;
  if (Math.abs(cross) > epsilon * Math.max(1, Math.hypot(dx, dy))) return false;
  const dot = (point.xCm - start.xCm) * dx + (point.yCm - start.yCm) * dy;
  if (dot < -epsilon) return false;
  return dot <= dx * dx + dy * dy + epsilon;
}

export function isPointInPolygonCm(point: PointCm, vertices: PointCm[], epsilon = EDGE_EPSILON_CM): boolean {
  if (vertices.length < 3) return false;
  let inside = false;
  for (let current = 0, previous = vertices.length - 1; current < vertices.length; previous = current++) {
    const a = vertices[previous];
    const b = vertices[current];
    if (pointOnSegment(point, a, b, epsilon)) return true;
    const crosses = (a.yCm > point.yCm) !== (b.yCm > point.yCm);
    if (!crosses) continue;
    const intersectX = ((b.xCm - a.xCm) * (point.yCm - a.yCm)) / (b.yCm - a.yCm) + a.xCm;
    if (point.xCm < intersectX) inside = !inside;
  }
  return inside;
}

export function isPointInsideBedLocal(point: PointCm, bed: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints'>): boolean {
  if (bed.shape === 'rect') {
    const bounds = bedShapeBounds(bed);
    return Boolean(bounds &&
      point.xCm >= -EDGE_EPSILON_CM &&
      point.yCm >= -EDGE_EPSILON_CM &&
      point.xCm <= bounds.maxX + EDGE_EPSILON_CM &&
      point.yCm <= bounds.maxY + EDGE_EPSILON_CM);
  }
  if (bed.shape === 'circle') {
    const diameter = bed.dimensions.diameterCm;
    if (diameter === null) return false;
    const radius = diameter / 2;
    return Math.hypot(point.xCm - radius, point.yCm - radius) <= radius + EDGE_EPSILON_CM;
  }
  return isPointInPolygonCm(point, bed.polygonPoints);
}

export function isWorldPointInsideBed(point: PointCm, bed: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints' | 'position' | 'rotationDegrees'>): boolean {
  const localPoint = worldPointToLocal(point, bed);
  return localPoint !== null && isPointInsideBedLocal(localPoint, bed);
}

export function snapMeasurementCm(valueCm: number, incrementCm: 5 | 15.24 | 30.48): number {
  if (!Number.isFinite(valueCm)) throw new RangeError('Measurement must be finite.');
  return Math.round(valueCm / incrementCm) * incrementCm;
}

function generateGridPoints(
  bounds: BoundsCm,
  bed: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints'>,
  xSpacing: number,
  ySpacing: number,
  maxCandidates = MAX_GEOMETRY_CANDIDATES,
  staggerRows = false,
): { points: PointCm[]; truncated: boolean } {
  const safeXSpacing = Math.max(xSpacing, EDGE_EPSILON_CM);
  const safeYSpacing = Math.max(ySpacing, EDGE_EPSILON_CM);
  const estimatedXCount = Math.max(0, Math.ceil(bounds.width / safeXSpacing));
  const estimatedYCount = Math.max(0, Math.ceil(bounds.height / safeYSpacing));
  const candidateLimit = Math.min(maxCandidates, MAX_GEOMETRY_CANDIDATES);
  const estimatedCandidates = estimatedXCount * estimatedYCount;
  const stride = estimatedCandidates > candidateLimit
    ? Math.ceil(Math.sqrt(estimatedCandidates / candidateLimit))
    : 1;
  const points: PointCm[] = [];
  for (let row = 0, y = bounds.minY + safeYSpacing / 2; y <= bounds.maxY + EDGE_EPSILON_CM; row++, y += safeYSpacing * stride) {
    const stagger = staggerRows && row % 2 !== 0 ? safeXSpacing / 2 : 0;
    for (let x = bounds.minX + safeXSpacing / 2 + stagger; x <= bounds.maxX + EDGE_EPSILON_CM; x += safeXSpacing * stride) {
      const point = { xCm: x, yCm: y };
      if (isPointInsideBedLocal(point, bed)) points.push(point);
    }
  }
  return { points, truncated: stride > 1 };
}

export function getContainedCandidatePoints(
  bed: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints'>,
  mode: 'square_foot' | 'intensive_hex' | 'row',
  spacingCm: number,
  plantsPerSquareFoot: number | null = null,
  maxCandidates = MAX_GEOMETRY_CANDIDATES,
): { points: PointCm[]; truncated: boolean } {
  if (!Number.isFinite(spacingCm) || spacingCm <= 0) throw new RangeError('Spacing must be greater than zero.');
  const bounds = bedShapeBounds(bed);
  if (!bounds) return { points: [], truncated: false };
  if (mode === 'square_foot') {
    const density = plantsPerSquareFoot ?? 1;
    if (!Number.isFinite(density) || density <= 0) return { points: [], truncated: false };
    const pitch = CM_PER_FOOT / Math.sqrt(density);
    return generateGridPoints(bounds, bed, pitch, pitch, maxCandidates);
  }
  if (mode === 'intensive_hex') {
    return generateGridPoints(bounds, bed, spacingCm, spacingCm * HEX_ROW_FACTOR, maxCandidates, true);
  }
  return generateGridPoints(bounds, bed, spacingCm, Math.max(spacingCm, 30), maxCandidates);
}

export function estimatePlantCount(
  bed: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints'>,
  mode: 'square_foot' | 'intensive_hex' | 'row',
  species: Pick<PlantSpecies, 'plantsPerSquareFoot' | 'spacingCm'>,
  spacingOverrideCm: number | null = null,
): PlantingEstimate {
  const bounds = bedShapeBounds(bed);
  if (!bounds) {
    return { count: null, method: 'unavailable', isEstimate: true, truncated: false, note: 'Bed dimensions or polygon points are incomplete.' };
  }
  if (mode === 'square_foot' && bed.shape === 'rect' && species.plantsPerSquareFoot !== null) {
    return {
      count: Math.floor((bounds.width / CM_PER_FOOT) * (bounds.height / CM_PER_FOOT) * species.plantsPerSquareFoot),
      method: 'square-foot-formula',
      isEstimate: true,
      truncated: false,
      note: 'Rectangle area multiplied by the sourced plants-per-square-foot estimate.',
    };
  }
  if (mode === 'square_foot' && species.plantsPerSquareFoot === null) {
    return {
      count: null,
      method: 'unavailable',
      isEstimate: true,
      truncated: false,
      note: 'Plants-per-square-foot density is unknown; enter a sourced or user-defined density before estimating.',
    };
  }
  const spacing = spacingOverrideCm ?? species.spacingCm.typical;
  if (spacing === null) {
    return { count: null, method: 'unavailable', isEstimate: true, truncated: false, note: 'Add a sourced or user-entered spacing value to estimate this layout.' };
  }
  if (mode === 'row' && bed.shape === 'rect') {
    return {
      count: Math.floor(bounds.width / spacing) * Math.floor(bounds.height / Math.max(spacing, 30)),
      method: 'row-formula',
      isEstimate: true,
      truncated: false,
      note: 'Rectangular row estimate; actual cultivar, boundary, and site needs may differ.',
    };
  }
  const candidates = getContainedCandidatePoints(bed, mode, spacing, species.plantsPerSquareFoot);
  return {
    count: candidates.points.length,
    method: 'contained-candidate-points',
    isEstimate: true,
    truncated: candidates.truncated,
    note: candidates.truncated
      ? 'The displayed count is a lower-resolution contained-point estimate because the candidate limit was reached.'
      : 'Counted only candidate centers contained by the actual bed boundary.',
  };
}

export function getPlantingGeometryWarnings(
  bed: Bed,
  plantings: PlantingInstance[],
  speciesById: Map<string, PlantSpecies>,
): GeometryWarning[] {
  const warnings: GeometryWarning[] = [];
  const bedPlantings = plantings.filter((planting) => planting.bedId === bed.id);
  for (const planting of bedPlantings) {
    if (!isPointInsideBedLocal(planting.position, bed)) {
      warnings.push({
        code: 'outside-bed',
        plantingId: planting.id,
        message: 'Planting center falls outside the current bed boundary. The record was preserved.',
      });
      continue;
    }
    const species = speciesById.get(planting.speciesId);
    const spread = planting.matureSpreadCm ?? planting.dimensions.widthCm ?? species?.matureSpreadCm ?? null;
    if (spread !== null && !isCircleInsideBedLocal(planting.position, spread / 2, bed)) {
      warnings.push({
        code: 'mature-spread-outside',
        plantingId: planting.id,
        message: 'Estimated mature spread may cross the bed edge.',
      });
    }
    for (const other of bedPlantings) {
      if (other.id === planting.id || other.id < planting.id) continue;
      const distance = Math.hypot(
        planting.position.xCm - other.position.xCm,
        planting.position.yCm - other.position.yCm,
      );
      const currentSpecies = speciesById.get(planting.speciesId);
      const otherSpecies = speciesById.get(other.speciesId);
      const currentSpacing = planting.spacingOverrideCm ?? currentSpecies?.spacingCm.typical ?? null;
      const otherSpacing = other.spacingOverrideCm ?? otherSpecies?.spacingCm.typical ?? null;
      if (!planting.intercroppingOverride && !other.intercroppingOverride && currentSpacing !== null && otherSpacing !== null) {
        const required = Math.max(currentSpacing, otherSpacing);
        if (distance + EDGE_EPSILON_CM < required) {
          warnings.push({
            code: 'center-spacing',
            plantingId: planting.id,
            relatedPlantingId: other.id,
            message: 'Plant centers are closer than the active center-spacing estimate.',
          });
        }
      }
      const currentSpread = planting.matureSpreadCm ?? planting.dimensions.widthCm ?? currentSpecies?.matureSpreadCm ?? null;
      const otherSpread = other.matureSpreadCm ?? other.dimensions.widthCm ?? otherSpecies?.matureSpreadCm ?? null;
      if (currentSpread !== null && otherSpread !== null && distance + EDGE_EPSILON_CM < (currentSpread + otherSpread) / 2) {
        warnings.push({
          code: 'mature-spread-overlap',
          plantingId: planting.id,
          relatedPlantingId: other.id,
          message: 'Estimated mature spreads overlap; review the source or cultivar context.',
        });
      }
    }
  }
  return warnings;
}

export function getResizeWarnings(bed: Bed, nextGeometry: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints'>, plantings: PlantingInstance[]): GeometryWarning[] {
  return plantings
    .filter((planting) => planting.bedId === bed.id && !isPointInsideBedLocal(planting.position, nextGeometry))
    .map((planting) => ({
      code: 'outside-bed' as const,
      plantingId: planting.id,
      message: 'This planting would be outside the resized bed. Keep it and show a warning, or move it manually.',
    }));
}

export function getGeometryAreaSquareMeters(bed: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints'>): number | null {
  const bounds = bedShapeBounds(bed);
  if (!bounds) return null;
  if (bed.shape === 'rect') return bounds.width * bounds.height / 10_000;
  if (bed.shape === 'circle') {
    const radius = (bed.dimensions.diameterCm ?? 0) / 2;
    return Math.PI * radius * radius / 10_000;
  }
  let twiceArea = 0;
  for (let index = 0; index < bed.polygonPoints.length; index++) {
    const current = bed.polygonPoints[index];
    const next = bed.polygonPoints[(index + 1) % bed.polygonPoints.length];
    twiceArea += current.xCm * next.yCm - next.xCm * current.yCm;
  }
  return Math.abs(twiceArea) / 2 / 10_000;
}

export function isSupportedShape(shape: BedShape): boolean {
  return shape === 'rect' || shape === 'circle' || shape === 'polygon';
}

function distanceToSegment(point: PointCm, start: PointCm, end: PointCm): number {
  const dx = end.xCm - start.xCm;
  const dy = end.yCm - start.yCm;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(point.xCm - start.xCm, point.yCm - start.yCm);
  const projection = Math.max(0, Math.min(1, ((point.xCm - start.xCm) * dx + (point.yCm - start.yCm) * dy) / lengthSquared));
  return Math.hypot(point.xCm - (start.xCm + projection * dx), point.yCm - (start.yCm + projection * dy));
}

export function isCircleInsideBedLocal(
  center: PointCm,
  radiusCm: number,
  bed: Pick<Bed, 'shape' | 'dimensions' | 'polygonPoints'>,
): boolean {
  if (!Number.isFinite(radiusCm) || radiusCm < 0 || !isPointInsideBedLocal(center, bed)) return false;
  if (bed.shape === 'rect') {
    const bounds = bedShapeBounds(bed);
    return Boolean(bounds &&
      center.xCm - radiusCm >= bounds.minX - EDGE_EPSILON_CM &&
      center.xCm + radiusCm <= bounds.maxX + EDGE_EPSILON_CM &&
      center.yCm - radiusCm >= bounds.minY - EDGE_EPSILON_CM &&
      center.yCm + radiusCm <= bounds.maxY + EDGE_EPSILON_CM);
  }
  if (bed.shape === 'circle') {
    const diameter = bed.dimensions.diameterCm;
    if (diameter === null) return false;
    const bedCenter = { xCm: diameter / 2, yCm: diameter / 2 };
    return Math.hypot(center.xCm - bedCenter.xCm, center.yCm - bedCenter.yCm) + radiusCm <= diameter / 2 + EDGE_EPSILON_CM;
  }
  if (bed.polygonPoints.length < 3) return false;
  const closestEdge = bed.polygonPoints.reduce((minimum, vertex, index) => {
    const next = bed.polygonPoints[(index + 1) % bed.polygonPoints.length];
    return Math.min(minimum, distanceToSegment(center, vertex, next));
  }, Infinity);
  return closestEdge + EDGE_EPSILON_CM >= radiusCm;
}
