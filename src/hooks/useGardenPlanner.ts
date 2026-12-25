import { useCallback, useEffect, useRef, useState } from 'react';
import { gardenDomainSchema, type GardenDomain } from '@/lib/garden-planner-domain';
import {
  applyGardenDomainSnapshot,
  closeGardenPlannerDatabase,
  initializeGardenPlanner,
  readGardenDomain,
  type GardenPlannerBoot,
} from '@/lib/garden-planner-database';
import {
  exportGardenPlannerArchive,
  importGardenPlannerArchive,
  type ArchiveImportResult,
} from '@/lib/garden-planner-archive';

const MAX_UNDO_STEPS = 20;

export type GardenPlannerController = {
  data: GardenDomain | null;
  activeBedId: string | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  migrationNotice: string | null;
  migrationStatus: GardenPlannerBoot['migrationStatus'] | null;
  undoAvailable: boolean;
  setActiveBedId: (id: string) => void;
  commit: (next: GardenDomain, undoable?: boolean) => Promise<boolean>;
  undo: () => Promise<boolean>;
  exportArchive: () => Promise<string>;
  importArchive: (json: string) => Promise<ArchiveImportResult>;
  reload: () => Promise<void>;
};

export function useGardenPlanner(): GardenPlannerController {
  const [data, setData] = useState<GardenDomain | null>(null);
  const [activeBedId, setActiveBedIdState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);
  const [migrationStatus, setMigrationStatus] = useState<GardenPlannerBoot['migrationStatus'] | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const databaseRef = useRef<IDBDatabase | null>(null);
  const dataRef = useRef<GardenDomain | null>(null);
  const historyRef = useRef<GardenDomain[]>([]);
  const activeRef = useRef(true);
  const operationRef = useRef(false);

  const installBoot = useCallback((boot: GardenPlannerBoot) => {
    databaseRef.current = boot.db;
    dataRef.current = boot.data;
    setData(boot.data);
    setActiveBedIdState(boot.activeBedId);
    setMigrationStatus(boot.migrationStatus);
    setMigrationNotice(boot.migrationNotice);
    setIsLoading(false);
  }, []);

  const reload = useCallback(async () => {
    const database = databaseRef.current;
    if (!database) return;
    setIsLoading(true);
    try {
      const next = await readGardenDomain(database);
      dataRef.current = next;
      setData(next);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load local garden data.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    activeRef.current = true;
    void initializeGardenPlanner()
      .then((boot) => {
        if (!activeRef.current) {
          void closeGardenPlannerDatabase(boot.db);
          return;
        }
        installBoot(boot);
      })
      .catch((cause: unknown) => {
        if (!activeRef.current) return;
        setError(cause instanceof Error ? cause.message : 'Could not open local garden storage.');
        setIsLoading(false);
      });
    return () => {
      activeRef.current = false;
      const database = databaseRef.current;
      if (database) void closeGardenPlannerDatabase(database);
      databaseRef.current = null;
    };
  }, [installBoot]);

  const setActiveBedId = useCallback((id: string) => {
    const current = dataRef.current;
    if (!current?.beds.some((bed) => bed.id === id)) return;
    setActiveBedIdState(id);
    try {
      window.localStorage.setItem('morgan-garden-planner-active-bed-v2', id);
    } catch {
      // Active bed selection is a preference; planner records remain in IndexedDB.
    }
  }, []);

  const commit = useCallback(async (input: GardenDomain, undoable = true): Promise<boolean> => {
    const database = databaseRef.current;
    const previous = dataRef.current;
    if (!database || !previous || operationRef.current) return false;
    let next: GardenDomain;
    try {
      next = gardenDomainSchema.parse(input);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Planner changes did not pass validation.');
      return false;
    }
    operationRef.current = true;
    setIsSaving(true);
    try {
      await applyGardenDomainSnapshot(database, next);
      if (undoable) historyRef.current = [...historyRef.current.slice(-(MAX_UNDO_STEPS - 1)), previous];
      dataRef.current = next;
      setData(next);
      setUndoCount(historyRef.current.length);
      setError(null);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The planner could not save that change.');
      return false;
    } finally {
      operationRef.current = false;
      setIsSaving(false);
    }
  }, []);

  const undo = useCallback(async (): Promise<boolean> => {
    const database = databaseRef.current;
    const previous = historyRef.current.at(-1);
    if (!database || !previous || operationRef.current) return false;
    operationRef.current = true;
    setIsSaving(true);
    try {
      const restored = await applyGardenDomainSnapshot(database, previous);
      historyRef.current = historyRef.current.slice(0, -1);
      dataRef.current = restored;
      setData(restored);
      setUndoCount(historyRef.current.length);
      setError(null);
      if (activeBedId && !restored.beds.some((bed) => bed.id === activeBedId)) {
        setActiveBedIdState(restored.beds[0]?.id ?? null);
      }
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Undo could not be saved.');
      return false;
    } finally {
      operationRef.current = false;
      setIsSaving(false);
    }
  }, [activeBedId]);

  const importArchive = useCallback(async (json: string) => {
    const database = databaseRef.current;
    if (!database || operationRef.current) throw new Error('Wait for the current planner save to finish.');
    operationRef.current = true;
    setIsSaving(true);
    try {
      const result = await importGardenPlannerArchive(database, json);
      const next = await readGardenDomain(database);
      dataRef.current = next;
      setData(next);
      historyRef.current = [];
      setUndoCount(0);
      if (!next.beds.some((bed) => bed.id === activeBedId)) {
        const nextBedId = next.beds[0]?.id ?? null;
        setActiveBedIdState(nextBedId);
      }
      setError(null);
      return result;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The planner archive could not be imported.';
      setError(message);
      throw new Error(message, { cause });
    } finally {
      operationRef.current = false;
      setIsSaving(false);
    }
  }, [activeBedId]);

  const exportArchive = useCallback(async () => {
    const database = databaseRef.current;
    if (!database) throw new Error('Local garden storage is not ready yet.');
    return exportGardenPlannerArchive(database);
  }, []);

  return {
    data,
    activeBedId,
    isLoading,
    isSaving,
    error,
    migrationNotice,
    migrationStatus,
    undoAvailable: undoCount > 0,
    setActiveBedId,
    commit,
    undo,
    exportArchive,
    importArchive,
    reload,
  };
}
