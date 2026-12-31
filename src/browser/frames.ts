// The frames of a tab, one asked after another: the server holds the call till the page changes, so a still page costs
// nothing and a window nobody sees asks for none. Asking is what makes the person a viewer of the tab.
// spec: brief/internet.md#управление-вкладкой (main repository)
import type { BrowserFrame, BrowserLive } from '../protocol/index.js';

export interface FrameSink {
  picture(jpeg: string): void;
  state(state: BrowserLive): void;
  /** why no frame came, '' — they come again; `gone` — the tab is not there, nothing is asked any more */
  said(text: string, gone: boolean): void;
}
export type AskFrame = (after: number, hash: string, wait: number) => Promise<BrowserFrame | { error: string; gone: boolean }>;

/** seconds the server may hold a call */
const WAIT = 8;
const AGAIN = 1500;

export function createFrames(ask: AskFrame, sink: FrameSink, visible: () => boolean = () => document.visibilityState !== 'hidden', pause: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms))): { stop(): void } {
  let stopped = false;
  const over = (): boolean => stopped;
  void (async () => {
    let [after, hash, troubled] = [0, '', false];
    while (!over()) {
      if (!visible()) {
        await pause(500);
        continue;
      }
      const got = await ask(after, hash, WAIT);
      if (over()) {
        return;
      }
      if ('error' in got) {
        sink.said(got.error, got.gone);
        if (got.gone) {
          return;
        }
        troubled = true;
        await pause(AGAIN);
        continue;
      }
      if (got.text !== '') {
        sink.said(got.text, false);
        troubled = true;
        await pause(AGAIN);
        continue;
      }
      if (troubled) {
        troubled = false;
        sink.said('', false);
      }
      [after, hash] = [got.n, got.hash];
      if (got.jpeg !== null) {
        sink.picture(got.jpeg);
      }
      if (got.state !== null) {
        sink.state(got.state);
      }
    }
  })();
  return { stop: () => { stopped = true; } };
}
