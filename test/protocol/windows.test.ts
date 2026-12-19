// spec: brief/client-app.md#окна-приложения (main repository)
import { describe, expect, it } from 'vitest';
import { decodeWindow, decodeWindows } from '../../src/protocol/windows.js';

const place = { screen: { x: 1920, y: 0, w: 2560, h: 1400 }, x: 0.1, y: 0.05, w: 0.5, h: 0.9, maximized: false };

describe('windows of the app', () => {
  it('reads a window and keeps what is sane of it', () => {
    expect(decodeWindow({ id: 'w2', view: 'console', project: 3, chats: ['ws:a', 'ws:a', 5, 'ws:b'], active: 'ws:b', place })).toEqual(
      { id: 'w2', view: 'console', project: 3, chats: ['ws:a', 'ws:b'], active: 'ws:b', place });
    expect(decodeWindow({ id: 'w2', view: 'odd', project: -1, chats: 'x', active: 'ws:z', place: { ...place, w: 0 } })).toEqual(
      { id: 'w2', view: 'chat', project: null, chats: [], active: null, place: null });
    expect(decodeWindow({ id: '../x' })).toBeNull();
  });

  it('puts the first window first and drops repeats', () => {
    const got = decodeWindows({ items: [{ id: 'w2' }, { id: 'main' }, { id: 'w2' }, null] });
    expect(got?.map(w => w.id)).toEqual(['main', 'w2']);
    expect(decodeWindows({})).toBeNull();
  });
});
