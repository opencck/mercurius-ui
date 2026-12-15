import { describe, expect, it } from 'vitest';
import { PAUSE_MS } from '../../src/app/pauses.js';
import { PIECE_MAX_MS, SpeechPieces, wav } from '../../src/app/pieces.js';

const RATE = 16000;
/** 16 kHz PCM bytes: `ms` of silence or of a loud tone */
const pcm = (ms: number, loud: boolean): Uint8Array => {
  const n = (ms * RATE) / 1000;
  const bytes = new Uint8Array(n * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < n; i++) {
    view.setInt16(i * 2, loud ? (i % 2 === 0 ? 10000 : -10000) : 20, true);
  }
  return bytes;
};
const ms = (piece: Int16Array): number => (piece.length * 1000) / RATE;

describe('pieces of a dictation cut in its PCM', () => {
  it('cuts in the middle of a pause, so no sound is lost and no word is split', () => {
    const p = new SpeechPieces();
    const out: Int16Array[] = [];
    const pause = PAUSE_MS + 300;
    for (const part of [pcm(200, false), pcm(3500, true), pcm(pause, false), pcm(1000, true)]) {
      out.push(...p.push(part, true));
    }
    expect(out).toHaveLength(1);
    const first = out[0]!;
    // the cut is inside the pause: the speech before it is whole, the speech after it is untouched
    expect(ms(first)).toBeGreaterThan(200 + 3500);
    expect(ms(first)).toBeLessThan(200 + 3500 + pause);
    expect(first.subarray(first.length - 160).every(v => v === 20)).toBe(true);
    const tail = p.tail();
    expect(ms(first) + ms(tail)).toBe(200 + 3500 + pause + 1000);
    expect(p.spoke()).toBe(true);
  });

  it('keeps the sound whole while cutting is off and starts to cut when it is turned on', () => {
    const p = new SpeechPieces();
    expect(p.push(pcm(200, false), false)).toEqual([]);
    expect(p.push(pcm(3500, true), false)).toEqual([]);
    expect(p.push(pcm(PAUSE_MS + 300, false), false)).toEqual([]);
    const cut = p.push(pcm(3500, true), true).concat(p.push(pcm(PAUSE_MS + 300, false), true));
    expect(cut).toHaveLength(1);
    expect(ms(cut[0]!)).toBeGreaterThan(200 + 3500 + PAUSE_MS + 300 + 3500);
  });

  it('cuts a piece too long for one recognition at its quietest moment', () => {
    const p = new SpeechPieces();
    const out: Int16Array[] = [];
    out.push(...p.push(pcm(PIECE_MAX_MS - 2000, true), true));
    out.push(...p.push(pcm(300, false), true));
    out.push(...p.push(pcm(5000, true), true));
    expect(out).toHaveLength(1);
    expect(ms(out[0]!)).toBeGreaterThanOrEqual(PIECE_MAX_MS - 2000);
    expect(ms(out[0]!)).toBeLessThanOrEqual(PIECE_MAX_MS - 2000 + 300);
  });

  it('never gives a piece longer than the longest, even without a pause', () => {
    const p = new SpeechPieces();
    const out = p.push(pcm(PIECE_MAX_MS * 2 + 1000, true), true);
    expect(out.length).toBeGreaterThanOrEqual(2);
    out.forEach(piece => expect(ms(piece)).toBeLessThanOrEqual(PIECE_MAX_MS));
    expect(out.reduce((n, piece) => n + ms(piece), 0) + ms(p.tail())).toBe(PIECE_MAX_MS * 2 + 1000);
  });

  it('tells a tail of silence from a tail with speech', () => {
    const p = new SpeechPieces();
    p.push(pcm(200, false), true);
    p.push(pcm(3500, true), true);
    p.push(pcm(PAUSE_MS + 2000, false), true);
    expect(p.spoke()).toBe(false);
    expect(p.heard()).toBe(true);
    expect(new SpeechPieces().heard()).toBe(false);
  });

  it('writes 16 kHz mono 16-bit WAV', async () => {
    const blob = wav(new Int16Array([1, -1, 300]));
    expect(blob.type).toBe('audio/wav');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...bytes.subarray(8, 12))).toBe('WAVE');
    expect(view.getUint32(4, true)).toBe(36 + 6);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(RATE);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(6);
    expect(view.getInt16(44 + 4, true)).toBe(300);
  });
});
