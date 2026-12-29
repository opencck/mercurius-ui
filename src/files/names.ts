// The name of a file as a person may read it: hidden characters are shown as marks, so a name does not pass for another.
// spec: brief/client-app.md#места-секретов-в-обозревателе (main repository)
import { drawnOf } from '@opencck/mercurius-editor';
import { nameOfPath } from '../panes/panes.js';

export const plainText = (text: string): string => drawnOf(text, undefined).map(p => p.text).join('');
export const plainName = (path: string): string => plainText(nameOfPath(path));

/** A path as it goes into a text the person writes: no control characters, so it cannot send or break anything. */
// eslint-disable-next-line no-control-regex
export const pathForText = (path: string): string => path.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '');
