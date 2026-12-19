// spec: brief/client-app.md#раскладка-панелей (main repository) — масштаб панели: the list counts in px of the layout
import { describe, expect, it } from 'vitest';
import { layoutHeight, observeLayoutRect } from '../../src/app/feed.js';

describe('the measures of a feed under the zoom of a console', () => {
  it('takes the height of a row as the layout has it, not as it is drawn zoomed', () => {
    const row = document.createElement('div');
    Object.defineProperty(row, 'offsetHeight', { value: 39 });
    row.getBoundingClientRect = () => ({ height: 49 }) as DOMRect;
    expect(layoutHeight(row)).toBe(39);
  });

  it('tells the box of the scroll element in the px its scroll counts', () => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'clientHeight', { value: 566 });
    Object.defineProperty(el, 'clientWidth', { value: 400 });
    el.getBoundingClientRect = () => ({ height: 708, width: 500 }) as DOMRect;
    const told: { width: number; height: number }[] = [];
    const stop = observeLayoutRect(el, r => told.push(r));
    expect(told[0]).toEqual({ width: 400, height: 566 });
    stop?.();
    expect(observeLayoutRect(null, () => undefined)).toBeUndefined();
  });
});
