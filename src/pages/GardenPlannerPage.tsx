/* eslint-disable react-hooks/set-state-in-effect -- Existing Phase 1 editor synchronizes draft inputs to the selected persisted record. */
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Check, ChevronDown, CircleHelp, Flower2, Printer, RotateCcw, Sun, Moon, Trash2, Undo2, X } from 'lucide-react';
import { useGardenPlanner } from '@/hooks/useGardenPlanner';
import { createGardenProfile, createUuid, gardenProfileSchema, type Bed, type GardenDomain, type GardenProfile, type PlantSpecies, type PlantingInstance } from '@/lib/garden-planner-domain';
import { speciesSourceCatalog } from '@/lib/garden-planner-catalog';
import { cmToDisplayMeasurement, displayDensityToPlantsPerSquareFoot, displayMeasurementToCm, estimatePlantCount, getBedBoundsCm, getGeometryAreaSquareMeters, getPlantingGeometryWarnings, getResizeWarnings, isPointInsideBedLocal, plantsPerSquareFootToDisplay, snapMeasurementCm, type GeometryWarning } from '@/lib/garden-planner-geometry';
import { useGardenPlannerPwa } from '@/hooks/useGardenPlannerPwa';
import '../garden-planner.css';

type Units = 'imperial' | 'metric';
const now = () => new Date().toISOString();
const colors = ['#FA8072', '#4ECDC4', '#e9ba62', '#c9a8ee', '#9fd17a', '#f28cb4'];
const sourceById = new Map<string, (typeof speciesSourceCatalog)[number]>(speciesSourceCatalog.map((source) => [source.id, source]));
const fmt = (cm: number | null | undefined, units: Units) => cm == null ? 'Unknown' : `${Number(cmToDisplayMeasurement(cm, units).toFixed(units === 'imperial' ? 2 : 2))} ${units === 'imperial' ? 'ft' : 'm'}`;
const valueForInput = (cm: number | null | undefined, units: Units) => cm == null ? '' : String(Number(cmToDisplayMeasurement(cm, units).toFixed(2)));
const densityForInput = (density: number | null | undefined, units: Units) => density == null ? '' : String(Number(plantsPerSquareFootToDisplay(density, units).toFixed(2)));
const labelUnits = (units: Units) => units === 'imperial' ? 'ft' : 'm';
const boundsOf = (bed: Bed) => getBedBoundsCm(bed);
const SUNLIGHT_PREFERENCE_KEY = 'morgan-garden-planner-sunlight-v1';
const ACTIVE_GARDEN_PREFERENCE_KEY = 'morgan-garden-planner-active-garden-v1';
const MAX_BEDS = 24;
const MAX_PLANTINGS_PER_BED = 500;

function shapePath(bed: Bed, bounds: NonNullable<ReturnType<typeof boundsOf>>, x: number, y: number, width: number, height: number) {
  if (bed.shape === 'circle') return { type: 'circle' as const, cx: x + width / 2, cy: y + height / 2, r: Math.min(width, height) / 2 };
  if (bed.shape === 'polygon') {
    const points = bed.polygonPoints.map((p) => `${x + (p.xCm - bounds.minX) / bounds.width * width},${y + (p.yCm - bounds.minY) / bounds.height * height}`).join(' ');
    return { type: 'polygon' as const, points };
  }
  return { type: 'rect' as const, x, y, width, height };
}

function GardenPlannerPage() {
  const planner = useGardenPlanner();
  const [activeGardenId, setActiveGardenIdState] = useState(() => {
    try { return window.localStorage.getItem(ACTIVE_GARDEN_PREFERENCE_KEY); } catch { return null; }
  });
  const [selectedPlantId, setSelectedPlantId] = useState<string | null>(null);
  const [selectedSpeciesId, setSelectedSpeciesId] = useState('');
  const [coords, setCoords] = useState({ x: '', y: '' });
  const [spacingInput, setSpacingInput] = useState('');
  const [spreadInput, setSpreadInput] = useState('');
  const [densityInput, setDensityInput] = useState('');
  const [bedDraft, setBedDraft] = useState({ width: '', length: '', diameter: '', polygon: '' });
  const [bedNameDraft, setBedNameDraft] = useState('');
  const [bedNotesDraft, setBedNotesDraft] = useState('');
  const [profileDraft, setProfileDraft] = useState({ name: '', zone: '', latitude: '', longitude: '', springFrost: '', fallFrost: '', north: '' });
  const [plotDraft, setPlotDraft] = useState({ x: '', y: '', rotation: '' });
  const [soilDraft, setSoilDraft] = useState({ depth: '', ph: '', irrigation: '' });
  const [customSpeciesName, setCustomSpeciesName] = useState('');
  const [snapCm, setSnapCm] = useState<0 | 5 | 15.24 | 30.48>(5);
  const [message, setMessage] = useState('');
  const [importError, setImportError] = useState('');
  const [sunlight, setSunlight] = useState(() => {
    try { return window.localStorage.getItem(SUNLIGHT_PREFERENCE_KEY) === 'true'; } catch { return false; }
  });
  const fileInput = useRef<HTMLInputElement>(null);
  const gridRef = useRef<SVGSVGElement>(null);
  const [markerHitRadius, setMarkerHitRadius] = useState(48);
  const pwa = useGardenPlannerPwa(sunlight);
  const data = planner.data;
  const garden = data?.gardens.find((item) => item.id === activeGardenId) ?? data?.gardens[0];
  const bed = data?.beds.find((item) => item.id === planner.activeBedId && item.gardenId === garden?.id) ?? data?.beds.find((item) => item.gardenId === garden?.id) ?? null;
  const units: Units = bed?.displayUnitsOverride ?? garden?.displayUnits ?? 'imperial';
  const species = useMemo(() => data?.species ?? [], [data?.species]);
  const selectedSpecies = species.find((item) => item.id === selectedSpeciesId) ?? null;
  const selectedPlant = data?.plantings.find((item) => item.id === selectedPlantId) ?? null;
  const bedsInGarden = useMemo(() => data && garden ? data.beds.filter((item) => item.gardenId === garden.id) : [], [data, garden]);
  const activeBedPlantings = useMemo(() => data && bed ? data.plantings.filter((plant) => plant.bedId === bed.id) : [], [data, bed]);
  const speciesMap = useMemo(() => new Map(species.map((item) => [item.id, item])), [species]);
  const warnings = useMemo(() => bed ? getPlantingGeometryWarnings(bed, activeBedPlantings, speciesMap) : [], [bed, activeBedPlantings, speciesMap]);
  const allWarnings = warnings;
  const bedBounds = bed ? boundsOf(bed) : null;
  const bedRect = useMemo(() => {
    if (!bedBounds) return null;
    const maxW = 860; const maxH = 490;
    const scale = Math.min(maxW / Math.max(bedBounds.width, 1), maxH / Math.max(bedBounds.height, 1));
    const w = bedBounds.width * scale; const h = bedBounds.height * scale;
    return { x: (1000 - w) / 2, y: (620 - h) / 2, w, h };
  }, [bedBounds]);

  useEffect(() => {
    try { window.localStorage.setItem(SUNLIGHT_PREFERENCE_KEY, String(sunlight)); } catch { /* UI preference only. */ }
  }, [sunlight]);

  useEffect(() => {
    if (!data || !garden) return;
    setActiveGardenIdState(garden.id);
    try { window.localStorage.setItem(ACTIVE_GARDEN_PREFERENCE_KEY, garden.id); } catch { /* UI preference only. */ }
    if (!bedsInGarden.some((item) => item.id === planner.activeBedId) && bedsInGarden[0]) planner.setActiveBedId(bedsInGarden[0].id);
  }, [data, garden?.id, bedsInGarden, planner.activeBedId, planner.setActiveBedId]);

  useEffect(() => {
    if (!bed) return;
    setBedNameDraft(bed.name);
    setBedNotesDraft(bed.notes);
    setBedDraft({
      width: valueForInput(bed.dimensions.widthCm, units),
      length: valueForInput(bed.dimensions.lengthCm, units),
      diameter: valueForInput(bed.dimensions.diameterCm, units),
      polygon: bed.polygonPoints.map((point) => `${valueForInput(point.xCm, units)}, ${valueForInput(point.yCm, units)}`).join('\n'),
    });
    setPlotDraft({
      x: bed.position ? valueForInput(bed.position.xCm, units) : '',
      y: bed.position ? valueForInput(bed.position.yCm, units) : '',
      rotation: String(bed.rotationDegrees),
    });
    setSoilDraft({
      depth: valueForInput(bed.soilDepthCm, units),
      ph: bed.soilPH === null ? '' : String(bed.soilPH),
      irrigation: bed.irrigation ?? '',
    });
  }, [bed?.id, bed?.name, bed?.notes, bed?.shape, bed?.dimensions.widthCm, bed?.dimensions.lengthCm, bed?.dimensions.diameterCm, bed?.polygonPoints, bed?.position?.xCm, bed?.position?.yCm, bed?.rotationDegrees, bed?.soilDepthCm, bed?.soilPH, bed?.irrigation, units]);

  useEffect(() => {
    if (!garden) return;
    setProfileDraft({
      name: garden.name,
      zone: garden.zone ?? '',
      latitude: garden.coarseLatitude === null ? '' : String(garden.coarseLatitude),
      longitude: garden.coarseLongitude === null ? '' : String(garden.coarseLongitude),
      springFrost: garden.springFrostMonthDay ?? '',
      fallFrost: garden.fallFrostMonthDay ?? '',
      north: garden.compassNorthDegrees === null ? '' : String(garden.compassNorthDegrees),
    });
  }, [garden?.id, garden?.name, garden?.zone, garden?.coarseLatitude, garden?.coarseLongitude, garden?.springFrostMonthDay, garden?.fallFrostMonthDay, garden?.compassNorthDegrees]);

  useEffect(() => {
    setDensityInput(densityForInput(selectedSpecies?.plantsPerSquareFoot, units));
  }, [selectedSpecies?.id, selectedSpecies?.plantsPerSquareFoot, units]);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const updateHitRadius = () => {
      const width = grid.getBoundingClientRect().width;
      if (width > 0) setMarkerHitRadius(24 * 1000 / width);
    };
    updateHitRadius();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateHitRadius);
      return () => window.removeEventListener('resize', updateHitRadius);
    }
    const observer = new ResizeObserver(updateHitRadius);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [bed?.id, bed?.shape, bedBounds?.width, bedBounds?.height]);

  const announce = (text: string) => setMessage(text);
  const commit = async (next: GardenDomain, undoable = true, success = 'Saved on this device.') => {
    const saved = await planner.commit(next, undoable);
    announce(saved ? success : 'This change could not be saved. Review the error and try again.');
    return saved;
  };
  const updateBed = (changes: Partial<Bed>) => {
    if (!data || !bed) return;
    const nextBed = { ...bed, ...changes, updatedAt: now() };
    const resizeWarnings = getResizeWarnings(bed, nextBed, activeBedPlantings);
    if (resizeWarnings.length) announce(`${resizeWarnings.length} planting${resizeWarnings.length === 1 ? '' : 's'} will remain in the record outside the resized bed. Review the boundary warnings.`);
    void commit({ ...data, beds: data.beds.map((item) => item.id === bed.id ? nextBed : item) });
  };
  const changeGardenUnits = (nextUnits: Units) => {
    if (!data || !garden) return;
    const hasOverrides = bedsInGarden.some((item) => item.displayUnitsOverride !== null);
    if (garden.displayUnits === nextUnits && !hasOverrides) return;
    const timestamp = now();
    void commit({
      ...data,
      gardens: data.gardens.map((item) => item.id === garden.id ? { ...item, displayUnits: nextUnits, updatedAt: timestamp } : item),
      beds: data.beds.map((item) => item.gardenId === garden.id ? { ...item, displayUnitsOverride: null, updatedAt: timestamp } : item),
    }, true, `Garden display units changed to ${nextUnits === 'imperial' ? 'feet' : 'meters'}.`);
  };
  const changeGarden = (id: string) => {
    const nextGarden = data?.gardens.find((item) => item.id === id);
    if (!nextGarden) return;
    setActiveGardenIdState(id);
    try { window.localStorage.setItem(ACTIVE_GARDEN_PREFERENCE_KEY, id); } catch { /* UI preference only. */ }
    const firstBed = data?.beds.find((item) => item.gardenId === id);
    if (firstBed) planner.setActiveBedId(firstBed.id);
    setSelectedPlantId(null);
  };
  const addGarden = async () => {
    if (!data) return;
    let gardenSuffix = data.gardens.length + 1;
    while (data.gardens.some((item) => item.name === `Garden ${gardenSuffix}`)) gardenSuffix += 1;
    const gardenName = `Garden ${gardenSuffix}`;
    const createdGarden = createGardenProfile(gardenName);
    const timestamp = now();
    const createdBed: Bed = {
      id: createUuid(), gardenId: createdGarden.id, legacyId: null, name: 'Bed 1',
      type: null, shape: 'rect', position: null, dimensions: { widthCm: 243.84, lengthCm: 121.92, diameterCm: null },
      polygonPoints: [], rotationDegrees: 0, spacingMode: 'row', sunExposure: null, notes: '', displayUnitsOverride: null,
      soilDepthCm: null, soilPH: null, irrigation: null, createdAt: timestamp, updatedAt: timestamp,
    };
    const saved = await commit({ ...data, gardens: [...data.gardens, createdGarden], beds: [...data.beds, createdBed] }, true, 'A new garden is ready.');
    if (!saved) return;
    setActiveGardenIdState(createdGarden.id);
    try { window.localStorage.setItem(ACTIVE_GARDEN_PREFERENCE_KEY, createdGarden.id); } catch { /* UI preference only. */ }
    planner.setActiveBedId(createdBed.id);
  };
  const saveGardenProfile = () => {
    if (!data || !garden) return;
    const parseOptionalNumber = (text: string) => text.trim() === '' ? null : Number(text);
    const profile = {
      ...garden,
      name: profileDraft.name.trim(),
      zone: profileDraft.zone.trim() || null,
      coarseLatitude: parseOptionalNumber(profileDraft.latitude),
      coarseLongitude: parseOptionalNumber(profileDraft.longitude),
      springFrostMonthDay: profileDraft.springFrost.trim() || null,
      fallFrostMonthDay: profileDraft.fallFrost.trim() || null,
      compassNorthDegrees: parseOptionalNumber(profileDraft.north),
      updatedAt: now(),
    } satisfies GardenProfile;
    const validation = gardenProfileSchema.safeParse(profile);
    if (!validation.success) {
      announce(validation.error.issues[0]?.message ?? 'Review the garden profile values.');
      return;
    }
    if (
      profile.name === garden.name && profile.zone === garden.zone &&
      profile.coarseLatitude === garden.coarseLatitude && profile.coarseLongitude === garden.coarseLongitude &&
      profile.springFrostMonthDay === garden.springFrostMonthDay && profile.fallFrostMonthDay === garden.fallFrostMonthDay &&
      profile.compassNorthDegrees === garden.compassNorthDegrees
    ) return;
    void commit({ ...data, gardens: data.gardens.map((item) => item.id === garden.id ? validation.data : item) }, true, 'Garden profile saved on this device.');
  };
  const saveBedPlot = () => {
    if (!bed) return;
    if (!plotDraft.rotation.trim()) { announce('Enter a rotation between 0 and less than 360 degrees.'); return; }
    const rotationDegrees = Number(plotDraft.rotation);
    if (!Number.isFinite(rotationDegrees) || rotationDegrees < 0 || rotationDegrees >= 360) {
      announce('Rotation must be between 0 and less than 360 degrees.');
      return;
    }
    if (bed.position && (!plotDraft.x.trim() || !plotDraft.y.trim())) { announce('Enter both garden-plot coordinates.'); return; }
    const position = bed.position
      ? { xCm: displayMeasurementToCm(Number(plotDraft.x), units), yCm: displayMeasurementToCm(Number(plotDraft.y), units) }
      : null;
    if (bed.position && (!Number.isFinite(position?.xCm) || !Number.isFinite(position?.yCm))) {
      announce('Enter valid garden-plot coordinates.');
      return;
    }
    if (rotationDegrees !== bed.rotationDegrees || (position && (position.xCm !== bed.position?.xCm || position.yCm !== bed.position?.yCm))) {
      updateBed({ position, rotationDegrees });
    }
  };
  const saveSoil = () => {
    if (!bed) return;
    const depthValue = soilDraft.depth.trim() === '' ? null : Number(soilDraft.depth);
    const phValue = soilDraft.ph.trim() === '' ? null : Number(soilDraft.ph);
    if (depthValue !== null && (!Number.isFinite(depthValue) || depthValue <= 0)) { announce('Soil depth must be a positive measurement or left blank.'); return; }
    if (phValue !== null && (!Number.isFinite(phValue) || phValue < 0 || phValue > 14)) { announce('Soil pH must be between 0 and 14 or left blank.'); return; }
    const soilDepthCm = depthValue === null ? null : displayMeasurementToCm(depthValue, units);
    const irrigation = soilDraft.irrigation.trim() || null;
    if (soilDepthCm !== bed.soilDepthCm || phValue !== bed.soilPH || irrigation !== bed.irrigation) updateBed({ soilDepthCm, soilPH: phValue, irrigation });
  };
  const setBedPosition = () => {
    updateBed({ position: { xCm: 0, yCm: 0 } });
    setPlotDraft((current) => ({ ...current, x: '0', y: '0' }));
  };
  const clearBedPosition = () => {
    updateBed({ position: null });
    setPlotDraft((current) => ({ ...current, x: '', y: '' }));
  };
  const saveBedName = () => {
    const name = bedNameDraft.trim();
    if (!bed || !name || name === bed.name) {
      if (bed) setBedNameDraft(bed.name);
      return;
    }
    updateBed({ name });
  };
  const saveBedNotes = () => {
    if (!bed || bedNotesDraft === bed.notes) return;
    updateBed({ notes: bedNotesDraft });
  };
  const updatedPlant = (plantId: string, changes: Partial<PlantingInstance>) => {
    if (!data) return;
    void commit({ ...data, plantings: data.plantings.map((item) => item.id === plantId ? { ...item, ...changes, updatedAt: now() } : item) });
  };
  const selectPlant = (plant: PlantingInstance) => {
    setSelectedPlantId(plant.id);
    setSelectedSpeciesId(plant.speciesId);
    setCoords({ x: valueForInput(plant.position.xCm, units), y: valueForInput(plant.position.yCm, units) });
    setSpacingInput(valueForInput(plant.spacingOverrideCm, units));
    setSpreadInput(valueForInput(plant.matureSpreadCm ?? plant.dimensions.widthCm, units));
    setDensityInput(densityForInput(speciesMap.get(plant.speciesId)?.plantsPerSquareFoot, units));
  };
  const saveSpeciesDensity = () => {
    if (!data || !selectedSpecies) return;
    const enteredDensity = densityInput.trim() === '' ? null : Number(densityInput);
    if (enteredDensity !== null && (!Number.isFinite(enteredDensity) || enteredDensity <= 0)) { announce('Enter a positive plant density or leave it blank when unknown.'); return; }
    const density = enteredDensity === null ? null : displayDensityToPlantsPerSquareFoot(enteredDensity, units);
    if (density === selectedSpecies.plantsPerSquareFoot) return;
    void commit({
      ...data,
      species: data.species.map((item) => item.id === selectedSpecies.id ? { ...item, plantsPerSquareFoot: density, updatedAt: now() } : item),
    }, true, 'Plant density saved as your estimate.');
  };
  const startNew = () => {
    setSelectedPlantId(null);
    setCoords({ x: '', y: '' });
    setSpacingInput(valueForInput(selectedSpecies?.spacingCm.typical, units));
    setSpreadInput(valueForInput(selectedSpecies?.matureSpreadCm, units));
    announce('New placement selected. Use the coordinate fields or click the bed drawing.');
  };
  const addUserDefinedSpecies = () => {
    if (!data) return;
    const commonName = customSpeciesName.trim();
    if (!commonName) { announce('Enter a common name for your user-defined species.'); return; }
    const baseSlug = `user-${commonName.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'plant'}`;
    let slug = baseSlug;
    let suffix = 2;
    while (data.species.some((item) => item.slug === slug)) slug = `${baseSlug}-${suffix++}`;
    const timestamp = now();
    const customSpecies: PlantSpecies = {
      id: createUuid(), slug, commonName, botanicalName: null, family: null, lifecycle: null,
      cultivarContext: 'Entered by the gardener. Botanical identity and growing requirements are not verified.',
      maturityDaysFromSeed: null, maturityDaysFromTransplant: null, indoorStartFrostOffsetDays: null,
      directSowFrostOffsetDays: null, transplantFrostOffsetDays: null,
      spacingCm: { min: null, typical: null, max: null }, plantsPerSquareFoot: null,
      matureHeightCm: null, matureSpreadCm: null, rootDepthCm: null,
      sunHoursPerDay: { min: null, max: null }, germinationTemperatureC: { min: null, max: null },
      frostToleranceC: null, waterNeed: null, nitrogenRole: null, seedViabilityYears: null,
      rotationCooldownYears: null, regionPlantingWindows: [], sources: [],
      dataQuality: 'user_defined', isUserDefined: true, createdAt: timestamp, updatedAt: timestamp,
    };
    void commit({ ...data, species: [...data.species, customSpecies] }, true, 'User-defined species saved on this device.').then((saved) => {
      if (!saved) return;
      setSelectedSpeciesId(customSpecies.id);
      setSelectedPlantId(null);
      setSpacingInput('');
      setSpreadInput('');
      setDensityInput('');
      setCustomSpeciesName('');
    });
  };
  const snapPoint = (point: { xCm: number; yCm: number }) => snapCm === 0 ? point : {
    xCm: snapMeasurementCm(point.xCm, snapCm),
    yCm: snapMeasurementCm(point.yCm, snapCm),
  };
  const createPlanting = (xCm: number, yCm: number) => {
    if (!data || !bed || !selectedSpecies) { announce('Choose a species before placing it.'); return; }
    if (activeBedPlantings.length >= MAX_PLANTINGS_PER_BED) { announce(`This bed already has the ${MAX_PLANTINGS_PER_BED}-planting limit.`); return; }
    const point = snapPoint({ xCm, yCm });
    if (!isPointInsideBedLocal(point, bed)) { announce('That center is outside the bed boundary. Choose a point inside the drawn shape.'); return; }
    const spacingNumber = spacingInput.trim() ? Number(spacingInput) : null;
    const spreadNumber = spreadInput.trim() ? Number(spreadInput) : null;
    if ((spacingNumber !== null && !Number.isFinite(spacingNumber)) || (spreadNumber !== null && !Number.isFinite(spreadNumber))) { announce('Enter a valid spacing and spread measurement, or leave either blank when unknown.'); return; }
    const spacing = spacingNumber === null ? null : displayMeasurementToCm(spacingNumber, units);
    const spread = spreadNumber === null ? null : displayMeasurementToCm(spreadNumber, units);
    if ((spacing !== null && (!Number.isFinite(spacing) || spacing <= 0)) || (spread !== null && (!Number.isFinite(spread) || spread <= 0))) { announce('Spacing and spread must be positive measurements, or left blank when unknown.'); return; }
    const timestamp = now();
    const plant: PlantingInstance = {
      id: createUuid(), bedId: bed.id, speciesId: selectedSpecies.id, cultivar: null, labelOverride: null,
      seedPacketId: null, predecessorInstanceId: null, seasonYear: null, position: point,
      dimensions: { widthCm: spread, heightCm: null, depthCm: null }, matureSpreadCm: spread,
      quantity: 1, status: 'planned', schedule: { pinned: false, plannedSowDate: null, plannedTransplantDate: null },
      actualDates: { sowedAt: null, transplantedAt: null, harvestedAt: null }, spacingOverrideCm: spacing,
      intercroppingOverride: false, legacyId: null, createdAt: timestamp, updatedAt: timestamp,
    };
    void commit({ ...data, plantings: [...data.plantings, plant] }, true, `${selectedSpecies.commonName} placed.`);
    setSelectedPlantId(plant.id);
    setCoords({ x: valueForInput(point.xCm, units), y: valueForInput(point.yCm, units) });
  };
  const applyCoords = () => {
    if (!bed || !selectedSpecies) { announce('Choose a species first.'); return; }
    if (!coords.x.trim() || !coords.y.trim() || !Number.isFinite(Number(coords.x)) || !Number.isFinite(Number(coords.y))) { announce('Enter valid across and along measurements.'); return; }
    const rawX = displayMeasurementToCm(Number(coords.x), units);
    const rawY = displayMeasurementToCm(Number(coords.y), units);
    const { xCm, yCm } = snapPoint({ xCm: rawX, yCm: rawY });
    if (selectedPlant) {
      if (!isPointInsideBedLocal({ xCm, yCm }, bed)) { announce('The center is outside the bed boundary. Move it inside to update this planting.'); return; }
      const spacingNumber = spacingInput.trim() ? Number(spacingInput) : null;
      const spreadNumber = spreadInput.trim() ? Number(spreadInput) : null;
      if ((spacingNumber !== null && !Number.isFinite(spacingNumber)) || (spreadNumber !== null && !Number.isFinite(spreadNumber))) { announce('Enter a valid spacing and spread measurement, or leave either blank when unknown.'); return; }
      const spacing = spacingNumber === null ? null : displayMeasurementToCm(spacingNumber, units);
      const spread = spreadNumber === null ? null : displayMeasurementToCm(spreadNumber, units);
      if ((spacing !== null && spacing <= 0) || (spread !== null && spread <= 0)) { announce('Spacing and spread must be positive, or left blank when unknown.'); return; }
      updatedPlant(selectedPlant.id, { position: { xCm, yCm }, spacingOverrideCm: spacing, dimensions: { ...selectedPlant.dimensions, widthCm: spread }, matureSpreadCm: spread });
      announce(`${selectedSpecies.commonName} updated.`);
    } else createPlanting(xCm, yCm);
  };
  const handleGridClick = (event: MouseEvent<SVGSVGElement>) => {
    if (!bed || !bedBounds || !bedRect) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const sx = ((event.clientX - bounds.left) / bounds.width) * 1000;
    const sy = ((event.clientY - bounds.top) / bounds.height) * 620;
    const point = snapPoint({ xCm: bedBounds.minX + ((sx - bedRect.x) / bedRect.w) * bedBounds.width, yCm: bedBounds.minY + ((sy - bedRect.y) / bedRect.h) * bedBounds.height });
    if (isPointInsideBedLocal(point, bed)) {
      setCoords({ x: valueForInput(point.xCm, units), y: valueForInput(point.yCm, units) });
      createPlanting(point.xCm, point.yCm);
    }
  };
  const onGridKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if ((event.key === 'Enter' || event.key === ' ') && bedBounds) {
      event.preventDefault();
      const point = { xCm: bedBounds.minX + bedBounds.width / 2, yCm: bedBounds.minY + bedBounds.height / 2 };
      setCoords({ x: valueForInput(point.xCm, units), y: valueForInput(point.yCm, units) });
      createPlanting(point.xCm, point.yCm);
    }
  };
  const addBed = () => {
    if (!data || !garden) return;
    const existingGardenBeds = data.beds.filter((item) => item.gardenId === garden.id);
    if (existingGardenBeds.length >= MAX_BEDS) { announce(`This garden already has the ${MAX_BEDS}-bed limit.`); return; }
    let bedSuffix = existingGardenBeds.length + 1;
    while (existingGardenBeds.some((item) => item.name === `Bed ${bedSuffix}`)) bedSuffix += 1;
    const timestamp = now();
    const next: Bed = {
      id: createUuid(), gardenId: garden.id, legacyId: null, name: `Bed ${bedSuffix}`,
      type: null, shape: 'rect', position: null, dimensions: { widthCm: 243.84, lengthCm: 121.92, diameterCm: null },
      polygonPoints: [], rotationDegrees: 0, spacingMode: 'row', sunExposure: null, notes: '', displayUnitsOverride: null,
      soilDepthCm: null, soilPH: null, irrigation: null, createdAt: timestamp, updatedAt: timestamp,
    };
    void commit({ ...data, beds: [...data.beds, next] }, true, 'A new bed is ready.').then((saved) => {
      if (saved) planner.setActiveBedId(next.id);
    });
    setSelectedPlantId(null);
  };
  const removeSelected = () => {
    if (!data || !selectedPlant) return;
    if (data.fieldLogs.some((log) => log.targetType === 'planting' && log.targetId === selectedPlant.id)) {
      announce('This planting has linked field notes. Keep it so those records remain connected.');
      return;
    }
    if (!window.confirm(`Remove ${speciesMap.get(selectedPlant.speciesId)?.commonName ?? 'this planting'} from the bed?`)) return;
    void commit({ ...data, plantings: data.plantings.filter((item) => item.id !== selectedPlant.id) }, true, 'Planting removed.');
    setSelectedPlantId(null);
  };
  const removeBed = () => {
    if (!data || !bed) return;
    const beds = data.beds.filter((item) => item.id !== bed.id);
    const remainingBedsInGarden = beds.filter((item) => item.gardenId === bed.gardenId);
    if (remainingBedsInGarden.length === 0) { announce('Keep at least one bed in the garden.'); return; }
    const plantingIds = new Set(activeBedPlantings.map((planting) => planting.id));
    if (data.fieldLogs.some((log) => (log.targetType === 'bed' && log.targetId === bed.id) || (log.targetType === 'planting' && plantingIds.has(log.targetId)))) {
      announce('This bed has linked field notes. Keep it so those records remain connected.');
      return;
    }
    if (!window.confirm(`Remove “${bed.name}” and its ${activeBedPlantings.length} planting records?`)) return;
    void commit({ ...data, beds, plantings: data.plantings.filter((item) => item.bedId !== bed.id) }, true, 'Bed removed. Undo can restore it.').then((saved) => {
      if (saved) planner.setActiveBedId(remainingBedsInGarden[0].id);
    });
    setSelectedPlantId(null);
  };
  const reset = async () => {
    if (!data || !bed) return;
    const plantingIds = new Set(activeBedPlantings.map((planting) => planting.id));
    if (data.fieldLogs.some((log) => log.targetType === 'planting' && plantingIds.has(log.targetId))) {
      announce('This bed has planting-linked field notes. The reset is blocked to preserve their records.');
      return;
    }
    if (!window.confirm(`Reset the plantings in “${bed.name}”? Bed dimensions, notes, other beds, and archived records stay. Undo can restore the plantings.`)) return;
    const next = { ...data, plantings: data.plantings.filter((item) => item.bedId !== bed.id) };
    await commit(next, true, 'Plantings cleared from this bed. Undo can restore them.');
    setSelectedPlantId(null);
    setSelectedSpeciesId('');
    setCoords({ x: '', y: '' });
  };
  const exportPlan = async () => {
    if (!data) return;
    try {
      const json = await planner.exportArchive();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = 'morgan-garden-planner.json'; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      announce('Validated garden archive downloaded to this device.');
    } catch (error) { announce(error instanceof Error ? error.message : 'The garden data could not be exported.'); }
  };
  const importPlan = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error('The selected archive exceeds the 100 MB limit.');
      const json = await file.text();
      if (!window.confirm('Import validated garden records from this archive? Existing records remain; matching records are not duplicated.')) return;
      const result = await planner.importArchive(json);
      setImportError('');
      announce(`Import complete. ${result.totalAdded} records added; ${result.totalSkipped} identical records skipped.`);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'This file could not be validated as a Morgan Garden Planner archive.');
    } finally { event.target.value = ''; }
  };
  const updateDimensions = () => {
    if (!bed) return;
    try {
      if (bed.shape === 'rect') {
        const widthCm = displayMeasurementToCm(Number(bedDraft.width), units);
        const lengthCm = displayMeasurementToCm(Number(bedDraft.length), units);
        if (!(widthCm > 0 && lengthCm > 0)) throw new Error();
        updateBed({ dimensions: { ...bed.dimensions, widthCm, lengthCm } });
      } else if (bed.shape === 'circle') {
        const diameterCm = displayMeasurementToCm(Number(bedDraft.diameter), units);
        if (!(diameterCm > 0)) throw new Error();
        updateBed({ dimensions: { widthCm: diameterCm, lengthCm: diameterCm, diameterCm } });
      } else {
        const pairs = bedDraft.polygon.split(/\n|;/).map((pair) => pair.trim()).filter(Boolean).map((pair) => pair.split(',').map(Number));
        if (pairs.length < 3 || pairs.length > 500 || pairs.some((pair) => pair.length !== 2 || !pair.every(Number.isFinite))) throw new Error();
        const polygonPoints = pairs.map(([x, y]) => ({ xCm: displayMeasurementToCm(x, units), yCm: displayMeasurementToCm(y, units) }));
        updateBed({ polygonPoints });
      }
      announce('Bed geometry updated. Any planting now beyond the boundary remains saved with a warning.');
    } catch { announce('Enter valid positive dimensions; polygon points need at least three “across, along” pairs.'); }
  };
  const updateShape = (shape: Bed['shape']) => {
    if (!bed) return;
    if (shape === 'rect') updateBed({ shape, polygonPoints: [], dimensions: { ...bed.dimensions, widthCm: bed.dimensions.widthCm ?? 182.88, lengthCm: bed.dimensions.lengthCm ?? 243.84, diameterCm: null } });
    if (shape === 'circle') {
      const diameter = bed.dimensions.diameterCm ?? bed.dimensions.widthCm ?? 182.88;
      updateBed({ shape, polygonPoints: [], dimensions: { widthCm: diameter, lengthCm: diameter, diameterCm: diameter } });
    }
    if (shape === 'polygon') {
      const width = bed.dimensions.widthCm ?? 182.88; const length = bed.dimensions.lengthCm ?? 243.84;
      updateBed({ shape, dimensions: { widthCm: null, lengthCm: null, diameterCm: null }, polygonPoints: [{ xCm: 0, yCm: 0 }, { xCm: width, yCm: 0 }, { xCm: width * .78, yCm: length }, { xCm: width * .18, yCm: length }] });
    }
  };
  const area = bed ? getGeometryAreaSquareMeters(bed) : null;
  const areaValue = area == null ? 'Unknown' : units === 'imperial' ? `${(area / .09290304).toFixed(2)} sq ft` : `${area.toFixed(2)} m²`;
  const spacingInputInvalid = Boolean(bed?.spacingMode !== 'square_foot' && spacingInput.trim() && (!Number.isFinite(Number(spacingInput)) || Number(spacingInput) <= 0));
  const estimateSpacing = spacingInput.trim() && Number.isFinite(Number(spacingInput)) && Number(spacingInput) > 0
    ? displayMeasurementToCm(Number(spacingInput), units)
    : null;
  const countEstimate = bed && bed.spacingMode && selectedSpecies && !spacingInputInvalid
    ? estimatePlantCount(bed, bed.spacingMode, selectedSpecies, estimateSpacing)
    : null;
  const countEstimateLabel = spacingInputInvalid
    ? 'Enter a positive spacing to update this estimate.'
    : countEstimate?.count === null || countEstimate === null
    ? countEstimate?.note ?? 'Choose a spacing mode and species to estimate count.'
    : `About ${countEstimate.count} plants · ${countEstimate.note}`;
  const relevantSources = selectedSpecies?.sources ?? [];
  const selectedWarnings = selectedPlant ? allWarnings.filter((warning) => warning.plantingId === selectedPlant.id || warning.relatedPlantingId === selectedPlant.id) : [];
  const spacingPlaceholder = valueForInput(selectedPlant?.spacingOverrideCm ?? selectedSpecies?.spacingCm.typical, units) || 'Unknown';
  const spreadPlaceholder = valueForInput(selectedPlant?.matureSpreadCm ?? selectedPlant?.dimensions.widthCm ?? selectedSpecies?.matureSpreadCm, units) || 'Unknown';
  const clipShape = bed && bedBounds && bedRect ? shapePath(bed, bedBounds, bedRect.x, bedRect.y, bedRect.w, bedRect.h) : null;
  const gridCell = bedBounds && bedRect ? 30.48 * bedRect.w / bedBounds.width : 35;

  if (planner.isLoading) return <div className="page garden-planner-page"><div className="gp-skeleton" aria-label="Loading garden notebook"><i/><i/><i/><i/></div></div>;
  if (planner.error && !data) return <div className="page garden-planner-page"><section className="gp-error"><AlertTriangle/><h1>Notebook unavailable</h1><p>{planner.error}</p><button className="gp-button" onClick={() => void planner.reload()}>Retry loading</button></section></div>;
  if (!data || !garden) return <div className="page garden-planner-page"><section className="gp-error"><h1>No garden notebook found</h1><p>Local planner data is not available yet. Reload to check this device again.</p><button className="gp-button" onClick={() => void planner.reload()}>Reload notebook</button></section></div>;
  if (!bed) return <div className="page garden-planner-page"><section className="gp-error"><h1>This garden has no beds yet</h1><p>Create a bed to start placing plants. Existing garden records stay saved.</p><button className="gp-button" onClick={addBed}>Add a bed</button></section></div>;

  return <div className={`page garden-planner-page ${sunlight ? 'gp-sunlight' : ''}`}>
    <header className="gp-masthead">
      <div className="gp-kicker"><span className="gp-mark">FIELD / 01</span><span>MORGAN GARDEN PLANNER</span><span>SOFTWARE · SEEDS · SYSTEMS</span></div>
      <div className="gp-title-row"><div><h1>Make room<br/><em>for growing.</em></h1><p>A private field notebook for bed dimensions, spacing, and the plants you choose to place.</p></div>
        <aside className="gp-intro-note"><span>FREE / LOCAL / PRIVATE</span><p>Your garden stays on this device. No account, server, ads, telemetry, or AI. Export a JSON backup regularly; plans do not sync between devices or browsers.</p></aside></div>
    </header>
    <section className="gp-toolbar" aria-label="Notebook actions">
       <div className="gp-save-state" role="status"><span className={planner.error ? 'gp-led error' : 'gp-led'}></span>{planner.isSaving ? 'Saving locally…' : planner.error ? 'Save needs attention' : 'Saved on this device'}{planner.migrationStatus === 'migrated-legacy' && <small>Earlier plan carried forward</small>}<small className={pwa.isOnline ? '' : 'gp-offline'}>{pwa.isOnline ? 'ONLINE' : 'OFFLINE'}</small></div>
      <div className="gp-actions">
        <button className="gp-button gp-quiet" type="button" onClick={() => void planner.undo().then((ok) => announce(ok ? 'Last saved change undone.' : 'There is no saved change to undo.'))} disabled={!planner.undoAvailable || planner.isSaving} aria-label="Undo last saved change"><Undo2 size={17}/> Undo</button>
        <button className="gp-button gp-quiet" type="button" onClick={() => setSunlight((value) => !value)} aria-pressed={sunlight} aria-label={sunlight ? 'Turn outdoor sunlight view off' : 'Turn outdoor sunlight view on'}>{sunlight ? <Moon size={17}/> : <Sun size={17}/>} {sunlight ? 'Screen view' : 'Sunlight view'}</button>
         <button className="gp-button gp-quiet gp-install" type="button" onClick={() => void pwa.install()} disabled={!pwa.isSupported} aria-label="Install Garden Planner on this device">Install</button>
        <button className="gp-button gp-quiet gp-export" type="button" onClick={exportPlan}><ArrowDownToLine size={17}/> Export</button>
        <button className="gp-button gp-quiet gp-export" type="button" onClick={() => fileInput.current?.click()}><ArrowUpFromLine size={17}/> Import</button>
        <input ref={fileInput} className="gp-hidden" type="file" accept="application/json,.json" onChange={importPlan} aria-label="Choose garden planner archive JSON file"/>
        <button className="gp-button gp-icon" type="button" onClick={() => window.print()} aria-label="Print garden notebook"><Printer size={18}/></button>
         <button className="gp-button gp-icon gp-danger" type="button" onClick={reset} aria-label="Reset plantings in this bed"><RotateCcw size={18}/></button>
      </div>
    </section>
    <div className="gp-pwa-note" role="status"><span>{pwa.isReady ? 'OFFLINE SHELL READY' : pwa.isSupported ? 'OFFLINE SETUP' : 'OFFLINE UNAVAILABLE'}</span><p>{pwa.message}</p></div>
    <details className="gp-details gp-install-guide">
      <summary>Install Garden Planner on iPhone, Android, or desktop</summary>
      <div className="gp-install-grid">
        <section aria-labelledby="install-ios-title"><h2 id="install-ios-title">iPhone and iPad</h2><ol><li>Open this page in Safari while online.</li><li>Tap Share, then Add to Home Screen.</li><li>Tap Add. Open the planner once online and wait for the offline shell notice.</li></ol></section>
        <section aria-labelledby="install-android-title"><h2 id="install-android-title">Android</h2><ol><li>Open this page in Chrome while online.</li><li>Tap the menu (⋮), then Install app or Add to Home screen.</li><li>Confirm, then wait for the offline shell notice before leaving.</li></ol></section>
        <section aria-labelledby="install-desktop-title"><h2 id="install-desktop-title">Desktop</h2><ol><li>In Chrome or Edge, use the install icon in the address bar or choose Install from the browser menu.</li><li>On supported macOS Safari versions, choose File, then Add to Dock.</li><li>Open the planner online once so its app shell can be cached.</li></ol></section>
      </div>
      <p className="gp-install-backup">Planner records stay in this browser on this device. They do not sync. Export a JSON archive regularly and keep a copy somewhere you control, especially before clearing browser data or changing devices.</p>
    </details>
    {(message || planner.migrationNotice || planner.error || importError) && <div className={`gp-notice ${planner.error || importError ? 'is-error' : ''}`} role={planner.error || importError ? 'alert' : 'status'}>{planner.error || importError || planner.migrationNotice || message}<button type="button" onClick={() => { setMessage(''); setImportError(''); }} aria-label="Dismiss notice"><X size={16}/></button></div>}
    <div className="gp-workspace">
      <aside className="gp-sidebar">
        <div className="gp-section-title"><span>01</span><div><small>YOUR PLACE</small><h2>Bed details</h2></div></div>
         {data.gardens.length > 1 && <label className="gp-field"><span>Working garden</span><span className="gp-select-wrap"><select value={garden.id} onChange={(event) => changeGarden(event.target.value)} aria-label="Working garden">
           {data.gardens.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
         </select><ChevronDown size={15}/></span></label>}
         <div className="gp-profile-actions">
           {data.gardens.length > 1 && <label className="gp-field"><span>Working bed</span><span className="gp-select-wrap"><select value={bed.id} onChange={(event) => { planner.setActiveBedId(event.target.value); setSelectedPlantId(null); }} aria-label="Working bed">{bedsInGarden.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={15}/></span></label>}
           <button className="gp-button gp-add-bed" type="button" onClick={addBed}>＋ <span>Add a bed</span></button>
           <button className="gp-button gp-quiet gp-new-garden" type="button" onClick={() => void addGarden()}>Add garden</button>
         </div>
         {data.gardens.length === 1 && <label className="gp-field"><span>Working bed</span><span className="gp-select-wrap"><select value={bed.id} onChange={(event) => { planner.setActiveBedId(event.target.value); setSelectedPlantId(null); }} aria-label="Working bed">{bedsInGarden.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={15}/></span></label>}
        <details className="gp-details gp-profile-settings"><summary>Garden profile &amp; optional location</summary><p>Manual entries only. Nothing uses browser geolocation; this profile stays on this device.</p>
          <div className="gp-detail-grid">
            <label className="gp-field"><span>Garden name</span><input value={profileDraft.name} maxLength={100} onChange={(event) => setProfileDraft((value) => ({ ...value, name: event.target.value }))} onBlur={saveGardenProfile} aria-label="Garden name"/></label>
            <label className="gp-field"><span>Growing zone <small>optional</small></span><input value={profileDraft.zone} maxLength={40} onChange={(event) => setProfileDraft((value) => ({ ...value, zone: event.target.value }))} onBlur={saveGardenProfile} aria-label="Growing zone"/></label>
            <label className="gp-field"><span>Coarse latitude <small>optional</small></span><input type="number" min="-90" max="90" step="0.01" value={profileDraft.latitude} onChange={(event) => setProfileDraft((value) => ({ ...value, latitude: event.target.value }))} onBlur={saveGardenProfile} aria-label="Optional coarse latitude"/></label>
            <label className="gp-field"><span>Coarse longitude <small>optional</small></span><input type="number" min="-180" max="180" step="0.01" value={profileDraft.longitude} onChange={(event) => setProfileDraft((value) => ({ ...value, longitude: event.target.value }))} onBlur={saveGardenProfile} aria-label="Optional coarse longitude"/></label>
            <label className="gp-field"><span>Spring frost date <small>MM-DD</small></span><input value={profileDraft.springFrost} maxLength={5} placeholder="MM-DD" onChange={(event) => setProfileDraft((value) => ({ ...value, springFrost: event.target.value }))} onBlur={saveGardenProfile} aria-label="Spring frost date in month and day"/></label>
            <label className="gp-field"><span>Fall frost date <small>MM-DD</small></span><input value={profileDraft.fallFrost} maxLength={5} placeholder="MM-DD" onChange={(event) => setProfileDraft((value) => ({ ...value, fallFrost: event.target.value }))} onBlur={saveGardenProfile} aria-label="Fall frost date in month and day"/></label>
            <label className="gp-field"><span>Compass north <small>degrees</small></span><input type="number" min="0" max="359.99" step="0.1" value={profileDraft.north} onChange={(event) => setProfileDraft((value) => ({ ...value, north: event.target.value }))} onBlur={saveGardenProfile} aria-label="Compass north in degrees"/></label>
          </div>
        </details>
       <label className="gp-field"><span>Bed name</span><input value={bedNameDraft} maxLength={100} onChange={(event) => setBedNameDraft(event.target.value)} onBlur={saveBedName} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} aria-label="Bed name"/></label>
       <label className="gp-field"><span>Bed type</span><span className="gp-select-wrap"><select value={bed.type ?? ''} onChange={(event) => updateBed({ type: (event.target.value || null) as Bed['type'] })} aria-label="Bed type"><option value="">Unknown</option><option value="raised">Raised</option><option value="in-ground">In-ground</option><option value="container">Container</option><option value="trellis">Trellis</option></select><ChevronDown size={15}/></span></label>
        <label className="gp-field"><span>Bed shape</span><span className="gp-select-wrap"><select value={bed.shape} onChange={(event) => updateShape(event.target.value as Bed['shape'])} aria-label="Bed shape"><option value="rect">Rectangle</option><option value="circle">Circle</option><option value="polygon">Polygon</option></select><ChevronDown size={15}/></span></label>
       <fieldset className="gp-units"><legend>Garden display units</legend><label><input type="radio" name="gp-units" checked={units === 'imperial'} onChange={() => changeGardenUnits('imperial')}/> Feet</label><label><input type="radio" name="gp-units" checked={units === 'metric'} onChange={() => changeGardenUnits('metric')}/> Meters</label></fieldset>
        {bed.shape === 'rect' && <div className="gp-dimensions">
           <label className="gp-field"><span>Width <small>{labelUnits(units)}</small></span><input type="number" min="0.1" step="0.1" value={bedDraft.width} onChange={(e) => setBedDraft((v) => ({ ...v, width: e.target.value }))} onBlur={updateDimensions} aria-label={`Bed width in ${labelUnits(units)}`}/></label>
           <label className="gp-field"><span>Length <small>{labelUnits(units)}</small></span><input type="number" min="0.1" step="0.1" value={bedDraft.length} onChange={(e) => setBedDraft((v) => ({ ...v, length: e.target.value }))} onBlur={updateDimensions} aria-label={`Bed length in ${labelUnits(units)}`}/></label>
        </div>}
         {bed.shape === 'circle' && <label className="gp-field"><span>Diameter <small>{labelUnits(units)}</small></span><input type="number" min="0.1" step="0.1" value={bedDraft.diameter} onChange={(e) => setBedDraft((v) => ({ ...v, diameter: e.target.value }))} onBlur={updateDimensions} aria-label={`Bed diameter in ${labelUnits(units)}`}/></label>}
         {bed.shape === 'polygon' && <label className="gp-field"><span>Boundary points <small>across, along · {labelUnits(units)}</small></span><textarea className="gp-polygon-input" value={bedDraft.polygon} onChange={(e) => setBedDraft((v) => ({ ...v, polygon: e.target.value }))} onBlur={updateDimensions} aria-label={`Polygon boundary coordinates in ${labelUnits(units)}`}/></label>}
        <label className="gp-field"><span>Sun exposure</span><span className="gp-select-wrap"><select value={bed.sunExposure ?? 'unknown'} onChange={(event) => updateBed({ sunExposure: event.target.value as Bed['sunExposure'] })} aria-label="Bed sun exposure"><option value="unknown">Unknown</option><option value="full">Full sun</option><option value="part">Part sun</option><option value="shade">Shade</option></select><ChevronDown size={15}/></span></label>
       <label className="gp-field"><span>Spacing mode</span><span className="gp-select-wrap"><select value={bed.spacingMode ?? ''} onChange={(event) => updateBed({ spacingMode: (event.target.value || null) as Bed['spacingMode'] })} aria-label="Plant spacing mode"><option value="">Not selected</option><option value="row">Rows</option><option value="intensive_hex">Intensive hex</option><option value="square_foot">Square foot</option></select><ChevronDown size={15}/></span></label>
       <label className="gp-field"><span>Field notes <small>optional</small></span><textarea value={bedNotesDraft} maxLength={2000} placeholder="What do you notice about this spot?" onChange={(event) => setBedNotesDraft(event.target.value)} onBlur={saveBedNotes} aria-label="Bed field notes"/></label>
        <details className="gp-details"><summary>Garden-plot position &amp; orientation</summary><p>Optional coordinates use the garden plot, not the bed drawing below. The drawing stays in bed-local coordinates.</p>
          {bed.position ? <div className="gp-detail-grid">
            <label className="gp-field"><span>Plot across <small>{labelUnits(units)}</small></span><input type="number" step="0.1" value={plotDraft.x} onChange={(event) => setPlotDraft((value) => ({ ...value, x: event.target.value }))} onBlur={saveBedPlot} aria-label={`Bed plot position across in ${labelUnits(units)}`}/></label>
            <label className="gp-field"><span>Plot along <small>{labelUnits(units)}</small></span><input type="number" step="0.1" value={plotDraft.y} onChange={(event) => setPlotDraft((value) => ({ ...value, y: event.target.value }))} onBlur={saveBedPlot} aria-label={`Bed plot position along in ${labelUnits(units)}`}/></label>
            <label className="gp-field"><span>Rotation <small>degrees clockwise</small></span><input type="number" min="0" max="359.99" step="0.1" value={plotDraft.rotation} onChange={(event) => setPlotDraft((value) => ({ ...value, rotation: event.target.value }))} onBlur={saveBedPlot} aria-label="Bed rotation clockwise in degrees"/></label>
            <button className="gp-button gp-quiet" type="button" onClick={clearBedPosition}>Clear position</button>
          </div> : <button className="gp-button gp-quiet" type="button" onClick={setBedPosition}>Set garden-plot position</button>}
        </details>
        <details className="gp-details"><summary>Soil &amp; irrigation notes</summary><div className="gp-detail-grid">
          <label className="gp-field"><span>Soil depth <small>{labelUnits(units)} · optional</small></span><input type="number" min="0.1" step="0.1" value={soilDraft.depth} onChange={(event) => setSoilDraft((value) => ({ ...value, depth: event.target.value }))} onBlur={saveSoil} aria-label={`Soil depth in ${labelUnits(units)}`}/></label>
          <label className="gp-field"><span>Soil pH <small>optional</small></span><input type="number" min="0" max="14" step="0.1" value={soilDraft.ph} onChange={(event) => setSoilDraft((value) => ({ ...value, ph: event.target.value }))} onBlur={saveSoil} aria-label="Soil pH"/></label>
          <label className="gp-field gp-detail-wide"><span>Irrigation notes <small>optional</small></span><input value={soilDraft.irrigation} maxLength={200} onChange={(event) => setSoilDraft((value) => ({ ...value, irrigation: event.target.value }))} onBlur={saveSoil} aria-label="Irrigation notes"/></label>
        </div></details>
        <div className="gp-area"><small>BED AREA · GEOMETRY ESTIMATE</small><strong>{areaValue}</strong><p>Calculated from the actual {bed.shape === 'rect' ? 'rectangle' : bed.shape === 'circle' ? 'circle' : 'polygon'} boundary.</p></div>
        {data.beds.filter((item) => item.gardenId === garden.id).length > 1 && <button className="gp-button gp-remove-bed" type="button" onClick={removeBed}><Trash2 size={16}/> Remove this bed</button>}
      </aside>
      <section className="gp-board-panel" aria-label="Planting drawing and list">
         <div className="gp-board-head"><div><small>02 / MAP THE BED</small><h2>{bed.name}</h2></div><div className="gp-count"><strong>{activeBedPlantings.length.toString().padStart(2, '0')}</strong><span>placed</span><small>{countEstimate?.count == null ? 'estimate unavailable' : `~${countEstimate.count} estimate`}</small></div></div>
         <p className="gp-count-note">{countEstimateLabel}</p>
        <div className="gp-board">
          <div className="gp-axis gp-axis-x"><span>{fmt(bedBounds?.minX, units)}</span><span>{fmt(bedBounds?.maxX, units)}</span></div>
           {bedBounds && bedRect && clipShape && <svg ref={gridRef} className="gp-svg" viewBox="0 0 1000 620" role="group" tabIndex={0} aria-label={`Bed drawing, ${bed.shape}. A text alternative is available through the coordinates and plant list. Press Enter to place a selected species at the center.`} onClick={handleGridClick} onKeyDown={onGridKeyDown}>
             <defs><pattern id="gp-grid" width={gridCell} height={gridCell} patternUnits="userSpaceOnUse"><path d={`M${gridCell} 0H0V${gridCell}`} fill="none" stroke="#38454b" strokeWidth="1"/></pattern><clipPath id="gp-bed-clip">{clipShape.type === 'rect' ? <rect {...clipShape}/> : clipShape.type === 'circle' ? <circle {...clipShape}/> : <polygon points={clipShape.points}/>}</clipPath></defs>
            <rect x="0" y="0" width="1000" height="620" fill="url(#gp-grid)" clipPath="url(#gp-bed-clip)"/>
            {clipShape.type === 'rect' ? <rect {...clipShape} className="gp-bed-shape"/> : clipShape.type === 'circle' ? <circle {...clipShape} className="gp-bed-shape"/> : <polygon points={clipShape.points} className="gp-bed-shape"/>}
            {activeBedPlantings.map((plant, index) => {
              const x = bedRect.x + (plant.position.xCm - bedBounds.minX) / bedBounds.width * bedRect.w;
              const y = bedRect.y + (plant.position.yCm - bedBounds.minY) / bedBounds.height * bedRect.h;
               const spread = plant.matureSpreadCm ?? plant.dimensions.widthCm ?? speciesMap.get(plant.speciesId)?.matureSpreadCm;
              const r = spread ? Math.max(6, spread / 2 / bedBounds.width * bedRect.w) : 0;
              const isOut = !isPointInsideBedLocal(plant.position, bed);
              const color = colors[index % colors.length];
              return <g key={plant.id} className="gp-marker" transform={`translate(${x} ${y})`} onClick={(event) => { event.stopPropagation(); selectPlant(plant); }} role="button" tabIndex={0} aria-label={`Select ${speciesMap.get(plant.speciesId)?.commonName ?? 'Unknown species'}, center ${fmt(plant.position.xCm, units)} across and ${fmt(plant.position.yCm, units)} along`} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); selectPlant(plant); } }}>
                {r > 0 && <circle r={r} className={`gp-spread ${isOut ? 'outside' : ''}`} stroke={color}/>}
                 <circle r={markerHitRadius} fill="transparent" pointerEvents="all"/>
                <circle r="11" fill={color} stroke="#0b0d0e" strokeWidth="3"/>
                <circle r="3" fill="#15191c"/>
                {isOut && <path d="M-6-6L6 6M6-6L-6 6" stroke="#FF5A5F" strokeWidth="3"/>}
                {selectedPlantId === plant.id && <circle r="17" className="gp-selected-ring"/>}
              </g>;
            })}
            {activeBedPlantings.length === 0 && <text x="500" y="315" textAnchor="middle" className="gp-empty-map">SELECT A SPECIES · PLACE BY CLICK OR COORDINATE</text>}
          </svg>}
          <div className="gp-axis gp-axis-y"><span>{fmt(bedBounds?.minY, units)}</span><span>{fmt(bedBounds?.maxY, units)}</span></div>
        </div>
         <div className="gp-legend"><span><i className="gp-center-dot"/> Center</span><span><i className="gp-spread-dot"/> Estimated mature spread</span><span>Each grid square is 30.48 cm (1 ft).</span><span>Boundary is drawn to actual bed shape.</span></div>
        <div className="gp-placement">
          <div className="gp-section-title"><span>03</span><div><small>PLACE OR EDIT</small><h2>{selectedPlant ? 'Plant position' : 'Coordinates'}</h2></div></div>
          <p className="gp-help">Drawing actions also have this coordinate-based text alternative. Measurements begin at the shape’s local origin.</p>
          <div className="gp-coordinate-grid">
            <label className="gp-field"><span>Across · {labelUnits(units)}</span><input type="number" step="0.1" value={coords.x} onChange={(e) => setCoords((v) => ({ ...v, x: e.target.value }))} aria-label={`Plant center across in ${labelUnits(units)}`}/></label>
            <label className="gp-field"><span>Along · {labelUnits(units)}</span><input type="number" step="0.1" value={coords.y} onChange={(e) => setCoords((v) => ({ ...v, y: e.target.value }))} aria-label={`Plant center along in ${labelUnits(units)}`}/></label>
          </div>
          <label className="gp-field gp-snap-field"><span>Snap increment <small>canonical cm</small></span><span className="gp-select-wrap"><select value={snapCm} onChange={(event) => setSnapCm(Number(event.target.value) as typeof snapCm)} aria-label="Placement snap increment"><option value={0}>Off</option><option value={5}>5 cm</option><option value={15.24}>15.24 cm</option><option value={30.48}>30.48 cm</option></select><ChevronDown size={15}/></span></label>
          <div className="gp-species-controls">
            <label className="gp-field"><span>Offline species library <small>{species.length} records · source-tagged where known</small></span><span className="gp-select-wrap"><select value={selectedSpeciesId} onChange={(event) => { setSelectedSpeciesId(event.target.value); setSelectedPlantId(null); const next = species.find((item) => item.id === event.target.value); setSpacingInput(valueForInput(next?.spacingCm.typical, units)); setSpreadInput(valueForInput(next?.matureSpreadCm, units)); setDensityInput(densityForInput(next?.plantsPerSquareFoot, units)); }} aria-label="Choose species">
              <option value="">Choose a species…</option>{species.map((item) => <option value={item.id} key={item.id}>{item.commonName}{item.dataQuality === 'illustrative' ? ' · illustrative' : item.isUserDefined ? ' · user-defined' : ''}</option>)}
            </select><ChevronDown size={15}/></span></label>
            <div className="gp-user-species"><label className="gp-field"><span>Add a user-defined species</span><input value={customSpeciesName} maxLength={100} onChange={(event) => setCustomSpeciesName(event.target.value)} placeholder="Common name" aria-label="User-defined species common name"/></label><button className="gp-button gp-quiet" type="button" onClick={addUserDefinedSpecies}>Save to library</button></div>
            <div className="gp-edit-measures">
              <label className="gp-field"><span>Center spacing <small>{labelUnits(units)}</small></span><input type="number" min="0" step="0.1" value={spacingInput} placeholder={spacingPlaceholder} onChange={(e) => setSpacingInput(e.target.value)} aria-label={`Editable center spacing in ${labelUnits(units)}`}/></label>
              <label className="gp-field"><span>Mature spread <small>{labelUnits(units)}</small></span><input type="number" min="0" step="0.1" value={spreadInput} placeholder={spreadPlaceholder} onChange={(e) => setSpreadInput(e.target.value)} aria-label={`Editable mature spread in ${labelUnits(units)}`}/></label>
              {bed.spacingMode === 'square_foot' && selectedSpecies && <label className="gp-field"><span>Density estimate <small>{units === 'imperial' ? 'plants / sq ft' : 'plants / m²'} · your input</small></span><input type="number" min="0.01" step="0.1" value={densityInput} placeholder="Unknown" onChange={(event) => setDensityInput(event.target.value)} onBlur={saveSpeciesDensity} aria-label={units === 'imperial' ? 'User-entered plants per square foot' : 'User-entered plants per square meter'}/></label>}
            </div>
          </div>
          {selectedSpecies && <div className="gp-species-context">
            <div><strong>{selectedSpecies.botanicalName ?? 'Botanical name unknown'}</strong><span>{selectedSpecies.family ?? 'Family unknown'} · {selectedSpecies.lifecycle?.replaceAll('_', ' ') ?? 'Lifecycle unknown'}</span></div>
            <p>{selectedSpecies.dataQuality === 'illustrative' ? 'Illustrative spacing values; adjust to your variety and conditions. Not a growing guarantee.' : selectedSpecies.spacingCm.typical === null ? 'Center spacing is unknown in this library. Enter an editable value if you have one; it will not be inferred.' : 'Spacing is a source-backed starting reference, not a site-specific guarantee. Adjust as needed.'}</p>
            {selectedSpecies.cultivarContext && <p>{selectedSpecies.cultivarContext}</p>}
            {selectedSpecies.regionPlantingWindows.map((window) => <p key={`${window.region}${window.sourceId}`}><b>{window.region}</b> · months {window.months.join(', ')} · regional context only</p>)}
            {relevantSources.length > 0 && <details><summary>Sources and verified fields</summary>{relevantSources.map((entry, index) => { const source = sourceById.get(entry.sourceId); return <p key={`${entry.sourceId}-${index}`}><b>{source?.publisher ?? entry.sourceId}</b>{source ? <> — <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></> : null}<br/><small>Fields: {entry.verifiedFields.join(', ')}{entry.cultivarOrRegionContext ? ` · ${entry.cultivarOrRegionContext}` : ''}</small></p>; })}</details>}
          </div>}
          <div className="gp-placement-actions"><button className="gp-button gp-primary" type="button" onClick={applyCoords}><Check size={17}/>{selectedPlant ? 'Update planting' : 'Place at coordinates'}</button>{selectedPlant && <button className="gp-button gp-quiet" type="button" onClick={startNew}>New placement</button>}</div>
        </div>
      </section>
    </div>
    <section className="gp-list-section">
      <div className="gp-list-head"><div className="gp-section-title"><span>04</span><div><small>IN THIS BED</small><h2>Plant list <span>{activeBedPlantings.length}</span></h2></div></div><p>Select any row to edit it. Warnings are review prompts, not growing advice.</p></div>
      {activeBedPlantings.length ? <div className="gp-plant-list">{activeBedPlantings.map((plant, index) => {
        const item = speciesMap.get(plant.speciesId);
        const plantWarnings: GeometryWarning[] = allWarnings.filter((warning) => warning.plantingId === plant.id || warning.relatedPlantingId === plant.id);
        return <article className={`gp-plant-row ${selectedPlantId === plant.id ? 'is-selected' : ''}`} key={plant.id}>
          <button type="button" onClick={() => selectPlant(plant)} aria-pressed={selectedPlantId === plant.id} aria-label={`Edit ${item?.commonName ?? 'unknown species'}, planting ${index + 1}`}><span className="gp-plant-index">{String(index + 1).padStart(2, '0')}</span><i style={{ backgroundColor: colors[index % colors.length] }}/><span className="gp-plant-name">{item?.commonName ?? 'Unknown species'}</span><span className="gp-plant-position">{fmt(plant.position.xCm, units)} × {fmt(plant.position.yCm, units)}</span></button>
           <span className="gp-spacing-summary">Center spacing {fmt(plant.spacingOverrideCm ?? item?.spacingCm.typical, units)} <span>·</span> Mature spread {fmt(plant.matureSpreadCm ?? plant.dimensions.widthCm ?? item?.matureSpreadCm, units)}</span>
          {plantWarnings.length > 0 && <div className="gp-warning"><AlertTriangle size={16}/><span>{plantWarnings.map((warning) => warning.message).join(' ')}</span></div>}
        </article>;
      })}</div> : <div className="gp-empty"><Flower2 size={25}/><div><strong>No plantings in this bed.</strong><p>Choose a species from the offline library, then click inside the shape or enter coordinates.</p></div></div>}
      {selectedPlant && <div className="gp-selected-summary"><div><small>SELECTED / {selectedSpecies?.commonName ?? 'UNKNOWN SPECIES'}</small><strong>{selectedWarnings.length ? `${selectedWarnings.length} boundary or spacing review ${selectedWarnings.length === 1 ? 'note' : 'notes'}` : 'No current geometry warnings'}</strong><label className="gp-intercrop"><input type="checkbox" checked={selectedPlant.intercroppingOverride} onChange={(event) => { updatedPlant(selectedPlant.id, { intercroppingOverride: event.target.checked }); announce(event.target.checked ? 'Center-spacing warning suppressed for this intentional intercropping placement. Spread and boundary warnings remain.' : 'Center-spacing checks restored for this planting.'); }}/> Allow intentional intercropping</label><small className="gp-override-note">Only suppresses center-spacing warnings; estimated spread and bed-boundary warnings remain.</small></div><button className="gp-button gp-remove-plant" type="button" onClick={removeSelected}><Trash2 size={16}/> Remove planting</button></div>}
      {warnings.length > 0 && <p className="gp-warning-foot"><AlertTriangle size={16}/> {warnings.length} geometry warning{warnings.length === 1 ? '' : 's'} shown. Resizing never moves or deletes a planting automatically.</p>}
    </section>
     <footer className="gp-footer-note"><CircleHelp size={21}/><div><small>ABOUT THESE NUMBERS</small><h2>Helpful estimates, honestly labelled.</h2><p>Bed area uses rectangular, circular, or polygon geometry. Spacing and mature spread are separate and adjustable; actual needs depend on variety and local conditions. Flower defaults for calendula, California poppy, sunflower, and tulip are illustrative only. Unknown library values stay unknown. Warnings are prompts to review, not growing guarantees.</p></div><div className="gp-local-stamp"><span>LOCAL NOTEBOOK</span><p>IndexedDB on this device. No account or server storage. Export an archive to keep a copy outside this browser.</p></div></footer>
    <span className="gp-visually-hidden" aria-live="polite">{message}</span>
  </div>;
}

export default GardenPlannerPage;
