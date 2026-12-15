// The files of a message being written, in the chat and in the console alike: chosen, dropped or pasted, up to the
// limit of a message and the bound of an upload. A folder dropped from the system comes as an empty file and is refused
// by its name, like a file too big.
// spec: brief/client-app.md#вид-чат (main repository) — вложения (до limits.files, до 20 МБ)
import { ref, type Ref } from 'vue';
import { fill } from '../chat/words.js';
import { MAX_UPLOAD, type Attachment } from './session.js';

export interface Attachments {
  readonly files: Ref<Attachment[]>;
  /** why a file was not taken; '' — nothing to tell */
  readonly problem: Ref<string>;
  take(list: FileList | File[] | null | undefined): void;
  remove(index: number): void;
  clear(): void;
}

export function useAttachments(o: { canAttach: () => boolean; max: () => number }): Attachments {
  const files = ref<Attachment[]>([]);
  const problem = ref('');
  return {
    files,
    problem,
    take(list) {
      if (!o.canAttach() || list === null || list === undefined) {
        return;
      }
      problem.value = '';
      for (const f of Array.from(list)) {
        if (files.value.length >= o.max()) {
          problem.value = fill('tooManyFiles', { n: o.max() });
          break;
        }
        if (f.size > MAX_UPLOAD || f.size === 0) {
          problem.value = fill('fileTooBig', { name: f.name });
          continue;
        }
        files.value = [...files.value, { name: f.name, size: f.size, type: f.type, blob: f }];
      }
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
