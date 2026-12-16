// Where a long block of code is opened whole when not in its own place: the view gives it, the block asks. Without it
// the block opens where it stands.
import type { InjectionKey } from 'vue';
import type { DiffFile } from './diff.js';

export type Whole = { kind: 'code'; text: string; lang: string } | { kind: 'diff'; file: DiffFile };
export type OpenWhole = { open: (whole: Whole) => void; /** what the button says, `{n}` — lines: all of them or the hidden ones */ word: string; all: boolean };
export const OPEN_WHOLE: InjectionKey<OpenWhole | null> = Symbol('mercurius.whole');
