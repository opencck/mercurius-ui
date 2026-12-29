// How the files are looked at, kept on the device: the tree whole or of the changed files, the changes of a file in one
// text or in two. Nothing of the files themselves is in it.
// spec: brief/client-app.md#git-в-обозревателе (main repository)
import { shallowRef } from 'vue';
import { defaultStorage } from '../settings/index.js';

const KEY = 'mercurius.files.look';
type Look = { changed: boolean; split: boolean };

function read(): Look {
  try {
    const v = JSON.parse(defaultStorage().get(KEY) ?? '{}') as Partial<Look> | null;
    return { changed: v?.changed === true, split: v?.split === true };
  } catch {
    return { changed: false, split: false };
  }
}
let kept: ReturnType<typeof shallowRef<Look>> | null = null;
/** One for all panels of the window. */
export const useLook = (): { value: Look } => (kept ??= shallowRef<Look>(read())) as { value: Look };
export function setLook(part: Partial<Look>): void {
  const at = useLook();
  at.value = { ...at.value, ...part };
  defaultStorage().set(KEY, JSON.stringify(at.value));
}
