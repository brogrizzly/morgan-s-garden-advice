import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createBed,
  createPlant,
  exportGardenPlanJson,
  fromCm,
  getBedSummary,
  getPlantWarnings,
  loadGardenPlan,
  parseGardenPlan,
  parseGardenPlanJson,
  saveGardenPlan,
  toCm,
  type GardenPlan,
} from './garden-planner.ts';

function testPlan(): GardenPlan {
  const bed = createBed('Test bed', 'm', 'bed-1');
  bed.widthCm = 200;
  bed.lengthCm = 100;
  return { version: 1, activeBedId: bed.id, beds: [bed] };
}

test('feet and meters convert to the same physical dimensions', () => {
  assert.equal(toCm(1, 'm'), 100);
  assert.equal(toCm(1, 'ft'), 30.48);
  assert.equal(fromCm(100, 'm'), 1);
  assert.ok(Math.abs(fromCm(30.48, 'ft') - 1) < 1e-12);
});

test('placement warnings use center distance, boundaries, and mature spread separately', () => {
  const bed = testPlan().beds[0];
  const first = createPlant(bed, 'calendula', 10, 50, 30, 40, 'plant-1');
  bed.plants = [first];
  const near = createPlant(bed, 'tulip', 35, 50, 20, 20, 'plant-2');
  const nearWarnings = getPlantWarnings(bed, near);
  assert.ok(nearWarnings.some((warning) => warning.includes('center-spacing')));
  assert.ok(nearWarnings.some((warning) => warning.includes('mature spreads overlap')));
  assert.ok(getPlantWarnings(bed, first).some((warning) => warning.includes('bed edge')));

  const outside = createPlant(bed, 'tulip', 201, 50, 20, 20, 'plant-3');
  assert.deepEqual(getPlantWarnings(bed, outside), ['Plant center is outside the bed bounds.']);
});

test('an exact bed-edge center is in bounds but can warn about mature spread', () => {
  const bed = testPlan().beds[0];
  const edgePlant = createPlant(bed, 'sunflower', 0, 50, 60, 60, 'edge');
  assert.ok(!getPlantWarnings(bed, edgePlant).includes('Plant center is outside the bed bounds.'));
  assert.ok(getPlantWarnings(bed, edgePlant).some((warning) => warning.includes('bed edge')));
});

test('spacing warnings use Euclidean distance for diagonal placements', () => {
  const bed = testPlan().beds[0];
  bed.plants = [createPlant(bed, 'calendula', 50, 50, 30, 10, 'plant-1')];
  const diagonal = createPlant(bed, 'tulip', 68, 73, 30, 10, 'plant-2');
  const warnings = getPlantWarnings(bed, diagonal);
  assert.ok(Math.hypot(18, 23) < 30);
  assert.ok(18 + 23 > 30);
  assert.ok(warnings.some((warning) => warning.includes('center-spacing')));
});

test('bed summary counts plants and reports bed area plus summed illustrative spread', () => {
  const bed = testPlan().beds[0];
  bed.plants = [createPlant(bed, 'tulip', 50, 50, 15, 20, 'plant-1')];
  const summary = getBedSummary(bed);
  assert.equal(summary.plantCount, 1);
  assert.equal(summary.areaSquareMeters, 2);
  assert.ok(Math.abs(summary.areaSquareFeet - 21.5278208334) < 1e-8);
  assert.ok(summary.estimatedSpreadSquareMeters > 0);
});

test('planner persistence saves and reloads validated local JSON', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  const plan = testPlan();
  saveGardenPlan(plan, storage);
  assert.deepEqual(loadGardenPlan(storage), plan);
  assert.equal(parseGardenPlanJson(exportGardenPlanJson(plan)).activeBedId, 'bed-1');
});

test('invalid or out-of-bounds imports are rejected by the schema', () => {
  const plan = testPlan();
  assert.throws(() => parseGardenPlan({ ...plan, version: 2 }));
  assert.throws(() => parseGardenPlan({ ...plan, activeBedId: 'missing' }));
  assert.throws(() => parseGardenPlanJson('{not json'));
  const outOfBounds = structuredClone(plan);
  outOfBounds.beds[0].plants = [createPlant(outOfBounds.beds[0], 'tulip', 201, 30, 15, 20, 'outside')];
  assert.throws(() => parseGardenPlan(outOfBounds));
});
