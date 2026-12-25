import {
  GARDEN_DOMAIN_VERSION,
  bedSchema,
  companionEdgeSchema,
  fieldLogSchema,
  gardenDomainSchema,
  gardenProfileSchema,
  photoBlobSchema,
  plantSpeciesSchema,
  plantingInstanceSchema,
  seedPacketSchema,
  shadeObstacleSchema,
  weatherSnapshotSchema,
  emptyGardenDomain,
  type Bed,
  type CompanionEdge,
  type FieldLog,
  type GardenDomain,
  type GardenProfile,
  type PhotoBlob,
  type PlantSpecies,
  type PlantingInstance,
  type SeedPacket,
  type ShadeObstacle,
  type WeatherSnapshot,
} from './garden-planner-domain.ts';
import {
  ACTIVE_BED_PREFERENCE_KEY,
  LEGACY_MIGRATION_MARKER,
  LEGACY_GARDEN_PLANNER_STORAGE_KEY,
  createFreshGardenData,
  migrateLegacyGardenPlan,
} from './garden-planner-migration.ts';

export const GARDEN_DATABASE_NAME = 'morgan-garden-planner';
export const GARDEN_DATABASE_VERSION = 1;
export const GARDEN_STORE_NAMES = [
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
] as const;
export type GardenStoreName = typeof GARDEN_STORE_NAMES[number];

type DomainStoreProperty = Exclude<keyof GardenDomain, 'version'>;
type InitializationStatus = 'fresh' | 'migrated-legacy' | 'legacy-invalid' | 'existing';
type MetadataRecord = { key: string; value: unknown };

export type GardenPlannerBoot = {
  db: IDBDatabase;
  data: GardenDomain;
  activeBedId: string | null;
  migrationStatus: InitializationStatus;
  migrationNotice: string | null;
  legacyKeyPreserved: boolean;
};

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const DOMAIN_STORE_PROPERTY: Record<GardenStoreName, DomainStoreProperty> = {
  gardens: 'gardens',
  beds: 'beds',
  species: 'species',
  plantings: 'plantings',
  shadeObstacles: 'shadeObstacles',
  companionEdges: 'companionEdges',
  seedPackets: 'seedPackets',
  fieldLogs: 'fieldLogs',
  weatherSnapshots: 'weatherSnapshots',
  photoBlobs: 'photoBlobs',
};

const RECORD_SCHEMAS = {
  gardens: gardenProfileSchema,
  beds: bedSchema,
  species: plantSpeciesSchema,
  plantings: plantingInstanceSchema,
  shadeObstacles: shadeObstacleSchema,
  companionEdges: companionEdgeSchema,
  seedPackets: seedPacketSchema,
  fieldLogs: fieldLogSchema,
  weatherSnapshots: weatherSnapshotSchema,
  photoBlobs: photoBlobSchema,
} as const;

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionCompletion(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction was aborted.'));
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
  });
}

function createSchema(database: IDBDatabase): void {
  const objectStore = (name: string, indexes: Array<[string, string]> = []) => {
    const store = database.createObjectStore(name, { keyPath: 'id' });
    for (const [indexName, keyPath] of indexes) store.createIndex(indexName, keyPath, { unique: false });
  };
  objectStore('gardens');
  objectStore('beds', [['gardenId', 'gardenId']]);
  objectStore('species', [['slug', 'slug']]);
  objectStore('plantings', [
    ['bedId', 'bedId'],
    ['speciesId', 'speciesId'],
    ['seedPacketId', 'seedPacketId'],
    ['predecessorInstanceId', 'predecessorInstanceId'],
    ['seasonYear', 'seasonYear'],
  ]);
  objectStore('shadeObstacles', [['gardenId', 'gardenId']]);
  objectStore('companionEdges', [
    ['sourceSpeciesId', 'sourceSpeciesId'],
    ['targetSpeciesId', 'targetSpeciesId'],
  ]);
  objectStore('seedPackets', [['speciesId', 'speciesId']]);
  objectStore('fieldLogs', [
    ['targetId', 'targetId'],
    ['timestamp', 'timestamp'],
  ]);
  objectStore('weatherSnapshots', [
    ['gardenId', 'gardenId'],
    ['date', 'date'],
  ]);
  objectStore('photoBlobs', [['fieldLogId', 'fieldLogId']]);
  database.createObjectStore('metadata', { keyPath: 'key' });
}

export function openGardenPlannerDatabase(factory: IDBFactory = globalThis.indexedDB): Promise<IDBDatabase> {
  if (!factory) return Promise.reject(new Error('This browser does not provide IndexedDB. No planner data was changed.'));
  return new Promise((resolve, reject) => {
    const request = factory.open(GARDEN_DATABASE_NAME, GARDEN_DATABASE_VERSION);
    request.onupgradeneeded = (event) => {
      const database = request.result;
      if (event.oldVersion === 0) createSchema(database);
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open the planner database.'));
    request.onblocked = () => reject(new Error('Another open planner tab is blocking a database update. Close the other planner tab and retry.'));
  });
}

function getStoreRows<T>(database: IDBDatabase, storeName: GardenStoreName): Promise<T[]> {
  const transaction = database.transaction(storeName, 'readonly');
  return requestResult(transaction.objectStore(storeName).getAll()) as Promise<T[]>;
}

export async function readGardenDomain(database: IDBDatabase): Promise<GardenDomain> {
  const transaction = database.transaction([...GARDEN_STORE_NAMES], 'readonly');
  const completed = transactionCompletion(transaction);
  const requests = GARDEN_STORE_NAMES.map((storeName) =>
    requestResult(transaction.objectStore(storeName).getAll()),
  );
  const values = await Promise.all(requests);
  await completed;
  const data = emptyGardenDomain();
  GARDEN_STORE_NAMES.forEach((storeName, index) => {
    const property = DOMAIN_STORE_PROPERTY[storeName];
    (data[property] as unknown[]) = values[index] as unknown[];
  });
  return gardenDomainSchema.parse(data);
}

function readStorageValue(storage: StorageLike | null | undefined, key: string): { value: string | null; error: Error | null } {
  if (!storage) return { value: null, error: null };
  try {
    return { value: storage.getItem(key), error: null };
  } catch (error) {
    return { value: null, error: error instanceof Error ? error : new Error('Browser storage is unavailable.') };
  }
}

function writeStorageValue(storage: StorageLike | null | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // The app still works if a browser blocks UI preferences; IndexedDB is the data store.
  }
}

function readMetadata(database: IDBDatabase, key: string): Promise<MetadataRecord | undefined> {
  const transaction = database.transaction('metadata', 'readonly');
  return requestResult(transaction.objectStore('metadata').get(key));
}

function isMigrationStatus(value: unknown): value is InitializationStatus {
  return value === 'fresh' || value === 'migrated-legacy' || value === 'legacy-invalid' || value === 'existing';
}

function countStoreRequests(transaction: IDBTransaction): Promise<number[]> {
  const requests = [...GARDEN_STORE_NAMES].map((name) => requestResult(transaction.objectStore(name).count()));
  return Promise.all(requests);
}

export async function initializeGardenPlanner(
  options: {
    storage?: StorageLike | null;
    indexedDbFactory?: IDBFactory;
    timestamp?: string;
    idFactory?: () => string;
  } = {},
): Promise<GardenPlannerBoot> {
  const storage = options.storage ?? (typeof localStorage === 'undefined' ? null : localStorage);
  const database = await openGardenPlannerDatabase(options.indexedDbFactory ?? globalThis.indexedDB);
  const legacyRead = readStorageValue(storage, LEGACY_GARDEN_PLANNER_STORAGE_KEY);
  let candidate: GardenDomain;
  let candidateActiveBedId: string | null;
  let status: InitializationStatus = 'fresh';
  let notice: string | null = legacyRead.error
    ? 'The browser blocked access to the earlier planner save. That save was not changed; reopen the planner with storage enabled to migrate it.'
    : null;
  const timestamp = options.timestamp ?? new Date().toISOString();

  if (legacyRead.value !== null) {
    try {
      const migrated = migrateLegacyGardenPlan(JSON.parse(legacyRead.value) as unknown, {
        timestamp,
        idFactory: options.idFactory,
      });
      candidate = migrated.data;
      candidateActiveBedId = migrated.activeBedId;
      status = 'migrated-legacy';
    } catch (error) {
      const fresh = createFreshGardenData({ timestamp, idFactory: options.idFactory });
      candidate = fresh.data;
      candidateActiveBedId = fresh.activeBedId;
      status = 'legacy-invalid';
      notice = `The earlier planner save could not be validated and remains untouched in browser storage. No data was overwritten. ${error instanceof Error ? error.message : ''}`.trim();
    }
  } else {
    const fresh = createFreshGardenData({ timestamp, idFactory: options.idFactory });
    candidate = fresh.data;
    candidateActiveBedId = fresh.activeBedId;
  }

  const transaction = database.transaction([...GARDEN_STORE_NAMES, 'metadata'], 'readwrite');
  const completed = transactionCompletion(transaction);
  const counts = await countStoreRequests(transaction);
  const hasAnyData = counts.some((count) => count > 0);
  const gardenCount = counts[GARDEN_STORE_NAMES.indexOf('gardens')];
  if (gardenCount === 0 && hasAnyData) {
    transaction.abort();
    await completed.catch(() => undefined);
    database.close();
    throw new Error('Planner storage is incomplete. Existing records were preserved; export or inspect them before recovery.');
  }
  let didInitialize = false;
  if (!hasAnyData) {
    for (const storeName of GARDEN_STORE_NAMES) {
      const property = DOMAIN_STORE_PROPERTY[storeName];
      const store = transaction.objectStore(storeName);
      for (const record of candidate[property] as Array<{ id: string }>) store.add(record);
    }
    transaction.objectStore('metadata').put({
      key: LEGACY_MIGRATION_MARKER,
      value: {
        domainVersion: GARDEN_DOMAIN_VERSION,
        status,
        activeBedId: candidateActiveBedId,
        migratedAt: timestamp,
        legacyKeyPreserved: legacyRead.value !== null,
      },
    } satisfies MetadataRecord);
    transaction.objectStore('metadata').put({ key: 'domainVersion', value: GARDEN_DOMAIN_VERSION } satisfies MetadataRecord);
    didInitialize = true;
  }
  await completed;

  const data = await readGardenDomain(database);
  const metadata = await readMetadata(database, LEGACY_MIGRATION_MARKER);
  const metadataValue = metadata?.value as { status?: unknown; activeBedId?: unknown } | undefined;
  const actualStatus = didInitialize ? status : isMigrationStatus(metadataValue?.status) ? metadataValue.status : 'existing';
  const persistedActiveBedId = typeof metadataValue?.activeBedId === 'string' ? metadataValue.activeBedId : null;
  const preference = readStorageValue(storage, ACTIVE_BED_PREFERENCE_KEY).value;
  const activeBedId = data.beds.some((bed) => bed.id === preference)
    ? preference
    : data.beds.some((bed) => bed.id === persistedActiveBedId)
      ? persistedActiveBedId
      : data.beds[0]?.id ?? null;
  if (activeBedId) writeStorageValue(storage, ACTIVE_BED_PREFERENCE_KEY, activeBedId);
  if (!didInitialize && actualStatus === 'legacy-invalid') {
    notice = 'The earlier planner save could not be validated and remains untouched in browser storage. No data was overwritten.';
  }
  return {
    db: database,
    data,
    activeBedId,
    migrationStatus: actualStatus,
    migrationNotice: notice,
    legacyKeyPreserved: legacyRead.value !== null,
  };
}

function stableRecordJson(value: unknown): string {
  if (value instanceof Blob) return JSON.stringify({ blobType: value.type, blobSize: value.size });
  if (Array.isArray(value)) return `[${value.map(stableRecordJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${stableRecordJson(child)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function validateDomainRecord(storeName: GardenStoreName, record: unknown): unknown {
  return RECORD_SCHEMAS[storeName].parse(record);
}

export async function putDomainRecord(
  database: IDBDatabase,
  storeName: GardenStoreName,
  record: unknown,
): Promise<void> {
  const validated = validateDomainRecord(storeName, record);
  const transaction = database.transaction(storeName, 'readwrite');
  const completed = transactionCompletion(transaction);
  transaction.objectStore(storeName).put(validated);
  await completed;
}

export async function applyGardenDomainSnapshot(database: IDBDatabase, input: unknown): Promise<GardenDomain> {
  const snapshot = gardenDomainSchema.parse(input);
  const transaction = database.transaction([...GARDEN_STORE_NAMES], 'readwrite');
  const completed = transactionCompletion(transaction);
  const requests = GARDEN_STORE_NAMES.map((storeName) =>
    requestResult(transaction.objectStore(storeName).getAll()),
  );
  const existingRows = await Promise.all(requests);
  GARDEN_STORE_NAMES.forEach((storeName, index) => {
    const store = transaction.objectStore(storeName);
    const property = DOMAIN_STORE_PROPERTY[storeName];
    const nextRows = snapshot[property] as Array<{ id: string }>;
    const nextById = new Map(nextRows.map((row) => [row.id, row]));
    const existingById = new Map((existingRows[index] as Array<{ id: string }>).map((row) => [row.id, row]));
    for (const [id, nextRow] of nextById) {
      const previous = existingById.get(id);
      if (!previous || stableRecordJson(previous) !== stableRecordJson(nextRow)) store.put(nextRow);
    }
    for (const id of existingById.keys()) {
      if (!nextById.has(id)) store.delete(id);
    }
  });
  await completed;
  return snapshot;
}

export async function closeGardenPlannerDatabase(database: IDBDatabase): Promise<void> {
  database.close();
}

export async function listGardenRows(database: IDBDatabase): Promise<{
  gardens: GardenProfile[];
  beds: Bed[];
  species: PlantSpecies[];
  plantings: PlantingInstance[];
  shadeObstacles: ShadeObstacle[];
  companionEdges: CompanionEdge[];
  seedPackets: SeedPacket[];
  fieldLogs: FieldLog[];
  weatherSnapshots: WeatherSnapshot[];
  photoBlobs: PhotoBlob[];
}> {
  const entries = await Promise.all(GARDEN_STORE_NAMES.map((name) => getStoreRows<unknown>(database, name)));
  const data = emptyGardenDomain();
  GARDEN_STORE_NAMES.forEach((name, index) => {
    const property = DOMAIN_STORE_PROPERTY[name];
    (data[property] as unknown[]) = entries[index];
  });
  const validated = gardenDomainSchema.parse(data);
  return {
    gardens: validated.gardens,
    beds: validated.beds,
    species: validated.species,
    plantings: validated.plantings,
    shadeObstacles: validated.shadeObstacles,
    companionEdges: validated.companionEdges,
    seedPackets: validated.seedPackets,
    fieldLogs: validated.fieldLogs,
    weatherSnapshots: validated.weatherSnapshots,
    photoBlobs: validated.photoBlobs,
  };
}

export function getActiveBedPreferenceKey(): string {
  return ACTIVE_BED_PREFERENCE_KEY;
}
