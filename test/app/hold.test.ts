// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { HOLD_MS, holdStep, IDLE, MIN_RECORD_MS, type HoldState } from '../../src/app/hold.js';

/** Feeds the events and collects the actions that are not `none`. */
function run(events: { type: 'down' | 'up' | 'blur'; at: number; repeat?: boolean }[]): { state: HoldState; actions: string[]; swallowed: number } {
  let state: HoldState = IDLE;
  const actions: string[] = [];
  let swallowed = 0;
  for (const e of events) {
    const step = holdStep(state, e);
    state = step.state;
    if (step.swallow) {
      swallowed++;
    }
    actions.push(...step.actions);
  }
  return { state, actions, swallowed };
}

describe('holding the space bar to dictate', () => {
  it('lets fast typing with spaces through untouched', () => {
    const r = run([
      { type: 'down', at: 0 }, { type: 'up', at: 80 },
      { type: 'down', at: 300 }, { type: 'up', at: 360 },
    ]);
    expect(r.actions).toEqual([]);
    expect(r.swallowed).toBe(0);
    expect(r.state).toEqual(IDLE);
  });

  it('starts after the hold, takes back the space it typed and stops on release', () => {
    const r = run([
      { type: 'down', at: 0 },
      { type: 'down', at: 200, repeat: true },
      { type: 'down', at: HOLD_MS, repeat: true },
      { type: 'down', at: HOLD_MS + 100, repeat: true },
      { type: 'up', at: HOLD_MS + MIN_RECORD_MS + 100 },
    ]);
    expect(r.actions).toEqual(['eraseSpace', 'start', 'stop']);
    // the three repeats and the release of the recording
    expect(r.swallowed).toBe(4);
  });

  it('swallows the repeats of a held key that types no more spaces before the hold', () => {
    const r = run([{ type: 'down', at: 0 }, { type: 'down', at: 100, repeat: true }, { type: 'up', at: 200 }]);
    expect(r.actions).toEqual([]);
    expect(r.swallowed).toBe(1);
  });

  it('drops a recording too short to be words', () => {
    const r = run([
      { type: 'down', at: 0 },
      { type: 'down', at: HOLD_MS, repeat: true },
      { type: 'up', at: HOLD_MS + MIN_RECORD_MS - 1 },
    ]);
    expect(r.actions).toEqual(['eraseSpace', 'start', 'cancel']);
  });

  it('cancels when the window loses the focus while the key is held', () => {
    const r = run([
      { type: 'down', at: 0 },
      { type: 'down', at: HOLD_MS, repeat: true },
      { type: 'blur', at: HOLD_MS + 2000 },
      { type: 'up', at: HOLD_MS + 3000 },
    ]);
    expect(r.actions).toEqual(['eraseSpace', 'start', 'cancel']);
    expect(r.state).toEqual(IDLE);
  });

  it('starts on the time of a later key event when the system sends no repeats', () => {
    const r = run([{ type: 'down', at: 0 }, { type: 'down', at: HOLD_MS + 5, repeat: true }, { type: 'up', at: HOLD_MS + 2000 }]);
    expect(r.actions).toEqual(['eraseSpace', 'start', 'stop']);
  });
});
