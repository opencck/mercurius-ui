// The model of the dictation of this device: the agent's choice (''), a model of the member's list on the server, or a
// model of this computer the carrier has. What the choice means for the next dictation is decided here, so the
// switch, the settings and the dictation read it alike.
// spec: brief/client-app.md#выбор-модели-диктовки (main repository)
// spec: brief/client-app.md#локальная-диктовка (main repository)
import { inject, type InjectionKey } from 'vue';
import type { SpeechStreamLink } from './session.js';

export interface DictationModel {
  id: string;
  title: string;
  /** file — after the recording; stream — while the person speaks */
  traits: string[];
  /** a model of this computer, not of the server */
  local?: boolean;
}

export interface DictationModelList {
  models: DictationModel[];
  /** what the server takes when the device names none */
  default: string | null;
}

/**
 * A model as the settings name it: the model and its provider apart. `provider:model` gives both; a name of
 * OpenRouter without its provider (`author/model:free`) is OpenRouter's; a model of this computer is tinyasr's.
 *
 * spec: brief/client-app.md#голос-в-настройках-клиента (main repository)
 */
export function modelParts(id: string, local = false): { name: string; provider: string } {
  if (local || id.startsWith('local:')) {
    return { name: id.startsWith('local:') ? id.slice('local:'.length) : id, provider: 'tinyasr' };
  }
  const named = /^([a-z][a-z0-9_-]*):(.+)$/.exec(id);
  return named === null ? { name: id, provider: 'openrouter' } : { name: named[2]!, provider: named[1]! };
}

/**
 * The model the agent's choice of the dictation means now: the first model of this computer, else what the server
 * would take; null — not known yet.
 */
export function defaultModel(server: DictationModelList | null, local: readonly DictationModel[]): DictationModel | null {
  const own = local[0];
  if (own !== undefined) {
    return { ...own, local: true };
  }
  return server?.models.find(m => m.id === server.default) ?? null;
}

/** Models of this computer start so; the server never names one so. */
export const LOCAL_PREFIX = 'local:';
/** A model reference as the agent names it: provider:model, a local one of the carrier as local:<name>. */
export const MODEL_REF = /^[A-Za-z0-9._:/@-]{1,200}$/;

export type DictationChoice =
  | { kind: 'default' }
  | { kind: 'server'; id: string; stream: boolean }
  /** a model of this computer; `auto` — taken for the agent's choice: when it fails, the server recognises */
  | { kind: 'local'; id: string; auto?: true }
  /** a model of this computer that is not there now: the dictation does not go to the server instead */
  | { kind: 'local-missing'; id: string }
  /** chosen, but gone from the list (the service fell, a key was taken away): the agent's choice, with a hint */
  | { kind: 'missing'; id: string };

/** What the chosen model means now. */
export function resolveChoice(chosen: string, server: DictationModelList | null, local: readonly DictationModel[]): DictationChoice {
  if (chosen === '') {
    // the agent's choice on a computer that recognises by itself: its own model first, the sound stays here
    const own = local[0];
    return own === undefined ? { kind: 'default' } : { kind: 'local', id: own.id, auto: true };
  }
  if (chosen.startsWith(LOCAL_PREFIX)) {
    return local.some(m => m.id === chosen) ? { kind: 'local', id: chosen } : { kind: 'local-missing', id: chosen };
  }
  // the list is not known: the agent's choice, not a model the server may refuse
  if (server === null) {
    return { kind: 'default' };
  }
  const found = server.models.find(m => m.id === chosen);
  if (found === undefined) {
    return { kind: 'missing', id: chosen };
  }
  return { kind: 'server', id: chosen, stream: found.traits.includes('stream') };
}

/**
 * Dictation on this computer, from a carrier that has it (the desktop with its companion of dictation): its models and
 * a stream of one of them. The sound never leaves the computer; a stream that does not open is not sent to the server
 * instead — the person is told and decides.
 */
export interface LocalDictation {
  models(): DictationModel[];
  open(model: string): Promise<SpeechStreamLink | null>;
  /** calls `fn` when the models change (the companion came up or fell); gives the way to stop */
  changed?(fn: () => void): () => void;
}

export const LOCAL_DICTATION: InjectionKey<LocalDictation> = Symbol('mercurius.localDictation');

/** The local dictation of the carrier; null — it has none (the web). */
export function useLocalDictation(): LocalDictation | null {
  return inject(LOCAL_DICTATION, null);
}

/** Decodes `speech.models` of the server; what does not fit is left out. */
export function decodeModels(v: unknown): DictationModelList | null {
  if (typeof v !== 'object' || v === null) {
    return null;
  }
  const raw = (v as { models?: unknown }).models;
  const models: DictationModel[] = [];
  for (const m of Array.isArray(raw) ? raw.slice(0, 200) : []) {
    if (typeof m !== 'object' || m === null) {
      continue;
    }
    const { id, title, traits } = m as { id?: unknown; title?: unknown; traits?: unknown };
    if (typeof id !== 'string' || !MODEL_REF.test(id) || id.startsWith(LOCAL_PREFIX)) {
      continue;
    }
    models.push({
      id,
      title: typeof title === 'string' && title !== '' ? title.slice(0, 200) : id,
      traits: Array.isArray(traits) ? traits.filter((t): t is string => typeof t === 'string').slice(0, 8) : [],
    });
  }
  const def = (v as { default?: unknown }).default;
  return { models, default: typeof def === 'string' ? def.slice(0, 200) : null };
}
