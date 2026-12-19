// The place on screen, one for the chat view and the console view and kept on the device: the chat (or the page of a
// project) the chat view shows and the project the console view shows. A chat picked in one view is the chat and the
// project of the other, also after a restart. Never sent anywhere; signing out forgets it (clearDrafts).
// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository) — одно место на оба вида
import { defaultStorage, type SettingsStorage } from '../settings/index.js';

export const PLACE_KEY = 'mercurius.place';

export type Shown = { kind: 'chat'; id: string } | { kind: 'project'; id: number } | null;
/** `shown` — what the chat view shows (null — the private chat); `project` — the project of the console view (null — none) */
export interface Place { shown: Shown; project: number | null }
export interface PlaceStore {
  get(): Place;
  set(place: Place): void;
}

const NONE: Place = { shown: null, project: null };
const isProject = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

function read(storage: SettingsStorage, key: string): Place {
  try {
    const v = JSON.parse(storage.get(key) ?? 'null') as { shown?: { kind?: unknown; id?: unknown } | null; project?: unknown } | null;
    if (v === null || typeof v !== 'object') {
      return NONE;
    }
    const s = v.shown ?? null;
    const shown: Shown = s === null ? null
      : s.kind === 'chat' && typeof s.id === 'string' && s.id !== '' && s.id.length <= 200 ? { kind: 'chat', id: s.id }
        : s.kind === 'project' && isProject(s.id) ? { kind: 'project', id: s.id } : null;
    if (s !== null && shown === null) {
      return NONE;
    }
    if (v.project !== null && v.project !== undefined && !isProject(v.project)) {
      return NONE;
    }
    return { shown, project: v.project ?? null };
  } catch {
    return NONE;
  }
}

/**
 * The place of a window of the app: the first window keeps it as before, another one under its own key — each window
 * shows its own chat and project (spec: brief/client-app.md#окна-приложения).
 */
export function createPlace(storage: SettingsStorage = defaultStorage(), window = 'main'): PlaceStore {
  const key = window === 'main' ? PLACE_KEY : PLACE_KEY + '.' + window;
  return {
    get: () => read(storage, key),
    set: (place) => {
      storage.set(key, JSON.stringify(place));
    },
  };
}
