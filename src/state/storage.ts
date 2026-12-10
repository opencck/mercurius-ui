// What the client keeps on the device (the agents it knows, drafts, the language and the view): a small storage
// interface the carrier implements — localStorage or IndexedDB in the browser, a file of the main process on the
// desktop — with a schema version and a migration from older versions. Keys and secrets of the device are not kept
// here: the carrier keeps them its own way.
// spec: brief/client-app.md#носители-и-возможности (main repository)

export interface DeviceStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export const SCHEMA_KEY = 'schema';

/** Moves the data written by schema `from` to schema `from + 1`. */
export type Migration = (from: number, storage: DeviceStorage) => Promise<void>;

export class StorageTooNew extends Error {
  constructor(readonly found: number, readonly supported: number) {
    super(`the device data is of schema ${found}, this client reads up to ${supported}`);
    this.name = 'StorageTooNew';
  }
}

/**
 * Brings the storage to `version`: a new device gets it written, an older schema is migrated one step at a time, a
 * newer one (written by a later client) is refused rather than misread. A broken schema value counts as a new device.
 */
export async function openStorage(storage: DeviceStorage, version: number, migrate: Migration): Promise<DeviceStorage> {
  const raw = await storage.get(SCHEMA_KEY);
  const found = raw !== null && /^[0-9]{1,6}$/.test(raw) ? Number(raw) : null;
  if (found === null) {
    await storage.set(SCHEMA_KEY, String(version));
    return storage;
  }
  if (found > version) {
    throw new StorageTooNew(found, version);
  }
  for (let from = found; from < version; from++) {
    await migrate(from, storage);
    await storage.set(SCHEMA_KEY, String(from + 1));
  }
  return storage;
}

/** Reads a JSON value and checks it; null — absent, not JSON or refused by the check. */
export async function readJson<T>(storage: DeviceStorage, key: string, check: (v: unknown) => T | null): Promise<T | null> {
  const raw = await storage.get(key);
  if (raw === null) {
    return null;
  }
  try {
    return check(JSON.parse(raw));
  } catch {
    return null;
  }
}

export const writeJson = (storage: DeviceStorage, key: string, value: unknown): Promise<void> => storage.set(key, JSON.stringify(value));

/** In memory: for tests and for a carrier that keeps nothing. */
export class MemoryStorage implements DeviceStorage {
  readonly data = new Map<string, string>();

  get(key: string): Promise<string | null> {
    return Promise.resolve(this.data.get(key) ?? null);
  }

  set(key: string, value: string): Promise<void> {
    this.data.set(key, value);
    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.data.delete(key);
    return Promise.resolve();
  }
}
