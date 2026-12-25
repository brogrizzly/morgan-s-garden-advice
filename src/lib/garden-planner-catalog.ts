import type { PlantSpecies } from './garden-planner-domain.ts';

export const speciesSourceCatalog = [
  {
    id: 'OSU-EC871',
    publisher: 'Oregon State University Extension Service',
    title: 'Vegetable Gardening in Oregon',
    url: 'https://extension.oregonstate.edu/catalog/pub/ec-871-vegetable-gardening-oregon',
    scope: 'Oregon Region 1 coast planting windows and row/plant spacing; months are broad regional windows, not site-specific guarantees.',
  },
  {
    id: 'WSU-PNW-CH7',
    publisher: 'Washington State University Extension',
    title: 'Chapter 7: Vegetable Gardening',
    url: 'https://extension.wsu.edu/pnw-gardeners-handbook/chapter-7-vegetable-gardening',
    scope: 'Pacific Northwest crop spacing table; its values are not a substitute for the Oregon coast table or cultivar instructions.',
  },
  {
    id: 'VT-BOTANICAL-CLASSIFICATION',
    publisher: 'Virginia Tech',
    title: 'Botanical Classification of Vegetables',
    url: 'https://welbaum.spes.vt.edu/seedproduction/botanical_classification.htm',
    scope: 'Botanical names and family classifications listed in the vegetable classification table.',
  },
  {
    id: 'KEW-POWO-CALENDULA',
    publisher: 'Royal Botanic Gardens, Kew',
    title: 'Calendula officinalis L. | Plants of the World Online',
    url: 'https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:187894-1',
    scope: 'Accepted botanical name, Asteraceae family, and lifecycle recorded as annual or biennial.',
  },
  {
    id: 'KEW-POWO-POPPY',
    publisher: 'Royal Botanic Gardens, Kew',
    title: 'Eschscholzia californica Cham. | Plants of the World Online',
    url: 'https://powo.science.kew.org/taxon/urn%3Alsid%3Aipni.org%3Anames%3A30043364-2',
    scope: 'Accepted botanical name, Papaveraceae family, and lifecycle recorded as annual or perennial.',
  },
  {
    id: 'KEW-POWO-SUNFLOWER',
    publisher: 'Royal Botanic Gardens, Kew',
    title: 'Common sunflower - Helianthus annuus',
    url: 'https://www.kew.org/plants/sunflower',
    scope: 'Common sunflower botanical name and Asteraceae family.',
  },
  {
    id: 'KEW-POWO-TULIP',
    publisher: 'Royal Botanic Gardens, Kew',
    title: 'Tulipa gesneriana L. | Plants of the World Online',
    url: 'https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:542923-1',
    scope: 'Accepted garden-tulip botanical name and Liliaceae family.',
  },
  {
    id: 'KEW-POWO-TOMATO',
    publisher: 'Royal Botanic Gardens, Kew',
    title: 'Solanum lycopersicum L. | Plants of the World Online',
    url: 'https://powo.science.kew.org/taxon/316947-2',
    scope: 'Accepted tomato botanical name and Solanaceae family.',
  },
  {
    id: 'KEW-POWO-ONION',
    publisher: 'Royal Botanic Gardens, Kew',
    title: 'Allium cepa L. | Plants of the World Online',
    url: 'https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:527795-1',
    scope: 'Accepted onion botanical name and current Amaryllidaceae family placement.',
  },
  {
    id: 'KEW-POWO-CILANTRO',
    publisher: 'Royal Botanic Gardens, Kew',
    title: 'Coriandrum sativum L. | Plants of the World Online',
    url: 'https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:840760-1',
    scope: 'Accepted cilantro/coriander botanical name and Apiaceae family.',
  },
  {
    id: 'KEW-POWO-OATS',
    publisher: 'Royal Botanic Gardens, Kew',
    title: 'Avena sativa L. | Plants of the World Online',
    url: 'https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:391732-1',
    scope: 'Accepted oat botanical name, Poaceae family, and annual lifecycle.',
  },
] as const;

type CatalogSeed = Omit<PlantSpecies, 'createdAt' | 'updatedAt'>;

const EMPTY_SPACING = { min: null, typical: null, max: null };
const EMPTY_SUN = { min: null, max: null };
const EMPTY_GERMINATION = { min: null, max: null };
const VT = {
  sourceId: 'VT-BOTANICAL-CLASSIFICATION',
  verifiedFields: ['botanicalName', 'family'],
  cultivarOrRegionContext: null,
} satisfies PlantSpecies['sources'][number];
const OSU = {
  sourceId: 'OSU-EC871',
  verifiedFields: ['spacingCm', 'regionPlantingWindows'],
  cultivarOrRegionContext: 'Oregon Region 1 coast; source uses inches and broad month windows.',
} satisfies PlantSpecies['sources'][number];
const WSU = {
  sourceId: 'WSU-PNW-CH7',
  verifiedFields: ['spacingCm'],
  cultivarOrRegionContext: 'Pacific Northwest handbook table; source uses inches and gives row plus within-row spacing.',
} satisfies PlantSpecies['sources'][number];

function createCatalogSeed(
  id: string,
  slug: string,
  commonName: string,
  botanicalName: string,
  family: string,
  options: Partial<Omit<CatalogSeed, 'id' | 'slug' | 'commonName' | 'botanicalName' | 'family'>> = {},
): CatalogSeed {
  return {
    id,
    slug,
    commonName,
    botanicalName,
    family,
    lifecycle: null,
    cultivarContext: null,
    maturityDaysFromSeed: null,
    maturityDaysFromTransplant: null,
    indoorStartFrostOffsetDays: null,
    directSowFrostOffsetDays: null,
    transplantFrostOffsetDays: null,
    spacingCm: EMPTY_SPACING,
    plantsPerSquareFoot: null,
    matureHeightCm: null,
    matureSpreadCm: null,
    rootDepthCm: null,
    sunHoursPerDay: EMPTY_SUN,
    germinationTemperatureC: EMPTY_GERMINATION,
    frostToleranceC: null,
    waterNeed: null,
    nitrogenRole: null,
    seedViabilityYears: null,
    rotationCooldownYears: null,
    regionPlantingWindows: [],
    sources: [VT],
    dataQuality: 'source_backed',
    isUserDefined: false,
    ...options,
  };
}

function inches(min: number, typical: number | null, max: number): CatalogSeed['spacingCm'] {
  return { min: min * 2.54, typical: typical === null ? null : typical * 2.54, max: max * 2.54 };
}

function osuWindow(months: number[], region = 'Oregon Region 1 coast'): CatalogSeed['regionPlantingWindows'] {
  return [{ region, months, sourceId: 'OSU-EC871' }];
}

function withOregonSpacing(
  min: number,
  typical: number | null,
  max: number,
  months: number[],
  context: string | null = null,
): Partial<CatalogSeed> {
  return {
    spacingCm: inches(min, typical, max),
    regionPlantingWindows: osuWindow(months),
    sources: [VT, { ...OSU, cultivarOrRegionContext: context ?? OSU.cultivarOrRegionContext }],
  };
}

function withPnwSpacing(min: number, typical: number | null, max: number, cultivarContext: string): Partial<CatalogSeed> {
  return {
    spacingCm: inches(min, typical, max),
    sources: [VT, { ...WSU, cultivarOrRegionContext: cultivarContext }],
  };
}

const legacyFlowerContext = 'Spacing and mature spread are retained from the existing Morgan Garden Planner as editable illustrative starting values, not source-backed growing requirements.';

export const curatedSpeciesSeeds: readonly CatalogSeed[] = [
  createCatalogSeed('733404e8-7722-52ad-a9e2-5757f6f3bb7d', 'tomato', 'Tomato', 'Solanum lycopersicum', 'Solanaceae', {
    ...withOregonSpacing(24, 24, 24, [5, 6]),
    sources: [VT, { sourceId: 'KEW-POWO-TOMATO', verifiedFields: ['botanicalName', 'family'], cultivarOrRegionContext: null }, { ...OSU, cultivarOrRegionContext: 'Oregon Region 1 coast, Table 1; within-row spacing is 24 inches.' }],
  }),
  createCatalogSeed('ea6bb822-59b1-592a-b032-7662656e04b8', 'pepper', 'Pepper', 'Capsicum annuum', 'Solanaceae', withOregonSpacing(12, null, 18, [5], 'Oregon Region 1 coast; source gives a 12–18 inch within-row range.')),
  createCatalogSeed('4de198e8-6b7d-58f5-8574-21c2997e8e2f', 'eggplant', 'Eggplant', 'Solanum melongena', 'Solanaceae', withPnwSpacing(18, 18, 18, 'WSU Table 7 gives 18 inches between plants; variety and local conditions may differ.')),
  createCatalogSeed('dc202677-f37f-592e-8939-ff0822e3e66f', 'potato', 'Potato', 'Solanum tuberosum', 'Solanaceae', withPnwSpacing(12, 12, 12, 'WSU Table 7 gives 12 inches between tubers; variety and bed method may differ.')),
  createCatalogSeed('f0b9eadb-ea37-5c55-93d0-d23c63d3ed50', 'cucumber', 'Cucumber', 'Cucumis sativus', 'Cucurbitaceae', withOregonSpacing(6, null, 12, [4, 5, 6], 'Oregon Region 1 coast; source range is 6–12 inches and variety/training method matters.')),
  createCatalogSeed('46452814-7cf9-5957-82e6-95e0a354cd47', 'summer-squash', 'Summer squash', 'Cucurbita pepo', 'Cucurbitaceae', withPnwSpacing(18, null, 24, 'WSU Table 7 gives 18–24 inches between plants.')),
  createCatalogSeed('845dc304-26dd-5a1c-b0db-b0f59f634fa0', 'winter-squash', 'Winter squash', 'Cucurbita maxima', 'Cucurbitaceae', withOregonSpacing(36, 36, 36, [5])),
  createCatalogSeed('e2db695e-cbed-5ddd-a495-7dafbe0624d4', 'pumpkin', 'Pumpkin', 'Cucurbita pepo', 'Cucurbitaceae', withPnwSpacing(36, 36, 36, 'WSU Table 7 gives 36 inches between plants; pumpkin species and cultivar vary.')),
  createCatalogSeed('aa8b8874-1085-54f8-8370-3ceb09a614eb', 'broccoli', 'Broccoli', 'Brassica oleracea (Italica Group)', 'Brassicaceae', withOregonSpacing(12, null, 24, [5, 6])),
  createCatalogSeed('9f81442a-c42b-5933-ad80-933327eae12e', 'cabbage', 'Cabbage', 'Brassica oleracea (Capitata Group)', 'Brassicaceae', withOregonSpacing(24, 24, 24, [1, 2, 3, 4, 7, 8, 9])),
  createCatalogSeed('b730f3d3-9893-5c5f-993a-17bb94a163f9', 'kale', 'Kale', 'Brassica oleracea (Acephala Group)', 'Brassicaceae', withOregonSpacing(24, 24, 24, [5, 6, 7])),
  createCatalogSeed('3db454c2-b91a-5930-9f0c-72bc7d164e47', 'radish', 'Radish', 'Raphanus sativus', 'Brassicaceae', withOregonSpacing(1, 1, 1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])),
  createCatalogSeed('b209f0e0-29fd-5dfc-98fe-7674aeb02f27', 'snap-bean', 'Snap bean', 'Phaseolus vulgaris', 'Fabaceae', withOregonSpacing(2, null, 6, [5, 6], 'Bush-bean row in Oregon Region 1; the same species has pole forms with different spacing.')),
  createCatalogSeed('d6281d76-9d8e-5c57-bc5d-7e31ccd766f4', 'pole-bean', 'Pole bean', 'Phaseolus vulgaris', 'Fabaceae', {
    ...withOregonSpacing(12, null, 24, [5, 6], 'Pole-bean within-row spacing from the Oregon Region 1 table.'),
    cultivarContext: 'Pole growth habit; spacing differs from bush forms of this species.',
  }),
  createCatalogSeed('ae072dd7-d5f7-5848-9fe8-2a58bc6294b9', 'garden-pea', 'Garden pea', 'Pisum sativum', 'Fabaceae', withOregonSpacing(2, 2, 2, [1, 2, 3, 4, 5, 6, 7, 8], 'Oregon Region 1 source lists bush and vine rows; exact type affects row spacing.')),
  createCatalogSeed('9481bc5e-8951-5ff7-b207-2c5e3176e70a', 'fava-bean', 'Fava bean', 'Vicia faba', 'Fabaceae'),
  createCatalogSeed('79ac27e4-aa7f-5621-b64b-5fd2f5f1301a', 'carrot', 'Carrot', 'Daucus carota subsp. sativus', 'Apiaceae', withOregonSpacing(2, 2, 2, [1, 2, 3, 4, 5, 6])),
  createCatalogSeed('0451999f-cbc4-5f06-9409-7245cc6b7c20', 'celery', 'Celery', 'Apium graveolens', 'Apiaceae', withPnwSpacing(8, 8, 8, 'WSU Table 7 gives 8 inches between plants.')),
  createCatalogSeed('241eaab3-1006-5f1a-bafb-9483f1a2983e', 'parsley', 'Parsley', 'Petroselinum crispum', 'Apiaceae', withPnwSpacing(2, null, 4, 'WSU Table 7 gives 2–4 inches between plants.')),
  createCatalogSeed('8bd673e4-1f27-543e-b291-87a591d72157', 'cilantro', 'Cilantro', 'Coriandrum sativum', 'Apiaceae', {
    sources: [VT, { sourceId: 'KEW-POWO-CILANTRO', verifiedFields: ['botanicalName', 'family', 'lifecycle'], cultivarOrRegionContext: null }],
    lifecycle: 'annual',
  }),
  createCatalogSeed('503202a8-2883-5b05-9098-21dfa6fbdd07', 'onion', 'Onion', 'Allium cepa', 'Amaryllidaceae', {
    ...withOregonSpacing(3, 3, 3, [1, 2, 3, 4, 5]),
    sources: [VT, { sourceId: 'KEW-POWO-ONION', verifiedFields: ['botanicalName', 'family'], cultivarOrRegionContext: 'Virginia Tech source uses the older Alliaceae family grouping; Kew POWO supports current Amaryllidaceae placement.' }, { ...OSU, cultivarOrRegionContext: 'Oregon Region 1 coast, Table 1; within-row spacing is 3 inches.' }],
  }),
  createCatalogSeed('fcd01cf1-75c4-5144-b666-b541ff088d1d', 'garlic', 'Garlic', 'Allium sativum', 'Amaryllidaceae', withPnwSpacing(4, null, 6, 'WSU Table 7 gives 4–6 inches for bulb garlic.')),
  createCatalogSeed('fe9991ae-3901-51c7-b305-036d5d7a413f', 'leek', 'Leek', 'Allium ampeloprasum var. porrum', 'Amaryllidaceae', withPnwSpacing(4, null, 6, 'WSU Table 7 gives 4–6 inches between plants.')),
  createCatalogSeed('038b07a0-cb10-534e-8871-166f730d584c', 'lettuce', 'Lettuce', 'Lactuca sativa', 'Asteraceae', {
    ...withOregonSpacing(6, null, 12, [2, 3, 4, 5, 6, 7, 8], 'Oregon Region 1 ranges differ for leaf versus head lettuce.'),
    cultivarContext: 'Leaf and head forms have different source spacing; the range is shown without inventing a single midpoint.',
  }),
  createCatalogSeed('65761f06-09ba-5474-858b-e28ee2b7d524', 'sweet-corn', 'Sweet corn', 'Zea mays var. saccharata', 'Poaceae', withOregonSpacing(12, 12, 12, [4, 5])),
  createCatalogSeed('b3bbce38-0caa-5880-99a7-830339b9f236', 'oats', 'Oats', 'Avena sativa', 'Poaceae', {
    sources: [VT, { sourceId: 'KEW-POWO-OATS', verifiedFields: ['botanicalName', 'family', 'lifecycle'], cultivarOrRegionContext: null }],
    lifecycle: 'annual',
  }),
  createCatalogSeed('a3092aec-fc16-5807-b623-3115e24f42ec', 'calendula', 'Calendula', 'Calendula officinalis', 'Asteraceae', {
    spacingCm: { min: 30, typical: 30, max: 30 },
    matureSpreadCm: 35,
    lifecycle: 'annual_or_biennial',
    sources: [{ sourceId: 'KEW-POWO-CALENDULA', verifiedFields: ['botanicalName', 'family', 'lifecycle'], cultivarOrRegionContext: null }],
    cultivarContext: legacyFlowerContext,
    dataQuality: 'illustrative',
  }),
  createCatalogSeed('21732ac2-8331-5cc0-b122-2cb4a47141f6', 'sunflower', 'Sunflower', 'Helianthus annuus', 'Asteraceae', {
    spacingCm: { min: 60, typical: 60, max: 60 },
    matureSpreadCm: 60,
    sources: [{ sourceId: 'KEW-POWO-SUNFLOWER', verifiedFields: ['botanicalName', 'family'], cultivarOrRegionContext: null }],
    cultivarContext: legacyFlowerContext,
    dataQuality: 'illustrative',
  }),
  createCatalogSeed('b897b5f4-742e-522a-a485-95fdba380238', 'california-poppy', 'California poppy', 'Eschscholzia californica', 'Papaveraceae', {
    spacingCm: { min: 25, typical: 25, max: 25 },
    matureSpreadCm: 30,
    lifecycle: 'annual_or_perennial',
    sources: [{ sourceId: 'KEW-POWO-POPPY', verifiedFields: ['botanicalName', 'family', 'lifecycle'], cultivarOrRegionContext: null }],
    cultivarContext: legacyFlowerContext,
    dataQuality: 'illustrative',
  }),
  createCatalogSeed('a1628742-82f9-501a-a5db-aa6349ebc761', 'tulip', 'Tulip', 'Tulipa gesneriana', 'Liliaceae', {
    spacingCm: { min: 15, typical: 15, max: 15 },
    matureSpreadCm: 20,
    sources: [{ sourceId: 'KEW-POWO-TULIP', verifiedFields: ['botanicalName', 'family'], cultivarOrRegionContext: null }],
    cultivarContext: legacyFlowerContext,
    dataQuality: 'illustrative',
  }),
];

export function getSeedSpeciesRecords(timestamp: string): PlantSpecies[] {
  return curatedSpeciesSeeds.map((seed) => ({ ...seed, createdAt: timestamp, updatedAt: timestamp }));
}

export const CORE_SPECIES_FAMILIES = [
  'Solanaceae',
  'Cucurbitaceae',
  'Brassicaceae',
  'Fabaceae',
  'Apiaceae',
  'Amaryllidaceae',
  'Asteraceae',
  'Poaceae',
] as const;
