import { describe, expect, it } from 'vitest';
import { MIN_SEGMENT_MS, PAUSE_MS, pauseStep, pausesFrom, spoke, type PauseState } from '../../src/app/pauses.js';

/** Feeds levels every 50 ms from `at`; the moments a piece was cut. */
function feed(s: PauseState, at: number, levels: number[]): { state: PauseState; cuts: number[]; at: number } {
  const cuts: number[] = [];
  for (const level of levels) {
    at += 50;
    const step = pauseStep(s, at, level);
    s = step.state;
    if (step.cut) {
      cuts.push(at);
    }
  }
  return { state: s, cuts, at };
}

const voice = (ms: number): number[] => Array<number>(ms / 50).fill(0.2);
const quiet = (ms: number): number[] => Array<number>(ms / 50).fill(0.002);

describe('the pauses of a dictation', () => {
  it('cuts a piece at a pause after enough speech', () => {
    const r = feed(pausesFrom(0), 0, [...quiet(200), ...voice(3500), ...quiet(PAUSE_MS + 100)]);
    expect(r.cuts).toHaveLength(1);
    expect(r.cuts[0]).toBeGreaterThanOrEqual(3700 + PAUSE_MS);
    // the new piece has heard nothing yet
    expect(spoke(r.state)).toBe(false);
  });

  it('does not cut a short piece: no more than a piece in MIN_SEGMENT_MS', () => {
    const r = feed(pausesFrom(0), 0, [...quiet(100), ...voice(1000), ...quiet(1000), ...voice(500)]);
    expect(r.cuts).toEqual([]);
    expect(MIN_SEGMENT_MS).toBeGreaterThanOrEqual(3000);
  });

  it('does not cut silence alone, and silence alone is not speech', () => {
    const r = feed(pausesFrom(0), 0, quiet(8000));
    expect(r.cuts).toEqual([]);
    expect(spoke(r.state)).toBe(false);
  });

  it('follows the noise of the room: a steady hum is not speech', () => {
    const hum = Array<number>(100).fill(0.05);
    const r = feed(pausesFrom(0), 0, [...hum, ...voice(3500), ...hum]);
    expect(r.cuts).toHaveLength(1);
  });

  it('a short breath inside a phrase is not a pause', () => {
    const r = feed(pausesFrom(0), 0, [...quiet(100), ...voice(2000), ...quiet(300), ...voice(2000), ...quiet(300), ...voice(500)]);
    expect(r.cuts).toEqual([]);
    expect(spoke(r.state)).toBe(true);
  });
});
