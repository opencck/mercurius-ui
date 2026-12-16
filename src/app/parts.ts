// What a message is made of, one list for both views: the view decides only how each part is drawn — a card in the
// chat, a line in the console. A part this client has no drawing for is named, never left out.
// spec: brief/client-app.md#одно-содержимое-два-представления (main repository)
import type { Button, ChatMessage, FileRef } from '../protocol/index.js';
import { isAudio, isImage } from './images.js';

export type MediaKind = 'image' | 'audio' | 'video' | 'file' | 'unknown';
export type Part =
  | { kind: 'reply'; to: string; quote: string | null }
  | { kind: 'text'; text: string }
  | { kind: 'media'; media: MediaKind; file: FileRef; index: number }
  | { kind: 'buttons'; rows: Button[][] };

const FILES = new Set(['document', 'photo', 'animation', 'file']);

export function mediaOf(f: FileRef): MediaKind {
  if (isAudio(f)) {
    return 'audio';
  }
  if (isImage(f.name, f.mime)) {
    return 'image';
  }
  if (f.kind === 'video' || f.kind === 'video_note' || f.mime?.startsWith('video/') === true || /\.(mp4|webm|mov|mkv)$/i.test(f.name)) {
    return 'video';
  }
  return f.kind === undefined || FILES.has(f.kind) ? 'file' : 'unknown';
}

export function partsOf(m: ChatMessage): Part[] {
  return [
    ...(m.replyTo === null ? [] : [{ kind: 'reply' as const, to: m.replyTo, quote: m.quote ?? null }]),
    ...(m.text === '' ? [] : [{ kind: 'text' as const, text: m.text }]),
    ...m.files.map((file, index) => ({ kind: 'media' as const, media: mediaOf(file), file, index })),
    ...(m.buttons.length === 0 ? [] : [{ kind: 'buttons' as const, rows: m.buttons }]),
  ];
}

/** Bytes as a person reads them: `240 KB`; the units are words of the language. */
export function sizeOf(bytes: number, units: string): string {
  const names = units.split(' ');
  let n = bytes;
  let at = 0;
  while (n >= 1000 && at < names.length - 1) {
    n /= 1024;
    at += 1;
  }
  return (at === 0 || n >= 10 ? String(Math.round(n)) : n.toFixed(1)) + ' ' + names[at]!;
}

export const lengthOf = (seconds: number): string => `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;

/** What is known of a file, for its line: the length of a sound, the size; what is not known is not there. */
export const factsOf = (f: FileRef, units: string): string[] => [
  ...(typeof f.duration === 'number' ? [lengthOf(f.duration)] : []),
  ...(f.size > 0 ? [sizeOf(f.size, units)] : []),
];
