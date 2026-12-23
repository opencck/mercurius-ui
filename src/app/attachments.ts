// The files of a message being written, in the chat and in the console alike: chosen, dropped or pasted, up to the
// limit of a message and the bound of an upload. A folder dropped from the system comes as an empty file and is refused
// by its name, like a file too big.
// spec: brief/client-app.md#большие-файлы-чатов (main repository) — вложения (до limits.files, каждое до limits.upload)
import { ref, type Ref } from 'vue';
import { fill } from '../chat/words.js';
import { MAX_UPLOAD, type Attachment } from './session.js';

export interface Attachments {
  readonly files: Ref<Attachment[]>;
  /** why a file was not taken; '' — nothing to tell */
  readonly problem: Ref<string>;
  take(list: FileList | File[] | null | undefined): void;
  /** A file of the message with what is known of it beyond the file (a video taken by the camera: its length). */
  add(file: File, extra?: { duration?: number }): void;
  /** Files the message had before: put after those there, whatever their number — the send tells one too many. */
  put(list: Attachment[]): void;
  remove(index: number): void;
  clear(): void;
}

export function useAttachments(o: { canAttach: () => boolean; max: () => number; maxSize?: () => number }): Attachments {
  const files = ref<Attachment[]>([]);
  const problem = ref('');
  const one = (f: File, extra: { duration?: number }): boolean => {
    if (files.value.length >= o.max()) {
      problem.value = fill('tooManyFiles', { n: o.max() });
      return false;
    }
    const maxSize = o.maxSize?.() ?? MAX_UPLOAD;
    if (f.size > maxSize || f.size === 0) {
      problem.value = fill(f.size === 0 ? 'fileEmpty' : 'fileTooBig', { name: f.name, n: Math.floor(maxSize / 1_000_000) });
      return true;
    }
    files.value = [...files.value, { name: f.name, size: f.size, type: f.type, blob: f, ...(extra.duration === undefined ? {} : { duration: extra.duration }) }];
    return true;
  };
  return {
    files,
    problem,
    add(file, extra = {}) {
      if (o.canAttach()) {
        problem.value = '';
        one(file, extra);
      }
    },
    take(list) {
      if (!o.canAttach() || list === null || list === undefined) {
        return;
      }
      problem.value = '';
      for (const f of Array.from(list)) {
        if (!one(f, {})) {
          break;
        }
      }
    },
    put(list) {
      files.value = [...files.value, ...list];
    },
    remove(index) {
      files.value = files.value.filter((_, j) => j !== index);
    },
    clear() {
      files.value = [];
      problem.value = '';
    },
  };
}
