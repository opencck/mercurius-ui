import { describe, expect, it } from 'vitest';
import { joinBytes, Pcm16k, STREAM_RATE, toBase64 } from '../../src/app/pcm.js';

const samplesOf = (bytes: Uint8Array): number[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: bytes.length / 2 }, (_, i) => view.getInt16(i * 2, true));
};

describe('the sound of a stream of a dictation', () => {
  it('turns 48 kHz floats into 16 kHz 16-bit samples, carrying the remainder', () => {
    const pcm = new Pcm16k(48000);
    const a = pcm.push(new Float32Array(100).fill(0.5));
    const b = pcm.push(new Float32Array(200).fill(-1));
    // 300 samples at 48 kHz are 100 at 16 kHz
    expect((a.length + b.length) / 2).toBe(100);
    expect(samplesOf(a)[0]).toBe(Math.round(0.5 * 0x7fff));
    expect(samplesOf(b).at(-1)).toBe(-0x8000);
    expect(STREAM_RATE).toBe(16000);
  });

  it('takes a rate that is not a multiple and keeps the length', () => {
    const pcm = new Pcm16k(44100);
    let n = 0;
    for (let i = 0; i < 10; i++) {
      n += pcm.push(new Float32Array(4410).map((_, j) => Math.sin(j / 5))).length / 2;
    }
    expect(n).toBeGreaterThanOrEqual(15999);
    expect(n).toBeLessThanOrEqual(16000);
    expect(samplesOf(new Pcm16k(16000).push(new Float32Array([NaN, 2, -2])))).toEqual([0, 0x7fff, -0x8000]);
  });

  it('joins and encodes the bytes', () => {
    expect(joinBytes([new Uint8Array([1, 2]), new Uint8Array([3])])).toEqual(new Uint8Array([1, 2, 3]));
    expect(toBase64(new Uint8Array([1, 0, 255]))).toBe('AQD/');
    expect(atob(toBase64(new Uint8Array(70000).fill(7))).length).toBe(70000);
  });
});
