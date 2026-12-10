// Checks for values that came from the server: everything is untrusted, so each field is checked for its type and
// bounded in size before the client keeps it. No DOM and no Vue here: the Electron main process imports this module.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)

export type Obj = Record<string, unknown>;

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A string of at most `max` UTF-16 units; null — anything else. */
export const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);

/** A string, or null/absent read as null; undefined — a wrong type or too long. */
export const optStr = (v: unknown, max: number): string | null | undefined =>
  v === undefined || v === null ? null : typeof v === 'string' && v.length <= max ? v : undefined;

/** A safe integer from `min`; null — anything else. */
export const int = (v: unknown, min = Number.MIN_SAFE_INTEGER): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min ? v : null;

export const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

/** Parses a JSON object; null — not JSON or not an object. */
export function parseObject(text: string): Obj | null {
  try {
    const v: unknown = JSON.parse(text);
    return isObj(v) ? v : null;
  } catch {
    return null;
  }
}

const encoder = new TextEncoder();

/** Bytes of a string in UTF-8: the server counts bytes, and Cyrillic or Chinese text is two or three per letter. */
export const utf8Length = (text: string): number => encoder.encode(text).length;
