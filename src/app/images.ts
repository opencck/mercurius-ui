// Pictures and sounds of a chat, shown and played only from the agent's own files: a one-time ticket (files.get), the bytes fetched by the
// carrier (from the page's origin, through the main process), a blob: address the page made itself. Any other address of an image is shown as text.
// spec: brief/client-app.md#файлы-клиентского-приложения (main repository) — pictures through blob:
import { shallowRef, type ShallowRef } from 'vue';
import { languageOfFile } from '../render/languages.js';

/** a picture bigger than this is named, not shown */
export const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_KEPT = 64;
const IMAGE = /^image\/(png|jpeg|gif|webp|avif)$/;

/** Whether bytes of this type are a picture the page may show. */
export const isImageType = (type: string): boolean => IMAGE.test(type);

/** a sound bigger than this is named, not played (the bound of an upload) */
export const MAX_AUDIO = 20_000_000;
const AUDIO = /^audio\/(webm|ogg|mpeg|mp4|aac|wav|x-wav|flac)(;.*)?$/;
const AUDIO_NAME = /\.(webm|ogg|oga|opus|mp3|m4a|aac|wav|flac)$/i;

/** Whether bytes of this type are a sound the page may play (voice messages; the same files, the same tickets). */
export const isAudioType = (type: string): boolean => AUDIO.test(type);

/** Whether a file of a message is a sound: a voice or audio by its kind, else by its type or name. */
export function isAudio(f: { name: string; mime: string | null; kind?: string }): boolean {
  if (f.kind === 'voice' || f.kind === 'audio') {
    return true;
  }
  return f.mime !== null ? AUDIO.test(f.mime) : AUDIO_NAME.test(f.name);
}

/** a video bigger than this is named and saved, not played, when the server gives no stream: the page holds it whole */
export const MAX_VIDEO = 200_000_000;
const VIDEO = /^video\/(mp4|webm)$/;

/** Whether bytes of this type are a video the page may play. */
export const isVideoType = (type: string): boolean => VIDEO.test(type);

/** The most bytes of a type a carrier may hand to the page; 0 — it shows none of this type. */
export const mediaBound = (type: string): number => (isImageType(type) ? MAX_IMAGE : isVideoType(type) ? MAX_VIDEO : isAudioType(type) ? MAX_AUDIO : 0);

/** the tab of a file shows a text up to this, bytes; it draws only the lines in sight */
export const MAX_TEXT = 10 * 1024 * 1024;
/** the file of a message is drawn whole: a longer one is saved, not shown */
export const MAX_SHOWN = 512 * 1024;
const SNIFFED = 8192;
const TEXT_MIME = /^(text\/.+|application\/(json|xml|yaml|x-yaml|toml|javascript|typescript|sql|x-sh|x-httpd-php|[a-z.-]+\+(json|xml)))(;.*)?$/;
const TEXT_NAME = /\.(txt|text|log|csv|tsv|env|cfg|conf|properties|gitignore|lock|rst|srt|vtt)$/i;

/** Whether a file of a message is read as text: by its name, or by its type when the name tells nothing. */
export const isTextFile = (name: string, mime: string | null): boolean =>
  languageOfFile(name) !== '' || TEXT_NAME.test(name) || (mime !== null && TEXT_MIME.test(mime));

/** The text of a file, or null when its bytes are no text a person reads. */
export function textOf(bytes: Uint8Array): string | null {
  return bytes.length > MAX_TEXT || bytes.subarray(0, SNIFFED).includes(0) ? null : new TextDecoder('utf-8').decode(bytes);
}

/**
 * The bytes behind a ticket path, or null when there are none to show (an error, too big, of no shown type). Asked for
 * `text`, the carrier gives bytes of any type up to MAX_TEXT: the page shows them as text only.
 */
export type FetchImage = (path: string, want?: 'media' | 'text') => Promise<Blob | null>;

export interface Images {
  /** a blob: address of the file, or null while it loads or when it cannot be shown; asking starts the load */
  url(chat: string, file: string): string | null;
  /** the file was asked and cannot be shown (an error, too big, not a picture or a sound) */
  failed(chat: string, file: string): boolean;
  /** an address a player reads the file by parts from, whatever its size; null — there is none: the file is held whole */
  stream(chat: string, file: string): Promise<string | null>;
  /** the text of a file, read anew each time; null — it cannot be shown as text */
  text(chat: string, file: string): Promise<string | null>;
  /** the bytes behind the path of a ticket, kept nowhere; null — they cannot be shown (too big, of no shown type) */
  blobAt(path: string, want?: 'media' | 'text'): Promise<Blob | null>;
  /** an `attachment:<file>` source of an answer, resolved in its chat */
  resolver(chat: string): (src: string) => string | null;
  clear(): void;
  /** bumps on every change, so a view that read `url` draws again */
  readonly version: ShallowRef<number>;
}

const ATTACHMENT = /^attachment:([A-Za-z0-9_.:-]{1,128})$/;

/** Whether a file of a message is a picture by its type or, without one, by its name. */
export function isImage(name: string, mime: string | null): boolean {
  if (mime !== null) {
    return IMAGE.test(mime);
  }
  return /\.(png|jpe?g|gif|webp|avif)$/i.test(name);
}

export function createImages(ticket: (chat: string, file: string) => Promise<string>, fetchImage: FetchImage, urls = {
  make: (b: Blob) => URL.createObjectURL(b),
  revoke: (u: string) => URL.revokeObjectURL(u),
}, stream: (chat: string, file: string) => Promise<string | null> = () => Promise.resolve(null)): Images {
  const version = shallowRef(0);
  /** null — loading, false — cannot be shown; the order of keys is the order of use */
  const known = new Map<string, string | null | false>();
  let generation = 0;

  function remember(key: string, value: string | false): void {
    known.delete(key);
    known.set(key, value);
    while (known.size > MAX_KEPT) {
      const [oldest, url] = known.entries().next().value as [string, string | null | false];
      known.delete(oldest);
      if (typeof url === 'string') {
        urls.revoke(url);
      }
    }
    version.value++;
  }

  async function load(key: string, chat: string, file: string): Promise<void> {
    const mine = generation;
    let blob: Blob | null;
    try {
      blob = await fetchImage(await ticket(chat, file));
    } catch {
      blob = null;
    }
    if (mine === generation) {
      remember(key, blob === null ? false : urls.make(blob));
    }
  }

  function url(chat: string, file: string): string | null {
    const key = `${chat}\n${file}`;
    if (!known.has(key)) {
      known.set(key, null);
      void load(key, chat, file);
      return null;
    }
    const hit = known.get(key) ?? null;
    // used again: the newest, so a picture on screen is not the one that goes when the cache is full
    known.delete(key);
    known.set(key, hit);
    return typeof hit === 'string' ? hit : null;
  }

  return {
    url,
    failed: (chat, file) => known.get(`${chat}
${file}`) === false,
    stream: (chat, file) => stream(chat, file).catch(() => null),
    async text(chat, file) {
      try {
        const blob = await fetchImage(await ticket(chat, file), 'text');
        return blob === null || blob.size > MAX_SHOWN ? null : textOf(new Uint8Array(await blob.arrayBuffer()));
      } catch {
        return null;
      }
    },
    blobAt: (path, want) => fetchImage(path, want).catch(() => null),
    resolver: (chat) => (src) => {
      const m = ATTACHMENT.exec(src);
      return m === null ? null : url(chat, m[1]!);
    },
    clear() {
      generation++;
      for (const u of known.values()) {
        if (typeof u === 'string') {
          urls.revoke(u);
        }
      }
      known.clear();
      version.value++;
    },
    version,
  };
}
