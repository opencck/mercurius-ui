// The sound of the microphone for a stream of a dictation: Web Audio gives float samples at the rate of the device
// (44.1 or 48 kHz), the server takes 16 kHz mono PCM, signed 16-bit little-endian. Each output sample is the average
// of the input samples it covers; the remainder carries to the next piece.
// spec: brief/client-app.md#потоковая-диктовка (main repository)
// ref: references/hermes-agent/tools/transcription_streaming.py@e96221fa:L51-L84 (Resampler) — the box average for
//      downsampling with the carried remainder; here on floats, before the conversion to 16 bits

export const STREAM_RATE = 16000;

export class Pcm16k {
  private readonly step: number;
  private pos = 0;
  private sum = 0;
  private count = 0;

  constructor(readonly rate: number) {
    this.step = rate / STREAM_RATE;
  }

  /** The bytes of 16 kHz PCM for a piece of float samples in −1…1. */
  push(input: Float32Array): Uint8Array {
    const out: number[] = [];
    for (const v of input) {
      this.sum += Number.isFinite(v) ? v : 0;
      this.count++;
      this.pos++;
      if (this.pos >= this.step) {
        this.pos -= this.step;
        out.push(Math.max(-1, Math.min(1, this.sum / this.count)));
        this.sum = 0;
        this.count = 0;
      }
    }
    const bytes = new Uint8Array(out.length * 2);
    const view = new DataView(bytes.buffer);
    out.forEach((v, i) => view.setInt16(i * 2, Math.round(v < 0 ? v * 0x8000 : v * 0x7fff), true));
    return bytes;
  }
}

/** Joins pieces of bytes into one. */
export function joinBytes(pieces: readonly Uint8Array[]): Uint8Array {
  const all = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pieces) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

/** Base64 of bytes, in pieces small enough for the arguments of a call. */
export function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
}
