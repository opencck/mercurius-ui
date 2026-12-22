// The live screen or sound of a machine: opens a view, waits for the word of the holder when it takes one, then asks
// for each next picture or piece of sound itself — a slow window gets the last picture, never late ones.
// spec: brief/connections.md#живой-экран-и-звук (main repository)
import type { WatchNext, WatchOpen } from '../protocol/index.js';

export type LiveKind = 'screen' | 'audio';
export type LiveState =
  | { is: 'off' }
  | { is: 'opening' }
  /** the holder has a card and did not answer yet */
  | { is: 'asked' }
  | { is: 'live' }
  /** over; `why` — a word of the server (`right`, `time`…) or what was refused */
  | { is: 'ended'; why: string };

export interface LiveCalls {
  open(kind: LiveKind, target: string): Promise<WatchOpen | { error: string }>;
  next(watch: string, after: number): Promise<WatchNext | { error: string }>;
  close(watch: string): Promise<unknown>;
}
export interface LiveSink {
  picture?(jpeg: Uint8Array, width: number, height: number): void;
  sound?(pcm: Uint8Array): void;
}

/** the card of the holder is asked about again this often */
const ASK_AGAIN = 3000;
/** failed asks in a row before the view is given up: the link of the app comes back by itself */
const TRIES = 5;

export const bytesOf = (base64: string): Uint8Array => Uint8Array.from(atob(base64), c => c.charCodeAt(0));

export interface Live {
  start(target: string): Promise<void>;
  stop(): void;
}

/** One view of a kind; starting again ends the one before. */
export function createLive(kind: LiveKind, calls: LiveCalls, sink: LiveSink, changed: (s: LiveState) => void, wait: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms))): Live {
  let turn = 0;
  let open: string | null = null;
  const drop = (): void => {
    if (open !== null) {
      void calls.close(open);
      open = null;
    }
  };
  return {
    async start(target) {
      const mine = ++turn;
      const over = (): boolean => mine !== turn;
      drop();
      changed({ is: 'opening' });
      let watch: string;
      for (;;) {
        const got = await calls.open(kind, target);
        if (over()) {
          if ('watch' in got) {
            void calls.close(got.watch);
          }
          return;
        }
        if ('error' in got) {
          changed({ is: 'ended', why: got.error });
          return;
        }
        if (got.state === 'live') {
          watch = got.watch;
          break;
        }
        changed({ is: 'asked' });
        await wait(ASK_AGAIN);
        if (over()) {
          return;
        }
      }
      open = watch;
      changed({ is: 'live' });
      let after = 0;
      let failed = 0;
      while (!over()) {
        const got = await calls.next(watch, after);
        if (over()) {
          return;
        }
        if ('error' in got) {
          failed += 1;
          if (failed >= TRIES) {
            open = null;
            changed({ is: 'ended', why: got.error });
            return;
          }
          await wait(1000);
          continue;
        }
        failed = 0;
        if ('ended' in got) {
          open = null;
          changed({ is: 'ended', why: got.ended });
          return;
        }
        after = got.seq;
        if (got.jpeg !== undefined) {
          sink.picture?.(bytesOf(got.jpeg), got.w, got.h);
        } else if (got.pcm !== undefined) {
          sink.sound?.(bytesOf(got.pcm));
        }
      }
    },
    stop() {
      turn += 1;
      drop();
      changed({ is: 'off' });
    },
  };
}

/** The samples (s16le) as the sound of the browser takes them. */
export function samplesOf(pcm: Uint8Array): Float32Array<ArrayBuffer> {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const out = new Float32Array(Math.floor(pcm.byteLength / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

const RATE = 16000;
/** the sound waits a little, so a late piece leaves no gap; more than the most held is skipped */
const AHEAD = 0.15;
const BEHIND = 0.8;

/** Plays pieces of live sound one after another; made at a press of the person, as browsers ask. */
export function createSpeaker(Context: typeof AudioContext = AudioContext): { play(pcm: Uint8Array): void; volume(v: number): void; close(): void } {
  const ctx = new Context();
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  let at = 0;
  return {
    play(pcm) {
      const samples = samplesOf(pcm);
      if (samples.length === 0) {
        return;
      }
      const now = ctx.currentTime;
      if (at < now + 0.02 || at > now + BEHIND) {
        at = now + AHEAD;
      }
      const buffer = ctx.createBuffer(1, samples.length, RATE);
      buffer.copyToChannel(samples, 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.start(at);
      at += samples.length / RATE;
    },
    volume(v) {
      gain.gain.value = v;
    },
    close() {
      void ctx.close();
    },
  };
}
