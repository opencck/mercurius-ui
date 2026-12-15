// The pieces of a dictation, cut in the sound itself: the 16 kHz PCM of the microphone is kept as it comes, its
// loudness read every 50 ms, and a piece ends in the middle of a pause of speech (pauses.ts). The cut is placed after
// the fact, inside the silence already heard, and the next piece starts with the very next sample — no word is split
// between two pieces and nothing is lost between them, as it was when the recorder was stopped and started again. A
// piece is sent as WAV: one recognition takes at most PIECE_MAX_MS of it (the server takes up to 2 MB of sound); a
// piece that grows that long without a pause is cut at its quietest moment of the last LOOKBACK_MS.
// spec: brief/client-app.md#диктовка-удержанием-пробела (main repository)
// ref: references/hermes-agent/tools/transcription_chunking.py@e96221fa:L81-L104 (_silence_midpoints, _cut_points) —
//      the cut at the middle of a pause, and without one at the latest quiet place before the longest piece; here on
//      the PCM as it comes, not by ffmpeg on the whole file afterwards
import { pausesFrom, pauseStep, spoke, type PauseState } from './pauses.js';

const RATE = 16000;
/** samples in a millisecond */
const PER_MS = RATE / 1000;
/** the loudness is read over this many samples: 50 ms */
const BLOCK = 800;
/** the longest piece: 50 s of WAV are 1.6 MB, under the 2 MB the server takes for one recognition */
export const PIECE_MAX_MS = 50_000;
/** how far back from the longest piece its quietest moment is looked for */
const LOOKBACK_MS = 5000;

export class SpeechPieces {
  private buf = new Int16Array(RATE * 8);
  /** samples in the buffer */
  private size = 0;
  /** samples of the buffer whose loudness is read */
  private measured = 0;
  /** the sample of the whole dictation the buffer starts at */
  private base = 0;
  private state: PauseState = pausesFrom(0);
  /** the loudness of each block of the buffer: the sample it ends at and its level */
  private levels: { end: number; level: number }[] = [];
  private any = false;

  /** Takes the PCM bytes (16-bit little-endian) that came; gives the pieces cut, when `cut` allows it. */
  push(bytes: Uint8Array, cut: boolean): Int16Array[] {
    const n = bytes.length >> 1;
    if (n === 0) {
      return [];
    }
    this.any = true;
    this.grow(this.size + n);
    const view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
    for (let i = 0; i < n; i++) {
      this.buf[this.size + i] = view.getInt16(i * 2, true);
    }
    this.size += n;
    const out: Int16Array[] = [];
    while (this.size - this.measured >= BLOCK) {
      let sum = 0;
      for (let i = this.measured; i < this.measured + BLOCK; i++) {
        const v = this.buf[i]! / 0x8000;
        sum += v * v;
      }
      this.measured += BLOCK;
      const end = this.base + this.measured;
      const level = Math.sqrt(sum / BLOCK);
      this.levels.push({ end, level });
      const step = pauseStep(this.state, end / PER_MS, level);
      this.state = step.state;
      if (step.cut && cut) {
        // the middle of the pause: half of it ends this piece, half begins the next
        const at = Math.max(this.base + 1, end - Math.round((step.pause / 2) * PER_MS));
        out.push(this.take(at));
        this.state = { ...this.state, began: at / PER_MS, silence: step.pause / 2 };
      }
      while (cut && this.measured >= PIECE_MAX_MS * PER_MS) {
        out.push(this.take(this.quietest()));
        this.state = { ...this.state, began: this.base / PER_MS };
      }
    }
    return out;
  }

  /** The sound after the last piece. */
  tail(): Int16Array {
    return this.buf.slice(0, this.size);
  }

  /** Whether the sound after the last piece has speech in it. */
  spoke(): boolean {
    return spoke(this.state);
  }

  /** Whether any sound came at all. */
  heard(): boolean {
    return this.any;
  }

  /** The middle of the quietest block in the last LOOKBACK_MS before the longest piece. */
  private quietest(): number {
    const last = this.base + PIECE_MAX_MS * PER_MS;
    const from = last - LOOKBACK_MS * PER_MS;
    let best = { end: last, level: Infinity };
    for (const b of this.levels) {
      if (b.end > from && b.end <= last && b.level < best.level) {
        best = b;
      }
    }
    return best.end - BLOCK / 2;
  }

  /** Ends the piece at the sample `at` of the dictation; the buffer goes on from there. */
  private take(at: number): Int16Array {
    const n = at - this.base;
    const piece = this.buf.slice(0, n);
    this.buf.copyWithin(0, n, this.size);
    this.size -= n;
    this.measured = Math.max(0, this.measured - n);
    this.base = at;
    this.levels = this.levels.filter(b => b.end > at);
    return piece;
  }

  private grow(need: number): void {
    if (need <= this.buf.length) {
      return;
    }
    let length = this.buf.length;
    while (length < need) {
      length *= 2;
    }
    const next = new Int16Array(length);
    next.set(this.buf.subarray(0, this.size));
    this.buf = next;
  }
}

/** 16 kHz mono 16-bit WAV of the samples. */
export function wav(samples: Int16Array): Blob {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) {
      bytes[at + i] = s.charCodeAt(i);
    }
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, v, true));
  return new Blob([bytes], { type: 'audio/wav' });
}
