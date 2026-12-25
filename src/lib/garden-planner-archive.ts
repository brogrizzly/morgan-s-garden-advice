import { z } from 'zod';
import {
  GARDEN_DOMAIN_VERSION,
  bedSchema,
  companionEdgeSchema,
  fieldLogSchema,
  gardenDomainSchema,
  gardenProfileSchema,
  plantSpeciesSchema,
  plantingInstanceSchema,
  seedPacketSchema,
  shadeObstacleSchema,
  weatherSnapshotSchema,
  emptyGardenDomain,
  type GardenDomain,
  type PhotoBlob,
} from './garden-planner-domain.ts';
import {
  GARDEN_STORE_NAMES,
  type GardenStoreName,
} from './garden-planner-database.ts';

export const GARDEN_ARCHIVE_FORMAT = 'morgan-garden-planner';
export const GARDEN_ARCHIVE_VERSION = 1;
export const MAX_GARDEN_ARCHIVE_BYTES = 100 * 1024 * 1024;
export const MAX_GARDEN_PHOTO_BYTES = 12 * 1024 * 1024;
const MAX_BASE64_PHOTO_CHARS = Math.ceil(MAX_GARDEN_PHOTO_BYTES / 3) * 4;

const archivedPhotoSchema = z.object({
  id: z.string().uuid(),
  fieldLogId: z.string().uuid(),
  name: z.string().trim().min(1).max(255),
  mediaType: z.string().trim().min(1).max(100),
  sizeBytes: z.number().int().min(0).max(MAX_GARDEN_PHOTO_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  base64: z.string().max(MAX_BASE64_PHOTO_CHARS).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
  createdAt: z.string().datetime({ offset: true }),
}).strict();

const archiveSchema = z.object({
  format: z.literal(GARDEN_ARCHIVE_FORMAT),
  archiveVersion: z.literal(GARDEN_ARCHIVE_VERSION),
  exportedAt: z.string().datetime({ offset: true }),
  domain: z.object({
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
    photoBlobs: z.array(archivedPhotoSchema),
  }).strict(),
}).strict();

type ArchivePayload = z.infer<typeof archiveSchema>;
type ArchiveDomain = Omit<GardenDomain, 'photoBlobs'> & { photoBlobs: Array<Omit<PhotoBlob, 'blob'> & { base64: string }> };
export type ArchiveImportResult = {
  added: Record<GardenStoreName, number>;
  skippedIdentical: Record<GardenStoreName, number>;
  totalAdded: number;
  totalSkipped: number;
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function sha256Blob(blob: Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('This browser cannot verify photo data. The photo was not changed.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function stableValue(value: unknown): string {
  if (value instanceof Blob) return JSON.stringify({ type: value.type, size: value.size });
  if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${stableValue(child)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function createEmptyImportResult(): ArchiveImportResult {
  const added = {} as Record<GardenStoreName, number>;
  const skippedIdentical = {} as Record<GardenStoreName, number>;
  for (const name of GARDEN_STORE_NAMES) {
    added[name] = 0;
    skippedIdentical[name] = 0;
  }
  return { added, skippedIdentical, totalAdded: 0, totalSkipped: 0 };
}

export async function exportGardenPlannerArchive(database: IDBDatabase, exportedAt = new Date().toISOString()): Promise<string> {
  const transaction = database.transaction([...GARDEN_STORE_NAMES], 'readonly');
  const done = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Planner export read was aborted.'));
    transaction.onerror = () => reject(transaction.error ?? new Error('Planner export read failed.'));
  });
  const requests = GARDEN_STORE_NAMES.map((storeName) =>
    new Promise<unknown[]>((resolve, reject) => {
      const request = transaction.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result as unknown[]);
      request.onerror = () => reject(request.error ?? new Error(`Could not read ${storeName} for export.`));
    }),
  );
  let values: unknown[][];
  try {
    values = await Promise.all(requests);
  } catch (error) {
    await done.catch(() => undefined);
    throw error;
  }
  await done;
  const domain = emptyGardenDomain();
  GARDEN_STORE_NAMES.forEach((storeName, index) => {
    const property = storeName as keyof Omit<GardenDomain, 'version'>;
    (domain[property] as unknown[]) = values[index];
  });
  const validated = gardenDomainSchema.parse(domain);
  const photoBlobs: ArchiveDomain['photoBlobs'] = [];
  for (const photo of validated.photoBlobs) {
    if (photo.blob.size > MAX_GARDEN_PHOTO_BYTES) {
      throw new Error(`Photo "${photo.name}" exceeds the ${MAX_GARDEN_PHOTO_BYTES / 1024 / 1024} MiB archive limit. Export without that photo or keep the photo separately.`);
    }
    const sha256 = await sha256Blob(photo.blob);
    if (sha256 !== photo.sha256) throw new Error(`Photo data for "${photo.name}" failed its checksum. Nothing was exported.`);
    photoBlobs.push({
      id: photo.id,
      fieldLogId: photo.fieldLogId,
      name: photo.name,
      mediaType: photo.mediaType,
      sizeBytes: photo.sizeBytes,
      sha256: photo.sha256,
      base64: bytesToBase64(new Uint8Array(await photo.blob.arrayBuffer())),
      createdAt: photo.createdAt,
    });
  }
  const payload = {
    format: GARDEN_ARCHIVE_FORMAT,
    archiveVersion: GARDEN_ARCHIVE_VERSION,
    exportedAt,
    domain: { ...validated, photoBlobs },
  } satisfies ArchivePayload;
  const json = JSON.stringify(payload, null, 2);
  if (new TextEncoder().encode(json).byteLength > MAX_GARDEN_ARCHIVE_BYTES) {
    throw new Error(`This archive exceeds the ${MAX_GARDEN_ARCHIVE_BYTES / 1024 / 1024} MiB size limit.`);
  }
  return json;
}

export async function parseGardenPlannerArchiveJson(json: string): Promise<GardenDomain> {
  if (new TextEncoder().encode(json).byteLength > MAX_GARDEN_ARCHIVE_BYTES) {
    throw new Error(`The selected file exceeds the ${MAX_GARDEN_ARCHIVE_BYTES / 1024 / 1024} MiB import limit.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }
  const archive = archiveSchema.parse(parsed);
  const photos: PhotoBlob[] = [];
  for (const archived of archive.domain.photoBlobs) {
    const bytes = base64ToBytes(archived.base64);
    if (bytes.byteLength !== archived.sizeBytes) throw new Error(`Photo "${archived.name}" has an invalid byte count.`);
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    const blob = new Blob([buffer], { type: archived.mediaType });
    const actualSha256 = await sha256Blob(blob);
    if (actualSha256 !== archived.sha256) throw new Error(`Photo "${archived.name}" failed checksum validation.`);
    photos.push({
      id: archived.id,
      fieldLogId: archived.fieldLogId,
      name: archived.name,
      mediaType: archived.mediaType,
      sizeBytes: archived.sizeBytes,
      sha256: archived.sha256,
      blob,
      createdAt: archived.createdAt,
    });
  }
  return gardenDomainSchema.parse({ ...archive.domain, photoBlobs: photos });
}

export async function importGardenPlannerArchive(
  database: IDBDatabase,
  json: string,
): Promise<ArchiveImportResult> {
  const incoming = await parseGardenPlannerArchiveJson(json);
  const transaction = database.transaction([...GARDEN_STORE_NAMES], 'readwrite');
  const completed = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Import transaction was aborted.'));
    transaction.onerror = () => reject(transaction.error ?? new Error('Import transaction failed.'));
  });
  const requests = GARDEN_STORE_NAMES.map((name) =>
    new Promise<unknown[]>((resolve, reject) => {
      const request = transaction.objectStore(name).getAll();
      request.onsuccess = () => resolve(request.result as unknown[]);
      request.onerror = () => reject(request.error ?? new Error(`Could not validate existing ${name} records.`));
    }),
  );
  let currentValues: unknown[][];
  try {
    currentValues = await Promise.all(requests);
  } catch (error) {
    try { transaction.abort(); } catch { /* It may already be aborted. */ }
    await completed.catch(() => undefined);
    throw error;
  }
  const combined = emptyGardenDomain();
  const result = createEmptyImportResult();
  try {
    GARDEN_STORE_NAMES.forEach((storeName, index) => {
      const property = storeName as keyof Omit<GardenDomain, 'version'>;
      const currentRows = currentValues[index] as Array<{ id: string }>;
      const incomingRows = incoming[property] as Array<{ id: string }>;
      const byId = new Map(currentRows.map((row) => [row.id, row]));
      const combinedRows = [...currentRows];
      for (const row of incomingRows) {
        const existing = byId.get(row.id);
        if (existing) {
          if (stableValue(existing) !== stableValue(row)) {
            throw new Error(`Import stopped: the existing ${storeName} record ${row.id} differs from the file. No records were changed.`);
          }
          result.skippedIdentical[storeName]++;
          result.totalSkipped++;
          continue;
        }
        byId.set(row.id, row);
        combinedRows.push(row);
        result.added[storeName]++;
        result.totalAdded++;
      }
      (combined[property] as unknown[]) = combinedRows;
    });
    const validatedCombined = gardenDomainSchema.parse(combined);
    for (const storeName of GARDEN_STORE_NAMES) {
      const property = storeName as keyof Omit<GardenDomain, 'version'>;
      const currentIds = new Set((currentValues[GARDEN_STORE_NAMES.indexOf(storeName)] as Array<{ id: string }>).map((row) => row.id));
      const store = transaction.objectStore(storeName);
      for (const row of validatedCombined[property] as Array<{ id: string }>) {
        if (!currentIds.has(row.id)) store.add(row);
      }
    }
    await completed;
    return result;
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // The transaction may already have aborted because a queued request failed.
    }
    await completed.catch(() => undefined);
    throw error;
  }
}
